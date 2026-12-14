#!/usr/bin/env python3
"""Builds InboxPulse Subject Line Grader, including data/hooks.json.

The hooks feed is assembled from free sources that allow commercial reuse:
U.S. federal government works (public domain) and CC0 datasets. Only titles, dates, links and
short factual notes are stored. If a source is down, that group keeps the items from the last
published feed; if most sources fail, the build stops and the live site stays as it is.
"""
import datetime as dt, html, json, os, re, shutil, sys, time, urllib.parse, urllib.request
import xml.etree.ElementTree as ET

SITE_NAME = "InboxPulse Subject Line Grader"
SITE_URL = os.environ.get("SITE_URL", "https://freeemailsubjectgrader.com").rstrip("/")
UA = "InboxPulseSubjectGrader/1.0 (+https://freeemailsubjectgrader.com)"
NOW = dt.datetime.now(dt.timezone.utc)
PER_GROUP = 12
ROOT = os.path.dirname(os.path.abspath(__file__))


def get(url, tries=3, timeout=45):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:
            last = e
            time.sleep(4 * (i + 1))
    raise last


def getjson(url):
    return json.loads(get(url).decode("utf-8"))


def clean(s, n=None):
    s = re.sub(r"\s+", " ", html.unescape(str(s or ""))).strip()
    if n and len(s) > n:
        s = s[: n - 1].rsplit(" ", 1)[0].rstrip(",;:.-")
    return s


def item(title, url, source, date="", note=""):
    return {"title": clean(title, 150), "url": url, "source": source, "date": (date or "")[:10], "note": clean(note, 180)}


# ---------------------------------------------------------------- sources
BORING = re.compile(r"information collection|sunshine act|privacy act of 1974|system of records|meeting|paperwork reduction|"
                    r"submission for omb|agency forms|comment request|delegation of authority|correction$|hearing|"
                    r"self-regulatory organizations|petition for rulemaking of|federal advisory committee act|nominations|"
                    r"filing of |schedule of|notice of availability|termination of|forms? (under|submitted)|airworthiness directives|"
                    r"safety zone|drawbridge|anchorage|special local regulation|temporary final rule|exemption|viticultural|surrender of license|et al\.|notice of application|investment company act|advisers act|\band [A-Z][\w\s]+ (fund|trust|advisors|advisers)\b|cuba-related|special measure|environmental impact", re.I)


def federal_register(agencies=None, significant=False, n=PER_GROUP):
    q = [("per_page", "80"), ("order", "newest")]
    for f in ("title", "html_url", "publication_date", "type", "agencies"):
        q.append(("fields[]", f))
    for a in agencies or []:
        q.append(("conditions[agencies][]", a))
    if significant:
        q.append(("conditions[significant]", "1"))
    data = getjson("https://www.federalregister.gov/api/v1/documents.json?" + urllib.parse.urlencode(q))
    out = []
    for d in data.get("results", []):
        t = clean(d.get("title"), 150)
        if not t or BORING.search(t) or len(t) < 18 or any(o["title"] == t for o in out):
            continue
        if re.search(r"disaster|emergency declaration|ideolog|gender|abortion|cuba|sanctions action|ofac", t, re.I):
            continue
        ag = ", ".join(a.get("name") or "" for a in (d.get("agencies") or []) if a.get("name"))[:80]
        out.append(item(t, d["html_url"], "Federal Register (public domain)", d.get("publication_date"), f"{d.get('type') or 'Document'} · {ag}".strip(" ·")))
        if len(out) >= n:
            break
    return out


def arxiv_ai():
    raw = get("https://export.arxiv.org/api/query?search_query=cat:cs.AI+OR+cat:cs.LG+OR+cat:cs.CL&sortBy=submittedDate&sortOrder=descending&max_results=30")
    ns = {"a": "http://www.w3.org/2005/Atom"}
    out = []
    for e in ET.fromstring(raw).findall("a:entry", ns):
        link = e.findtext("a:id", "", ns).replace("http://", "https://")
        out.append(item(e.findtext("a:title", "", ns), link, "arXiv (metadata CC0)", e.findtext("a:published", "", ns), "New AI / machine learning paper"))
        if len(out) >= PER_GROUP:
            break
    return out


def treasury_debt():
    d = getjson("https://api.fiscaldata.treasury.gov/services/api/fiscal_service/v2/accounting/od/debt_to_penny?sort=-record_date&page%5Bsize%5D=1")["data"][0]
    tot = float(d["tot_pub_debt_out_amt"]) / 1e12
    return [item(f"U.S. national debt reaches ${tot:,.2f} trillion", "https://fiscaldata.treasury.gov/datasets/debt-to-the-penny/",
                 "U.S. Treasury Fiscal Data (public domain)", d["record_date"], "Total public debt outstanding, Debt to the Penny")]


def cisa_kev():
    data = getjson("https://raw.githubusercontent.com/cisagov/kev-data/main/known_exploited_vulnerabilities.json")
    v = sorted(data["vulnerabilities"], key=lambda x: x.get("dateAdded", ""), reverse=True)[:PER_GROUP]
    out = []
    for x in v:
        name = x.get("vulnerabilityName") or f"{x.get('vendorProject', '')} {x.get('product', '')} vulnerability"
        note = f"{x.get('vendorProject', '')} {x.get('product', '')}".strip()
        if (x.get("knownRansomwareCampaignUse") or "").lower() == "known":
            note += " · used in ransomware campaigns"
        out.append(item(f"{name} ({x['cveID']})", f"https://nvd.nist.gov/vuln/detail/{x['cveID']}", "CISA KEV catalog (CC0)", x.get("dateAdded"), "Added to CISA's known exploited list · " + note))
    return out


def cpsc_recalls():
    start = (NOW - dt.timedelta(days=30)).strftime("%Y-%m-%d")
    data = getjson(f"https://www.saferproducts.gov/RestWebServices/Recall?format=json&RecallDateStart={start}")
    data.sort(key=lambda r: r.get("RecallDate") or "", reverse=True)
    out = []
    for r in data[:PER_GROUP]:
        hz = clean(((r.get("Hazards") or [{}])[0] or {}).get("Name"), 120)
        out.append(item(r.get("Title") or "Product recall", r.get("URL") or "https://www.cpsc.gov/Recalls", "U.S. CPSC (public domain)", (r.get("RecallDate") or "")[:10], ("Hazard: " + hz) if hz else "Consumer product recall"))
    return out


SKIP = re.compile(r"^(Main_Page|Special:|Wikipedia:|Portal:|File:|Help:|Talk:|Category:|Template:|User:|Deaths_in_|List_of_|\.)|"
                  r"\bxxx\b|porn|xvideos|xnxx|xhamster|onlyfans|\bsex|nude|killing|murder|shooting|massacre|rape|assault|"
                  r"terror|suicid|stabbing|bombing|hostage|ideolog|gender|abortion|election|president|trump|biden|obama|harris|putin|israel|gaza|ukraine", re.I)


def wiki_top():
    data = None
    for back in (1, 2, 3):
        day = (NOW - dt.timedelta(days=back)).strftime("%Y/%m/%d")
        try:
            data = getjson(f"https://wikimedia.org/api/rest_v1/metrics/pageviews/top/en.wikipedia/all-access/{day}")
            break
        except Exception:
            data = None
    if not data:
        raise RuntimeError("no Wikimedia pageview data")
    out = []
    for a in data["items"][0]["articles"]:
        name = a["article"]
        if SKIP.search(name) or a["views"] < 50000:
            continue
        out.append(item(name.replace("_", " "), "https://en.wikipedia.org/wiki/" + urllib.parse.quote(name), "Wikimedia pageviews (CC0)",
                        day.replace("/", "-"), f"{a['views']:,} Wikipedia views in one day"))
        if len(out) >= PER_GROUP:
            break
    return out


GROUPS = [
    ("culture", "Culture & what's being read", "The English Wikipedia articles people opened most yesterday.", [wiki_top]),
    ("tech", "AI & Tech research", "The newest AI, machine learning and language model papers.", [arxiv_ai]),
    ("policy", "Policy & Regulation", "Significant new federal rules and notices.", [lambda: federal_register(significant=True)]),
    ("business", "Business, Money & Marketing", "Debt figures plus new rules from Treasury, the SEC, the FTC and the SBA.",
     [treasury_debt, lambda: federal_register(["treasury-department", "securities-and-exchange-commission", "federal-trade-commission", "small-business-administration", "internal-revenue-service", "labor-department", "commerce-department"], n=14)]),
    ("security", "Security & Consumer alerts", "Flaws attackers are using now, and recent product recalls.", [cisa_kev, cpsc_recalls]),
]


def previous():
    try:
        return {g["key"]: g for g in getjson(SITE_URL + "/data/hooks.json")["groups"]}
    except Exception:
        return {}


def interleave(lists):
    out, i = [], 0
    while any(i < len(l) for l in lists):
        for l in lists:
            if i < len(l):
                out.append(l[i])
        i += 1
    return out


def main():
    prev = previous()
    groups, live = [], 0
    for key, label, blurb, fns in GROUPS:
        lists, errs = [], []
        for fn in fns:
            try:
                lists.append(fn())
            except Exception as e:
                errs.append(repr(e)[:140])
        items = interleave([l for l in lists if l])
        status = "live"
        if not items and prev.get(key, {}).get("items"):
            items, status = prev[key]["items"], "kept from last update"
        live += status == "live" and bool(items)
        print(f"{key:10s} {len(items):3d} items  {status}  {'; '.join(errs)}")
        groups.append({"key": key, "label": label, "blurb": blurb, "status": status, "items": items[:PER_GROUP + 4]})
    if live < 3:
        sys.exit(f"Build stopped: only {live} groups refreshed live. Live site keeps its last published feed.")
    data = {
        "site": SITE_NAME,
        "updated": NOW.strftime("%Y-%m-%dT%H:%M:%SZ"),
        "license": "All sources are U.S. federal government works (public domain) or CC0. Titles, dates and links only.",
        "groups": groups,
    }
    render(data)


def esc(s):
    return html.escape(str(s or ""), quote=True)


def hook_li(it):
    return (f'<li><a href="{esc(it["url"])}" rel="noopener nofollow" target="_blank">{esc(it["title"])}</a>'
            f'<span class="meta">{esc(it["source"])}{" · " + esc(it["date"]) if it["date"] else ""}</span></li>')


def render(data):
    dist = os.path.join(ROOT, "dist")
    if os.path.exists(dist):
        shutil.rmtree(dist)
    shutil.copytree(os.path.join(ROOT, "site"), dist)
    os.makedirs(os.path.join(dist, "data"), exist_ok=True)
    with open(os.path.join(dist, "data", "hooks.json"), "w") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    upd = dt.datetime.strptime(data["updated"], "%Y-%m-%dT%H:%M:%SZ")
    upd_txt = upd.strftime("%b %d, %Y %H:%M UTC")
    seo = "".join(f'<div class="hook-col"><h3>{esc(g["label"])}</h3><ol>' + "".join(hook_li(i) for i in g["items"][:6]) + "</ol></div>" for g in data["groups"])
    p = os.path.join(dist, "index.html")
    page = open(p).read().replace("{{UPDATED}}", esc(upd_txt)).replace("{{SEO_HOOKS}}", seo)
    open(p, "w").write(page)
    today = NOW.strftime("%Y-%m-%d")
    pages = ["/", "/spam-trigger-words/", "/subject-line-formulas/", "/mobile-inbox-lengths/", "/data-sources/"]
    sm = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + "".join(
        f"  <url><loc>{SITE_URL}{u}</loc><lastmod>{today}</lastmod></url>\n" for u in pages) + "</urlset>\n"
    open(os.path.join(dist, "sitemap.xml"), "w").write(sm)
    open(os.path.join(dist, "robots.txt"), "w").write(f"User-agent: *\nAllow: /\n\nSitemap: {SITE_URL}/sitemap.xml\n")
    parts = {k: open(os.path.join(ROOT, "site", "_" + k + ".txt")).read() for k in ("head", "nav", "foot")}
    for root, _, files in os.walk(dist):
        for fn in list(files):
            if fn.startswith("_"):
                os.remove(os.path.join(root, fn))
        for fn in files:
            if fn.endswith(".html"):
                fp = os.path.join(root, fn)
                s = open(fp).read().replace("{{HEAD}}", parts["head"]).replace("{{NAV}}", parts["nav"]).replace("{{FOOT}}", parts["foot"])
                key = os.path.relpath(root, dist)
                cur = ' aria-current="page"'
                nav = parts["nav"]
                href = "/" if key == "." else "/" + key + "/"
                nav = nav.replace('href="' + href + '"', 'href="' + href + '"' + cur, 1)
                s = s.replace(parts["nav"], nav)
                tm = re.search(r"<title>(.*?)</title>", s, re.S)
                dm = re.search(r'<meta name="description" content="([^"]*)"', s)
                cm = re.search(r'<link rel="canonical" href="([^"]*)"\s*/?>', s)
                if tm and dm and cm:
                    extra = ""
                    if 'property="og:title"' not in s:
                        extra += (f'<meta property="og:type" content="website"><meta property="og:site_name" content="InboxPulse">'
                                  f'<meta property="og:title" content="{tm.group(1)}"><meta property="og:description" content="{dm.group(1)}">'
                                  f'<meta property="og:url" content="{cm.group(1)}">\n')
                    if 'name="twitter:card"' not in s:
                        og_t = re.search(r'property="og:title" content="([^"]*)"', s)
                        og_d = re.search(r'property="og:description" content="([^"]*)"', s)
                        extra += (f'<meta name="twitter:card" content="summary"><meta name="twitter:title" content="{og_t.group(1) if og_t else tm.group(1)}">'
                                  f'<meta name="twitter:description" content="{og_d.group(1) if og_d else dm.group(1)}">\n')
                    s = s.replace(cm.group(0), cm.group(0) + "\n" + extra, 1)
                s = s.replace("{{SITE_URL}}", SITE_URL).replace("{{UPDATED}}", esc(upd_txt))
                open(fp, "w").write(s)
    n = sum(len(g["items"]) for g in data["groups"])
    print(f"built dist/ with {n} hooks, updated {upd_txt}")


if __name__ == "__main__":
    main()

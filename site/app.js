(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var G = window.InboxGrader;
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function color(s) { return s >= 80 ? "#15803d" : s >= 60 ? "#b45309" : "#b91c1c"; }
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove("show"); }, 1800); }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast("Copied"); }, function () { toast("Copy failed"); });
    else { var ta = document.createElement("textarea"); ta.value = text; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast("Copied"); } catch (e) { toast("Copy failed"); } ta.remove(); }
  }

  // ---------- inbox previews
  var CLIENTS = [
    { key: "ios", name: "iPhone Mail", subj: 38, pre: 90, note: "Apple Mail on a standard iPhone shows about 38 to 48 subject characters, then two lines of preview text." },
    { key: "gmob", name: "Gmail app (mobile)", subj: 35, pre: 40, note: "The Gmail app trims hardest: roughly 33 to 37 subject characters and 40 preview characters." },
    { key: "gdesk", name: "Gmail desktop", subj: 70, pre: 120, wide: true, note: "Subject and preview share one line. The preview gets whatever space the subject leaves." },
    { key: "olk", name: "Outlook desktop", subj: 55, pre: 55, wide: true, note: "Outlook's reading-pane layout shows about 50 to 60 subject characters with preview text below." }
  ];
  function split(text, n) { return text.length <= n ? [text, ""] : [text.slice(0, n), text.slice(n)]; }
  function cutHtml(text, n) { var p = split(text, n); return esc(p[0]) + (p[1] ? '<span class="cut" title="Hidden in this client">' + esc(p[1]) + "</span>" : ""); }
  function shown(text, n) { return text.length <= n ? esc(text) : esc(text.slice(0, n).replace(/\s+$/, "")) + "\u2026"; }
  function initials(name) { var w = name.trim().split(/\s+/); return esc(((w[0] || "?")[0] + (w[1] ? w[1][0] : "")).toUpperCase()); }

  function renderPreviews(sender, subj, pre) {
    sender = sender || "Your Newsletter"; var s = subj || "(no subject)"; var p = pre || "(no preview text: the inbox will show the first words of your email)";
    var out = CLIENTS.map(function (c) {
      var body;
      if (c.key === "ios") body = '<div class="phone"><div class="ios-list"><div class="ios-row"><span class="dot"></span><div><div class="top"><span class="from">' + esc(sender) + '</span><span class="time">9:41 AM</span></div><div class="subj">' + shown(s, c.subj) + '</div><div class="pre">' + shown(p, c.pre) + "</div></div></div></div></div>";
      else if (c.key === "gmob") body = '<div class="phone"><div class="ios-list"><div class="gm-row"><span class="avatar">' + initials(sender) + '</span><div style="min-width:0"><div class="from"><span>' + esc(sender) + '</span></div><div class="subj">' + shown(s, c.subj) + '</div><div class="pre">' + shown(p, c.pre) + '</div></div><span style="font-size:12px;color:#5f6368">9:41</span></div></div></div>';
      else if (c.key === "gdesk") {
        var room = Math.max(0, c.pre - Math.min(s.length, c.subj));
        body = '<div class="desk"><div class="gmail-desk"><span class="box"></span><span class="star">\u2606</span><span class="from">' + esc(sender) + '</span><span class="line"><span class="s">' + shown(s, c.subj) + '</span><span class="p"> \u2013 ' + shown(p, room) + '</span></span><span class="date">9:41 AM</span></div></div>';
      } else body = '<div class="desk"><div class="outlook-desk"><span class="avatar" style="background:#0f6cbd">' + initials(sender) + '</span><div style="min-width:0"><div class="from"><span>' + esc(sender) + '</span><span class="time">9:41 AM</span></div><div class="subj">' + shown(s, c.subj) + '</div><div class="pre">' + shown(p, c.pre) + "</div></div></div></div>";
      var fits = s.length <= c.subj;
      return '<div class="client' + (c.wide ? " wide" : "") + '"><div class="cap"><span>' + c.name + '</span><span class="lim" style="color:' + (fits ? "#15803d" : "#b45309") + '">' + (fits ? "Subject fits" : "Cut at ~" + c.subj + " chars") + '</span></div>' + body + '<div class="client-note">' + c.note + "<br>Hidden here: " + (s.length > c.subj ? "<span class=\"cut\">" + esc(s.slice(c.subj)) + "</span>" : "nothing") + "</div></div>";
    }).join("");
    $("clients").innerHTML = out;
    var first = s.slice(0, 33);
    $("frontload").innerHTML = "<b>Seen on every phone:</b> <code>" + esc(first.replace(/\s+$/, "")) + (s.length > 33 ? "\u2026" : "") + "</code><br><span style=\"color:#5b6475\">The first 33 characters are the only part every major mobile inbox displays. Make sure they carry the core promise.</span>";
  }

  // ---------- grader UI
  function renderScore(r) {
    $("score").textContent = r.score; $("score").style.color = color(r.score);
    var ring = $("ring"); ring.style.stroke = color(r.score); ring.style.strokeDashoffset = String(314.16 * (1 - r.score / 100));
    $("verdict").textContent = r.grade !== "\u2013" ? r.verdict + " \u00b7 Grade " + r.grade : r.verdict;
    $("verdict").style.color = color(r.score); $("verdict-note").textContent = r.verdictNote;
    $("bars").innerHTML = r.factors.map(function (f) {
      var pct = f.max ? (f.points / f.max) * 100 : 0;
      return '<div class="bar"><span class="name">' + f.name + '</span><span class="track"><span class="fill" style="width:' + pct + "%;background:" + (pct >= 80 ? "#15803d" : pct >= 50 ? "#d97706" : "#dc2626") + '"></span></span><span class="pts">' + f.points + "/" + f.max + "</span></div>";
    }).join("");
    var ico = { ok: "\u2713", warn: "!", bad: "\u2715", info: "i" };
    $("diag").innerHTML = r.notes.map(function (n) { return '<li class="' + n.level + '"><span class="ico">' + ico[n.level] + "</span><span><b>" + esc(n.title) + ".</b> " + esc(n.text) + "</span></li>"; }).join("");
  }
  function counts(id, el, soft) { var n = $(el).value.length; var c = $(id); c.textContent = n + " chars" + (soft ? " · aim \u2264 " + soft : ""); c.classList.toggle("over", soft && n > soft); }

  function update() {
    var sender = $("sender").value, subj = $("subject").value, pre = $("preheader").value;
    counts("c-sender", "sender", 25); counts("c-subject", "subject", 50); counts("c-pre", "preheader", 90);
    renderScore(G.grade(subj, pre));
    renderPreviews(sender.trim(), subj.replace(/\s+/g, " ").trim(), pre.replace(/\s+/g, " ").trim());
    compare();
    try { localStorage.setItem("inboxpulse:v1", JSON.stringify({ sender: sender, subject: subj, preheader: pre, a: $("ab-a").value, b: $("ab-b").value })); } catch (e) {}
  }

  // ---------- A/B
  function compare() {
    var pre = $("preheader").value, a = G.grade($("ab-a").value, pre), b = G.grade($("ab-b").value, pre);
    [["a", a], ["b", b]].forEach(function (x) { $("ab-" + x[0] + "-s").textContent = x[1].score; $("ab-" + x[0] + "-s").style.color = color(x[1].score); $("ab-" + x[0] + "-v").textContent = x[1].verdict + " · " + x[1].stats.chars + " chars"; });
    var d = b.score - a.score;
    $("ab-win").textContent = !$("ab-a").value.trim() || !$("ab-b").value.trim() ? "Enter both versions to compare." :
      d === 0 ? "It's a tie on score. Test both: audience fit decides close calls." :
      (d > 0 ? "Version B" : "Version A") + " leads by " + Math.abs(d) + " point" + (Math.abs(d) === 1 ? "" : "s") + ". " + (Math.abs(d) < 6 ? "Close enough that a real send test is worth running." : "A clear favorite on fundamentals.");
    var rows = (a.factors.length ? a.factors : b.factors).map(function (f, i) {
      var fa = a.factors[i] ? a.factors[i].points : 0, fb = b.factors[i] ? b.factors[i].points : 0, dd = Math.round((fb - fa) * 10) / 10;
      return "<tr><td>" + f.name + '</td><td class="n">' + fa + "/" + f.max + '</td><td class="n">' + fb + "/" + f.max + '</td><td class="n ' + (dd > 0 ? "delta-pos" : dd < 0 ? "delta-neg" : "delta-zero") + '">' + (dd > 0 ? "+" : "") + dd + "</td></tr>";
    });
    rows.push('<tr><td><b>Total</b></td><td class="n"><b>' + a.score + '</b></td><td class="n"><b>' + b.score + '</b></td><td class="n ' + (d > 0 ? "delta-pos" : d < 0 ? "delta-neg" : "delta-zero") + '"><b>' + (d > 0 ? "+" : "") + d + "</b></td></tr>");
    rows.push('<tr><td>Characters / words</td><td class="n">' + a.stats.chars + " / " + a.stats.words + '</td><td class="n">' + b.stats.chars + " / " + b.stats.words + "</td><td></td></tr>");
    rows.push('<tr><td>Spam phrases</td><td>' + (a.stats.spamHits ? a.stats.spamHits.length : 0) + "</td><td>" + (b.stats.spamHits ? b.stats.spamHits.length : 0) + "</td><td></td></tr>");
    $("ab-rows").innerHTML = rows.join("");
    var ta = {}, tb = {}; a.notes.forEach(function (n) { ta[n.title] = n; }); b.notes.forEach(function (n) { tb[n.title] = n; });
    var onlyA = a.notes.filter(function (n) { return !tb[n.title] && n.level !== "ok"; }), onlyB = b.notes.filter(function (n) { return !ta[n.title] && n.level !== "ok"; });
    var html = "";
    if (onlyA.length) html += "<p><b>Issues only in A:</b> " + onlyA.map(function (n) { return esc(n.title); }).join("; ") + "</p>";
    if (onlyB.length) html += "<p><b>Issues only in B:</b> " + onlyB.map(function (n) { return esc(n.title); }).join("; ") + "</p>";
    $("ab-diff").innerHTML = html;
  }

  // ---------- formula rewriter
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function shortTopic(t) {
    t = t.replace(/\s*\((CVE-[\d-]+)\)\s*$/i, "").replace(/[.;:]+$/, "").trim();
    var r = t.match(/\bRecalls?\s+(?:of\s+)?(?:About\s+|Approximately\s+|[\d,]+\s+)?(.+?)\s+(?:Due to|Because of|Over)\b/i);
    if (r) t = r[1].replace(/\s+\(.*?\)/g, "") + " recall";
    var c = t.indexOf(": "); if (c > 12 && c < 60) t = t.slice(0, c);
    var sc = t.indexOf("; "); if (sc > 12 && sc < 70) t = t.slice(0, sc);
    if (t.length > 46) { var cut = t.slice(0, 46); var i = cut.lastIndexOf(" "); t = (i > 20 ? cut.slice(0, i) : cut).replace(/[,;:\-]+$/, ""); }
    return t;
  }
  function formulas(topic, audience, n) {
    var t = shortTopic(topic), lt = /^[A-Z]{2,}|^[A-Z][a-z]+\s[A-Z]/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1);
    var who = audience ? audience.trim() : "you";
    var forWho = audience ? " for " + audience.trim() : "";
    var month = new Date().toLocaleString("en-US", { month: "long" });
    return [
      { kind: "Curiosity gap", text: "The part of " + lt + " almost nobody is talking about" },
      { kind: "Numbered list", text: n + " things to know about " + lt + forWho },
      { kind: "How-to", text: "How to make sense of " + lt + " in 5 minutes" },
      { kind: "Contrarian", text: "Why the usual take on " + lt + " misses the point" },
      { kind: "Timely brief", text: cap(lt) + ": your " + month + " briefing" },
      { kind: "Direct benefit", text: "What " + lt + " means for " + (who === "you" ? "you" : who) + " this week" },
      { kind: "Question", text: "Are " + (who === "you" ? "you" : who) + " ready for " + lt + "?" },
      { kind: "Personal", text: "{{first_name}}, a quick read on " + lt }
    ];
  }
  function renderFormulas() {
    var topic = $("topic").value.trim(); if (!topic) { $("formulas").innerHTML = '<p class="hint">Type a topic first.</p>'; return; }
    var pre = $("preheader").value;
    var list = formulas(topic, $("audience").value, $("count").value).map(function (f) { f.r = G.grade(f.text, pre); return f; });
    $("formulas").innerHTML = list.map(function (f, i) {
      return '<div class="formula"><div><div class="kind">' + f.kind + '</div><div class="text">' + esc(f.text) + '</div><div class="len">' + f.text.length + ' chars · score <b style="color:' + color(f.r.score) + '">' + f.r.score + '</b></div></div><div class="btns"><button class="btn btn-soft btn-sm" data-use="' + i + '">Grade this</button><button class="btn btn-ghost btn-sm" data-copy="' + i + '">Copy</button><button class="btn btn-ghost btn-sm" data-ab="' + i + '">To slot B</button></div></div>';
    }).join("");
    $("formulas").onclick = function (e) {
      var b = e.target.closest("button"); if (!b) return;
      var i = b.dataset.use || b.dataset.copy || b.dataset.ab, f = list[+i]; if (!f) return;
      if (b.dataset.use != null) { $("subject").value = f.text; update(); $("subject").scrollIntoView({ behavior: "smooth", block: "center" }); toast("Loaded into the grader"); }
      else if (b.dataset.copy != null) copy(f.text);
      else { $("ab-b").value = f.text; compare(); toast("Added to slot B"); }
    };
  }

  // ---------- hooks feed
  var feed = null, active = null;
  function renderTabs() {
    $("tabs").innerHTML = feed.groups.map(function (g) { return '<button role="tab" aria-selected="' + (g.key === active) + '" data-k="' + g.key + '">' + esc(g.label) + "</button>"; }).join("");
  }
  function renderHooks() {
    var g = feed.groups.filter(function (x) { return x.key === active; })[0]; if (!g) return;
    $("hooks").innerHTML = '<li style="background:none;border:none;padding:0 2px;color:#5b6475;font-size:.85rem">' + esc(g.blurb) + "</li>" + g.items.map(function (it, i) {
      return '<li><div class="t">' + esc(it.title) + '</div><span class="meta">' + esc(it.note) + (it.note ? " · " : "") + '<a href="' + esc(it.url) + '" target="_blank" rel="noopener nofollow">' + esc(it.source) + "</a>" + (it.date ? " · " + esc(it.date) : "") + '</span><div class="btns"><button class="btn btn-soft btn-sm" data-i="' + i + '">Rewrite into subjects</button></div></li>';
    }).join("");
  }
  function loadFeed() {
    fetch("/data/hooks.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }).then(function (d) {
      feed = d; active = d.groups[0] && d.groups[0].key; renderTabs(); renderHooks();
      var dt = new Date(d.updated); $("feed-status").textContent = "Updated " + dt.toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) + ". Public-domain and CC0 sources only.";
    }).catch(function () { $("hooks").innerHTML = "<li>The hook feed couldn't load right now. You can still type any topic into the rewriter.</li>"; });
  }
  $("tabs").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; active = b.dataset.k; renderTabs(); renderHooks(); });
  $("hooks").addEventListener("click", function (e) {
    var b = e.target.closest("button[data-i]"); if (!b || !feed) return;
    var g = feed.groups.filter(function (x) { return x.key === active; })[0], it = g.items[+b.dataset.i];
    $("topic").value = shortTopic(it.title); renderFormulas(); $("topic").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  // ---------- wiring
  try { var saved = JSON.parse(localStorage.getItem("inboxpulse:v1") || "null"); if (saved) { ["sender", "subject", "preheader"].forEach(function (k) { if (typeof saved[k] === "string") $(k).value = saved[k]; }); if (saved.a) $("ab-a").value = saved.a; if (saved.b) $("ab-b").value = saved.b; } } catch (e) {}
  var q = new URLSearchParams(location.search); if (q.get("s")) $("subject").value = q.get("s"); if (q.get("p")) $("preheader").value = q.get("p");
  ["sender", "subject", "preheader"].forEach(function (k) { $(k).addEventListener("input", update); });
  ["ab-a", "ab-b"].forEach(function (k) { $(k).addEventListener("input", function () { compare(); update(); }); });
  $("to-a").onclick = function () { $("ab-a").value = $("subject").value; compare(); toast("Copied to slot A"); };
  $("to-b").onclick = function () { $("ab-b").value = $("subject").value; compare(); toast("Copied to slot B"); };
  $("copy-subj").onclick = function () { copy($("subject").value); };
  $("gen").onclick = renderFormulas;
  $("topic").addEventListener("keydown", function (e) { if (e.key === "Enter") renderFormulas(); });
  update(); renderFormulas(); loadFeed();
})();

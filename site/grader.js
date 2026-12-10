/* InboxPulse scoring engine. Runs in the browser and in Node (for tests).
   Score = 100 points across eight weighted checks. Every deduction is explained in the diagnostics. */
(function (root) {
  "use strict";

  // Categorized phrases that mailbox providers' content filters and readers commonly associate with junk mail.
  // Weight 3 = strong signal, 2 = moderate, 1 = mild (only a problem with other signals).
  var SPAM_TERMS = {
    urgency: {
      label: "Urgency & pressure", weight: 2,
      terms: ["act now", "urgent", "immediately", "hurry", "limited time", "last chance", "final notice", "final call",
        "don't miss out", "dont miss out", "expires today", "ends tonight", "ending soon", "while supplies last",
        "once in a lifetime", "time is running out", "don't wait", "only today", "today only", "last day", "now or never"]
    },
    money: {
      label: "Money & financial hype", weight: 2,
      terms: ["make money", "cash bonus", "earn extra", "extra income", "double your income", "get paid", "million dollars",
        "risk free", "risk-free", "no cost", "lowest price", "best price", "cheap", "save big", "incredible deal",
        "be your own boss", "financial freedom", "work from home", "pure profit", "cash", "$$$", "fast cash", "easy money"]
    },
    shady: {
      label: "Shady or scam-like phrasing", weight: 3,
      terms: ["click here", "buy now", "order now", "congratulations", "you have been selected", "you've been selected",
        "you are a winner", "winner", "claim your prize", "this is not spam", "not spam", "dear friend", "no obligation",
        "100% free", "100% satisfied", "free gift", "miracle", "guaranteed", "no catch", "hidden", "secret", "apply now",
        "call now", "satisfaction guaranteed", "cancel anytime", "as seen on", "what are you waiting for"]
    },
    bait: {
      label: "Clickbait & vague teasers", weight: 1,
      terms: ["you won't believe", "you wont believe", "shocking", "this one trick", "one weird trick", "mind blowing",
        "mind-blowing", "insane", "unbelievable"]
    }
  };

  var MERGE_TOKEN = /(\{\{\s*[\w.]+\s*\}\}|\{[\w.]+\}|\*\|[A-Z_]+\|\*|\[\s*(first[ _]?name|fname|name|company)\s*\]|%(FIRST_?NAME|FNAME|NAME)%|%%[A-Z_]+%%)/i;
  var TIME_WORDS = /\b(today|tonight|tomorrow|this week|this month|this quarter|monday|tuesday|wednesday|thursday|friday|weekend|q[1-4]|20\d\d|january|february|march|april|june|july|august|september|october|november|december)\b/i;
  var EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2705}\u{2728}]/gu;

  function words(s) { return (s || "").trim().split(/\s+/).filter(Boolean); }

  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

  function findSpam(text) {
    var lower = " " + (text || "").toLowerCase() + " ";
    var hits = [];
    Object.keys(SPAM_TERMS).forEach(function (cat) {
      SPAM_TERMS[cat].terms.forEach(function (t) {
        var re;
        if (/[^\w\s-]/.test(t)) re = new RegExp(escapeRe(t), "i");
        else re = new RegExp("\\b" + escapeRe(t).replace(/'/g, "['\u2019]") + "\\b", "i");
        if (re.test(lower) && !hits.some(function (h) { return h.term === t; })) {
          hits.push({ term: t, category: cat, label: SPAM_TERMS[cat].label, weight: SPAM_TERMS[cat].weight });
        }
      });
    });
    // Drop shorter hits contained in a longer hit, e.g. "cash" inside "cash bonus".
    return hits.filter(function (h) {
      return !hits.some(function (o) { return o !== h && o.term.length > h.term.length && o.term.indexOf(h.term) !== -1; });
    });
  }

  function syllables(word) {
    var w = word.toLowerCase().replace(/[^a-z]/g, "");
    if (!w) return 0;
    if (w.length <= 3) return 1;
    w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, "").replace(/^y/, "");
    var m = w.match(/[aeiouy]{1,2}/g);
    return m ? m.length : 1;
  }

  function flesch(text) {
    var ws = words(text.replace(MERGE_TOKEN, "name"));
    if (!ws.length) return null;
    var syl = ws.reduce(function (a, w) { return a + syllables(w); }, 0);
    var sentences = Math.max(1, (text.match(/[.!?]+(\s|$)/g) || []).length);
    return Math.round(206.835 - 1.015 * (ws.length / sentences) - 84.6 * (syl / ws.length));
  }

  function capsWords(text) {
    return words(text).filter(function (w) {
      var letters = w.replace(/[^A-Za-z]/g, "");
      return letters.length >= 3 && letters === letters.toUpperCase() && !/^(USA|CEO|CFO|AI|API|SEO|IRS|FAQ|NYC|PDF|IPO|ETF|GDP|LLC|DIY|B2B|HR|UK|EU|MBA|SaaS)$/i.test(letters);
    });
  }

  function clamp(n, lo, hi) { return Math.max(lo, Math.min(hi, n)); }

  /* Returns { score, grade, verdict, factors:[{key,name,points,max}], notes:[{level,title,text}], stats } */
  function grade(subject, preheader) {
    subject = (subject || "").replace(/\s+/g, " ").trim();
    preheader = (preheader || "").replace(/\s+/g, " ").trim();
    var len = subject.length, wc = words(subject).length;
    var notes = [], factors = [];
    function note(level, title, text) { notes.push({ level: level, title: title, text: text }); }
    function factor(key, name, points, max) { factors.push({ key: key, name: name, points: Math.round(points * 10) / 10, max: max }); }

    if (!len) {
      return { score: 0, grade: "–", verdict: "Add a subject line", verdictNote: "Type or paste a subject line to see its score.",
        factors: [], notes: [], stats: { chars: 0, words: 0, preChars: preheader.length, flesch: null, spamHits: [] } };
    }

    // 1. Character length (15)
    var lp;
    if (len >= 28 && len <= 50) { lp = 15; note("ok", "Length is in the sweet spot", len + " characters. Most inboxes show roughly 33 to 50 characters of a subject on phones."); }
    else if ((len >= 21 && len <= 27) || (len >= 51 && len <= 60)) { lp = 11; note("warn", len < 28 ? "A little short" : "A little long", len + " characters. Aim for 28 to 50 so the whole idea fits on mobile."); }
    else if ((len >= 14 && len <= 20) || (len >= 61 && len <= 75)) { lp = 7; note("warn", len < 21 ? "Short subject line" : "Long subject line", len + " characters. " + (len < 21 ? "Add a concrete detail or benefit." : "Phones will cut off the ending.")); }
    else { lp = 3; note("bad", len < 14 ? "Very short subject line" : "Very long subject line", len + " characters. Most of the message will be lost" + (len < 14 ? " because there is little to say." : " on small screens.")); }
    factor("length", "Character length", lp, 15);

    // 2. Word count (10)
    var wp;
    if (wc >= 4 && wc <= 9) wp = 10;
    else if (wc === 3 || wc === 10 || wc === 11) wp = 6;
    else wp = 3;
    if (wp === 10) note("ok", "Good word count", wc + " words. Four to nine words reads quickly in a crowded inbox.");
    else note("warn", "Word count", wc + " word" + (wc === 1 ? "" : "s") + ". Four to nine words is the easiest range to scan.");
    factor("words", "Word count", wp, 10);

    // 3. Mobile front-loading (15)
    var MOBILE = 38;
    var head = subject.slice(0, MOBILE), tail = subject.slice(MOBILE);
    var mp, cutsWord = len > MOBILE && /\S/.test(subject.charAt(MOBILE)) && /\S/.test(subject.charAt(MOBILE - 1));
    if (len <= MOBILE) { mp = 15; note("ok", "Fits on iPhone Mail", "All " + len + " characters show before the 38 character mobile cutoff."); }
    else {
      mp = len <= 50 ? 10 : (len <= 65 ? 7 : 4);
      var headHasNum = /\d/.test(head), tailHasNum = /\d/.test(tail);
      if (tailHasNum && !headHasNum) { mp -= 3; note("warn", "Your number is hidden on mobile", "The only number sits after character 38, so phone readers won't see it. Move it to the front."); }
      note(len <= 50 ? "warn" : "bad", "Cut off on phones", "iPhone Mail shows about 38 characters: \u201C" + head + "\u2026\u201D" + (cutsWord ? " The cut lands in the middle of a word." : ""));
      if (cutsWord) mp -= 1;
    }
    factor("mobile", "Mobile visibility", clamp(mp, 0, 15), 15);

    // 4. Spam & formatting (25)
    var hits = findSpam(subject).concat(findSpam(preheader).map(function (h) { h.inPreheader = true; return h; }));
    var sp = 25;
    hits.forEach(function (h) { sp -= h.weight * 3; });
    if (hits.length) {
      var names = hits.map(function (h) { return "\u201C" + h.term + "\u201D (" + h.label.toLowerCase() + (h.inPreheader ? ", in preheader" : "") + ")"; });
      note(hits.some(function (h) { return h.weight >= 2; }) ? "bad" : "warn", "Spam-filter trigger" + (hits.length > 1 ? "s" : "") + " found", names.join(", ") + ". Rephrase with plainer, specific wording.");
    } else {
      note("ok", "No spam trigger phrases", "None of the common urgency, money-hype or scam-like phrases appear.");
    }
    var bangs = (subject.match(/!/g) || []).length, quest = (subject.match(/\?/g) || []).length;
    if (bangs >= 2 || /[!?]{2,}/.test(subject)) { sp -= 5; note("bad", "Repeated punctuation", "Multiple exclamation or question marks look like shouting and raise spam scores."); }
    else if (bangs === 1) { sp -= 1; note("info", "One exclamation mark", "Fine occasionally, but skip it if the sender name is unfamiliar."); }
    if (quest >= 2) { sp -= 2; }
    if (/\$\s?\d|\${2,}/.test(subject)) { sp -= 3; note("warn", "Dollar amounts", "\u201C$\u201D next to numbers is a mild spam signal. Spell out the figure or move it to the preheader."); }
    var caps = capsWords(subject);
    var letters = subject.replace(/[^A-Za-z]/g, "");
    var allCaps = letters.length >= 6 && letters === letters.toUpperCase();
    if (allCaps) { sp -= 10; note("bad", "ALL CAPS subject", "Writing the whole subject in capitals looks aggressive and is a classic spam signal."); }
    else if (caps.length) { sp -= Math.min(6, caps.length * 3); note("warn", "Capitalized word" + (caps.length > 1 ? "s" : ""), caps.map(function (w) { return "\u201C" + w + "\u201D"; }).join(", ") + " in capitals. Use normal case unless it is an acronym."); }
    var emoji = (subject.match(EMOJI) || []).length;
    if (emoji >= 3) { sp -= 4; note("warn", "Many emoji", emoji + " emoji. One well chosen emoji can help; several look promotional."); }
    else if (emoji > 0) { note("info", "Emoji used", emoji + " emoji. Works for some audiences; test it against a plain version."); }
    if (/^\s*(re|fw|fwd)\s*:/i.test(subject)) { sp -= 6; note("bad", "Fake reply or forward", "Starting with \u201CRe:\u201D or \u201CFwd:\u201D when it isn't a reply misleads readers and can trigger complaints."); }
    factor("spam", "Spam & formatting", clamp(sp, 0, 25), 25);

    // 5. Specificity (12)
    var spec = 2, specBits = [];
    if (/\d/.test(subject)) { spec += 6; specBits.push("a number"); }
    if (/%/.test(subject)) { spec += 1; }
    if (TIME_WORDS.test(subject)) { spec += 3; specBits.push("a time reference"); }
    var midCaps = words(subject).slice(1).filter(function (w) { return /^[A-Z][a-z]{2,}/.test(w) && !TIME_WORDS.test(w); });
    if (midCaps.length) { spec += 2; specBits.push("a named person, place or brand"); }
    spec = clamp(spec, 0, 12);
    if (specBits.length) note("ok", "Specific details", "Includes " + specBits.join(" and ") + ", which makes the promise concrete.");
    else note("warn", "Add something specific", "No numbers, dates or names. A concrete detail (\u201C3 charts\u201D, \u201Cthis week\u201D) gives readers a reason to open.");
    factor("specific", "Specificity", spec, 12);

    // 6. Personalization (8)
    var pers;
    if (MERGE_TOKEN.test(subject)) { pers = 8; note("ok", "Personalization token", "A merge tag such as {{first_name}} will show each reader's name. Make sure a fallback is set."); }
    else if (MERGE_TOKEN.test(preheader)) { pers = 6; note("ok", "Personalization in preheader", "The preheader uses a merge tag."); }
    else if (/\b(you|your|you're|yours)\b/i.test(subject)) { pers = 5; note("ok", "Speaks to the reader", "Uses \u201Cyou\u201D or \u201Cyour\u201D, which feels more direct than talking about yourself."); }
    else { pers = 2; note("info", "Personalization", "Optional: add \u201Cyou/your\u201D or a first-name merge tag to make it feel written for the reader."); }
    factor("personal", "Personalization", pers, 8);

    // 7. Readability (10)
    var fl = flesch(subject);
    var rp;
    if (fl === null) rp = 0;
    else if (fl >= 60) rp = 10;
    else if (fl >= 40) rp = 8;
    else if (fl >= 20) rp = 5;
    else rp = 3;
    var longWords = words(subject).filter(function (w) { return w.replace(/[^A-Za-z]/g, "").length >= 13; });
    if (longWords.length) { rp = Math.max(0, rp - 2); note("warn", "Long words", longWords.map(function (w) { return "\u201C" + w + "\u201D"; }).join(", ") + " slow readers down. Swap in shorter words."); }
    else if (rp >= 8) note("ok", "Easy to read", "Short, familiar words (reading ease " + fl + ").");
    else note("warn", "Dense wording", "Reading ease " + fl + ". Simpler words make a subject line quicker to grasp.");
    factor("read", "Readability", rp, 10);

    // 8. Preheader (5)
    var pp, plen = preheader.length;
    if (!plen) { pp = 1; note("warn", "No preheader", "Without preview text, inboxes fill the space with the first words of the email body, often \u201CView in browser\u201D."); }
    else {
      var subjWords = words(subject.toLowerCase().replace(/[^\w\s']/g, "")).filter(function (w) { return w.length > 3; });
      var preWords = words(preheader.toLowerCase().replace(/[^\w\s']/g, ""));
      var overlap = subjWords.length ? subjWords.filter(function (w) { return preWords.indexOf(w) !== -1; }).length / subjWords.length : 0;
      if (preheader.toLowerCase() === subject.toLowerCase() || overlap >= 0.75) { pp = 1; note("bad", "Preheader repeats the subject", "Use the preview text to add a second reason to open, such as a detail, benefit or proof point."); }
      else if (plen >= 40 && plen <= 100) { pp = 5; note("ok", "Preheader complements the subject", plen + " characters of preview text that adds new information."); }
      else if (plen < 40) { pp = 3; note("info", "Short preheader", plen + " characters. You have room for more detail, up to about 90 characters."); }
      else { pp = 3; note("info", "Long preheader", plen + " characters. Most mobile inboxes show 40 to 90 characters of preview text."); }
    }
    factor("preheader", "Preheader", pp, 5);

    var score = Math.round(factors.reduce(function (a, f) { return a + f.points; }, 0));
    score = clamp(score, 0, 100);
    var g, verdict, vn;
    if (score >= 90) { g = "A"; verdict = "Excellent"; vn = "Clear, specific and safe for spam filters. Ready to send or test."; }
    else if (score >= 80) { g = "B"; verdict = "Strong"; vn = "A solid subject line with one or two small improvements available."; }
    else if (score >= 70) { g = "C"; verdict = "Good start"; vn = "Workable, but a few fixes below would make it noticeably stronger."; }
    else if (score >= 55) { g = "D"; verdict = "Needs work"; vn = "Several issues are likely to cost opens. Try the suggested rewrites."; }
    else { g = "F"; verdict = "Rewrite recommended"; vn = "Length, clarity or spam signals are hurting this line. Start from a formula."; }

    var order = { bad: 0, warn: 1, info: 2, ok: 3 };
    notes.sort(function (a, b) { return order[a.level] - order[b.level]; });
    return { score: score, grade: g, verdict: verdict, verdictNote: vn, factors: factors, notes: notes,
      stats: { chars: len, words: wc, preChars: plen, flesch: fl, spamHits: hits, mobileHead: head, mobileCut: len > MOBILE } };
  }

  var api = { grade: grade, SPAM_TERMS: SPAM_TERMS, flesch: flesch, findSpam: findSpam };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.InboxGrader = api;
})(typeof window !== "undefined" ? window : globalThis);

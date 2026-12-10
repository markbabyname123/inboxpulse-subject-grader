# InboxPulse Subject Line Grader

Live: https://inboxpulse-subject-grader.pages.dev

Owned by Daniel Vahab. Free, no sign-up, no paid APIs, no API keys. All scoring runs in the visitor's browser.

## Features

- **Subject line + preheader grader (0 to 100)** across eight checks: character length (15), word count (10),
  mobile visibility at the 38-character iPhone cutoff (15), spam and formatting (25), specificity (12),
  personalization tokens (8), readability (10) and preheader quality (5), each with plain-English diagnostics.
- **Inbox previews** for iPhone Mail (38 characters), the Gmail app on mobile (35), Gmail desktop and Outlook desktop,
  showing sender, subject and preheader together, with the hidden part highlighted.
- **A/B comparator** with score deltas per factor and the issues unique to each version.
- **Trend hooks + formula rewriter**: fresh hooks from free public data, rewritten into eight newsletter subject
  formulas (curiosity gap, numbered list, how-to, contrarian, timely brief, direct benefit, question, personalized).
- **SEO pages**: `/spam-trigger-words/`, `/subject-line-formulas/`, `/mobile-inbox-lengths/`, `/data-sources/`,
  plus `sitemap.xml`, `robots.txt`, and WebApplication + FAQPage JSON-LD.

## Hook feed (all free and cleared for commercial use)

| Group | Source | License |
|---|---|---|
| Culture & what's being read | Wikimedia pageviews API | CC0 1.0 |
| AI & Tech research | arXiv API (cs.AI, cs.LG, cs.CL) | arXiv metadata CC0 1.0 |
| Policy & Regulation | Federal Register, significant documents | U.S. government, public domain |
| Business, Money & Marketing | U.S. Treasury Fiscal Data; Federal Register (Treasury, SEC, FTC, SBA, IRS, Labor, Commerce) | Public domain |
| Security & Consumer alerts | CISA KEV catalog; U.S. CPSC recalls | CC0 1.0 / public domain |

## How it updates

`.github/workflows/refresh.yml` runs every 6 hours: `build.py` pulls each source, writes `dist/data/hooks.json`,
renders the pages into `dist/`, and publishes `dist/` as the release asset `current/site.zip`.
`markbabyname123/civic-sites` > `.github/workflows/inboxpulse-deploy.yml` (which holds the Cloudflare token) deploys that
snapshot to the Cloudflare Pages project `inboxpulse-subject-grader` shortly after each refresh. No secrets live in this repo.
If a source is down, that group keeps its last published items; if fewer than three groups refresh, the build stops.

Code: MIT (see LICENSE). All copy, scoring rules, formulas and design were written for this site.

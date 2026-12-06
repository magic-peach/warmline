# Methodology

Warmline helps a student or early-career engineer write to founders of early-stage Indian startups. It finds the people with whom they share something real, then writes a short email built only from facts both sides can check. This note explains the choices I made, what I measured, and where it falls short.

Items marked `[CONFIRM: …]` are ones I want to double-check before relying on them.

## Approach

I started from the failure mode of cold email tools: they're good at volume and bad at truth. A founder can tell in one line whether a student read anything about them. A model asked to "personalise" will invent a shared interest if it has to. So I made one rule and built around it: **every sentence in a draft must point at a fact, and every fact must point at its source.** For the user that's a line of their CV; for the founder it's a public page and the date it was read.

That rule shaped the product:

1. **Background.** The CV is read in the browser. Each extracted fact keeps the CV line it came from, so the user can check it, edit it or delete it before anything is written.
2. **Find people.** Ranking is a sum of named parts (same college, same company, shared stack, sector, city, stage, hiring, technical founder, semantic similarity). Each part is visible on hover. Every "why relevant" reason links a fact of yours to a fact of theirs.
3. **Profile.** Research notes where every line has a citation, plus an audit of how the email address was found.
4. **Review and send.** The draft is shown as a letter. A checker marks any sentence whose specific claims aren't backed by a fact ("unsupported, edit or remove") and blocks the test send until it's fixed. Sends go only to the user.
5. **Track.** A manual board, with follow-ups due on day 4 and day 9.

I kept the scope to what a student would really use in a week of outreach: 5 to 20 thoughtful emails, not 500.

## Data sourcing

The pool is 92 startups and 170 founders, rebuilt by scripts from public pages (details in `data/README.md`).

- **Candidates.** I used the open [yc-oss](https://github.com/yc-oss/api) dataset of YC's public directory (6,414 companies) and filtered it by a written rule in `data/criteria.json`: India, active, early stage, 2019 batch or later, at most 150 people, a software tag, no hardware/health/food/real-estate tags, at least one founder listed.
- **Founders.** I read them from each company's public YC page: name, title, bio, links. robots.txt there allows `/companies/<slug>` and disallows only the search URLs, which I didn't use. No logins anywhere.
- **Hiring.** I read the company homepage, followed it to a careers page or a known applicant-tracking page, and looked for engineering roles. 24 startups have an engineering role posted, 23 have a weaker signal, and 45 have none found. I kept the last group as a labelled **watchlist** rather than loosen the definition of "hiring", because a student may still want to write to them, and the UI says plainly that no signal was found on the date checked.
- **Founder facts.** School and past companies come from the founder's own bio and keep the exact sentence as evidence. 52 founders have a school and 49 have past companies. The rest have bios too thin to say.
- **Politeness.** Every request checks robots.txt, waits 2 s per host, is cached on disk, and says who it is in its user agent. The whole build made 712 requests over roughly 20 minutes of wall time on my laptop `[CONFIRM: timing read from cache file timestamps]`.

Things I chose not to use: LinkedIn (its terms forbid scraping), Crunchbase and Tracxn (logins and paywalls), and other VC portfolio pages. The portfolio pages are mostly JavaScript-rendered and rarely name founders, so they'd have added companies without the founder facts matching depends on. That's the main reason the pool is 92 rather than 120.

## Email-finding method

The pipeline is in `scripts/emails/`. I ran it on the 89 founders of the 47 startups with a hiring signal, on 7 Dec 2026. Each founder goes through these steps, and each step is recorded as evidence shown in the UI:

1. **Public first.** Read the company's own home, about, team, contact, privacy, terms and careers pages. An address counts as the founder's only if it matches their name. Privacy pages turned out to be useful: Indian companies often name a grievance officer there.
2. **Pattern.** If a real person at the domain has a published address, learn the pattern (`first@`, `first.last@`, …) from it. Otherwise rank the usual patterns by how common they are, and say that this is a guess.
3. **Syntax**, then **MX** over DNS-over-HTTPS (Cloudflare), then **mail provider** from the MX hosts.
4. **SMTP probe and catch-all test, only if outbound port 25 works.** The script tests this first. On my network it timed out, so it reports "port 25 blocked" and skips the probe rather than pretending.

**Status rule.** This lives in `src/lib/emailfinder/patterns.ts` and is unit-tested:

| Status | Meaning |
|---|---|
| **Public** | Published by the company itself, with the URL. |
| **Verified** | The mail server accepted the address *and* the domain is not catch-all. Never set without an SMTP acceptance. |
| **Likely** | The pattern was learned from a real address at the domain, and the domain has MX. |
| **Unverified guess** (unknown) | The most common pattern, MX ok, no evidence. |
| **Invalid** | No MX record, or the address was rejected. |

**Results, 89 founders, 7 Dec 2026:**

| Status | Founders |
|---|---|
| Public | 2 |
| Verified | 0 (no SMTP probing possible from this network) |
| Likely | 1 |
| Unverified guess | 86 |
| Invalid | 0 |

- **Mail providers:** Google Workspace 85, Microsoft 365 3, Zoho 1.
- **Coverage:** 232 company pages were read and none were blocked by robots.txt.
- **Team inboxes:** 68 of the 89 founders' companies publish one (hello@, founders@, careers@…). The profile shows it, because it's often the more polite first contact.

This is an honest result, not a good-looking one. Founders of small Indian startups rarely publish their own address, and without port 25 a pattern guess can't be verified. That's why Warmline **masks guessed addresses**, never sends to them, and shows a confidence number with every status. On a host with port 25 open, the SMTP step would move some guesses to verified or invalid. Catch-all domains, which Google Workspace domains often are `[CONFIRM: share of catch-all among these domains, unmeasured]`, would stay unknown.

**What I deliberately didn't do:**

- use GitHub commit emails (GitHub's Acceptable Use Policy forbids using them for unsolicited email);
- scrape LinkedIn;
- pay for finder APIs;
- store guessed addresses in the public repo.

## Matching and personalisation

**Score.** The score is out of 100 and is the sum of these weighted parts:

| Part | Weight |
|---|---|
| Same college | 20 |
| Same past company | 20 |
| Semantic similarity | 17 |
| Sector you asked for | 14 |
| Shared stack | 12 |
| City | 6 |
| Hiring engineers | 5 |
| Early stage | 3 |
| Technical founder | 3 |

- Semantic similarity is MiniLM (all-MiniLM-L6-v2) in the browser, comparing your facts with each founder and startup text; the startup vectors are precomputed at build time. Until the 23 MB model loads, or if it fails, word overlap stands in, and the UI says which one is in use.
- Shared facts get the heaviest weights because they're what makes a founder reply. Similarity alone produces "you both like AI", which is noise.
- School names are resolved to canonical names first ("Indian Institute of Technology Delhi" becomes "IIT Delhi"). A bio that says only "IIT" matches any IIT, and the reason then shows both names ("IIT Delhi / IIT") instead of claiming the same campus.
- **"Not interested"** hides that startup and lowers others that share its tags: 3 points per shared tag, capped at 15. That way one click teaches the list something without hiding whole sectors.

**Reasons.** Each person gets 2 or 3 "why relevant" reasons, generated only from a part that scored. Each carries the user fact (with its CV line) and the founder fact (with its URL and quote), and opens on click.

**Drafts.** Drafts are at most 120 words, with one ask. There are three tones (warm, direct, formal), three subject lines, single-sentence rewording, and follow-ups for day 4 and day 9.

**Truthfulness check.** This lives in `src/lib/email/check.ts` and is unit-tested:

- every capitalised word, acronym or number in a sentence must appear in a fact the sentence cites;
- a word the model forgot to cite is accepted if a short canonical fact (a school, company, tag or skill) contains it, and the UI shows it as "not cited, but backs a word here";
- numbers must always be cited;
- a long CV line can't vouch for a single word, so "time-series" can't support "Series B";
- a first-person claim needs a fact about you, and a claim about them needs a public fact;
- anything else is flagged "Unsupported, edit or remove" and blocks sending.

The same check also scores length, spam phrases, personalisation and having exactly one ask, giving the quality score used in batch review.

## Tools and AI used

I built Warmline with **Claude Code** (Anthropic's coding agent) as a pair programmer: scaffolding, writing and refactoring code, running the scrapers and tests, and checking the UI in a browser. I made the product and data decisions and reviewed the output `[CONFIRM: wording of my role]`.

At runtime, Warmline uses **only open-source models and free tools. No API keys.** It picks the best tier available and shows which one is in use:

| Tier | When | Used for |
|---|---|---|
| **Ollama, qwen2.5:7b** | Ollama is running on the user's machine | CV extraction (second pass), drafts, rewording |
| **WebLLM, Qwen2.5-1.5B-Instruct** (q4f16) | The browser has WebGPU and the user opts in (about 1 GB, downloaded once, then cached) | The same tasks, in the browser |
| **Rules and templates** | Always available; the default on the hosted site | Extraction, drafts, rewording |

Every tier's output goes through the same checks. For CV extraction, a model must cite the line number of each fact, and a fact that isn't on its line is dropped. For drafts, the truthfulness checker runs as above. Rules run first and instantly, so the app never waits on a model.

Other tools:

- **transformers.js:** MiniLM embeddings in the browser.
- **pdf.js:** CV text extraction, in the browser.
- **zod:** schemas for model output.
- **Dexie/IndexedDB:** user data stays in the browser, with JSON export and import.
- **nodemailer** with **Ethereal**, **Mailpit**, or optionally the user's own SMTP: test sends.
- **Cloudflare DNS-over-HTTPS:** MX lookups.

## Tech stack and architecture

Next.js 16 (App Router) with TypeScript and Tailwind 4, deployed on Vercel's free tier.

- **The database** is a static JSON file built by scripts, fetched once per visit and cached.
- **Everything personal stays in the browser:** the CV, facts, drafts and tracker live in IndexedDB.
- **The server has two routes:** `/api/send` (test sends) and `/api/ollama` (a proxy to a local Ollama, which only does anything when run locally).

**The send guard** (`src/lib/send/guard.ts`) is the piece I cared most about:

- The client never supplies a recipient. The founder's address is passed for display only.
- With real SMTP configured, the server refuses to start unless `TEST_RECIPIENT` is set, and rewrites every send to that one address.
- With a capture sink (Ethereal or Mailpit), mail goes to the user's own address inside the sink.
- Every message gets a `[TEST]` subject and a footer, and the UI says "Test mode: delivered to …, not to <founder>".

There is no code path that takes a recipient from the request. Unit tests cover the guard, and the end-to-end test checks a real delivery captured by Mailpit.

**No tracking pixels.** Open tracking is unreliable (Apple Mail Privacy Protection preloads images), it's a privacy cost the founder never agreed to, and image-heavy cold mail is more likely to be filtered. The tracker is manual on purpose.

**Quality.**

- 28 unit tests: scoring, rules extraction, the truthfulness checker, the send guard, and email pattern and status logic.
- One Playwright test of the full demo flow, including a made-up claim being blocked.
- CI on GitHub Actions with a Mailpit service.
- Keyboard shortcuts (⌘K, J/K/E/A/S), visible focus, reduced-motion support, and light and dark themes.

## Costs

**Running Warmline:** ₹0.

- Vercel Hobby hosting; no paid APIs.
- The models are downloaded by the user: WebLLM is about 1 GB once, MiniLM 23 MB. Ollama runs on their own machine.
- Ethereal is free.

**Finding founder emails, per 1,000 founders.** I read these vendors' public pricing pages on **7 Dec 2026**. The arithmetic is mine.

| Option | Price as shown on the page (7 Dec 2026) | Cost for 1,000 founders (my arithmetic) |
|---|---|---|
| **DIY (this pipeline)** | Free tools | **$0 cash.** Machine time is an estimate: about 3 hours unattended at 2 s per host for roughly 500 domains. My time to review results: about an hour. Needs a host with port 25 open to verify anything. |
| **[Hunter](https://hunter.io/pricing)** | Starter $49/mo billed monthly ($34/mo yearly), 2,000 credits/month; a verification costs 0.5 credit | About **$49**: 1,000 finds plus 1,000 verifications is 1,500 credits, which fits in one month of Starter |
| **[Snov.io](https://snov.io/pricing)** | Starter $39 (comparison table, billing period not labelled; $29.25/mo on the annual toggle), 1,000 credits shared between finding and verifying; Pro S $99, 5,000 credits | **$39** for finding only. **$99** to find and verify (Pro S). |
| **[ZeroBounce](https://www.zerobounce.net/email-validation-pricing)** | Pay-as-you-go from $39 for 2,000 validations; Email Finder uses 20 credits per successful find | About **$19.50** to verify 1,000 addresses I already have (minimum purchase $39). The price of 20,000 finder credits isn't shown on the page. |
| Apollo, Prospeo | Pages render prices with JavaScript, so I couldn't read figures on 7 Dec 2026 | Not included rather than guessed |

**Hit rates** (estimates, labelled as such):

- **Measured, DIY, without SMTP:** 2% public and 1% likely. 76% of founders have a published team inbox.
- **Estimated, DIY with SMTP probing:** perhaps 20–40% of guesses would move to verified or invalid; the rest sit behind catch-all domains `[CONFIRM: estimate, not measured]`.
- **Estimated, commercial finders on small Indian startups:** perhaps 40–70% of founders found, with "risky/accept-all" common on Google Workspace domains `[CONFIRM: estimate from general experience, not measured here]`.

For this product the gap matters less than it looks. The recommended first contact is often the company's own published inbox, and a guessed address is never sent to.

## Limitations and trade-offs

- **92 startups, all YC.** It's one source with good founder data and clear terms. Other good startups are invisible to Warmline. Adding more sources means founder data I can't cite as cleanly.
- **Emails are mostly guesses.** Only 3 of 89 have evidence beyond MX. I chose masking and honesty over looking complete.
- **Founder facts come from bios.** If a founder's bio doesn't mention their school, a same-college match is missed. It's never invented.
- **Rules-based CV extraction** handles conventional CV layouts. Unusual layouts, scanned PDFs (no OCR) and non-English CVs need the form. The model tiers help when they're available.
- **Template drafts are plain.** They're true and short, but they read like a careful template. The model tiers write better, and are checked the same way.
- **The truthfulness check is lexical.** It catches invented names, numbers and acronyms, but not a false claim made only of ordinary words ("I love your culture"). That's why every sentence stays editable and the user reads it before sending.
- **Hosted, the only tiers are WebLLM** (if WebGPU is available and the user downloads the model) **and rules.** Ollama only works locally.
- **Data ages.** Each row shows when it was read, but nothing refreshes it automatically.

## Beyond the product

Ideas I'd pursue next, and what I learned, are in [`BEYOND.md`](BEYOND.md). In short:

- the best "email finder" for this audience is a warm path (a shared college group, an open-source contribution), not a better guesser;
- a weekly refresh of hiring signals would make the watchlist useful;
- founders should be able to say how they'd like to be contacted.

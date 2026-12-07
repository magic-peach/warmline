# Methodology

Warmline helps a student or early-career engineer write to founders of early-stage Indian startups. It finds the people with whom they share something real, then writes a short email built only from facts both sides can check. This note explains the choices I made, what I measured, and where it falls short.

## Approach

I started from the failure mode of cold email tools: they're good at volume and bad at truth. A founder can tell in one line whether a student read anything about them. A model asked to "personalise" will invent a shared interest if it has to. So I made one rule and built around it: **every sentence in a draft must point at a fact, and every fact must point at its source.** For the user that's a line of their CV; for the founder it's a public page and the date it was read.

That rule shaped the product:

1. **Start (your background).** The CV is read in the browser. Each extracted fact keeps the CV line it came from, so the user can check it, edit it or delete it before anything is written.
2. **Matches.** Ranking is a sum of named parts (same college, same company, shared stack, sector, city, stage, hiring, technical founder, semantic similarity). Each part is visible on hover. Every "why relevant" reason links a fact of yours to a fact of theirs.
3. **Founder page.** A short brief whose every sentence cites numbered public sources, an audit of how the email address was found, warm-intro paths, and small "build something for them" project ideas.
4. **Compose and the review queue.** The draft is shown as a letter. A checker marks any sentence whose specific claims aren't backed by a fact ("unsupported, edit or remove") and blocks the test send until it's fixed. A pitch coach suggests fact-backed improvements, and a deliverability check scores what spam filters react to. Sends go only to the user.
5. **Outreach.** A manual board. Day-4 and day-9 follow-ups are planned in the founder's send window and stop when a reply is logged. Pasted replies are classified on the same screen, and each comes with a next step and an answer draft.

I kept the scope to what a student would really use in a week of outreach: 5 to 20 thoughtful emails, not 500.

## Data sourcing

The pool is 106 startups and 201 founders, rebuilt by scripts from public pages (details in `data/README.md`): 92 YC companies chosen by a written rule, plus 14 companies (31 founders) that two community lists pointed to and that I then confirmed on primary sources.

- **Candidates.** I used the open [yc-oss](https://github.com/yc-oss/api) dataset of YC's public directory (6,414 companies) and filtered it by a written rule in `data/criteria.json`: India, active, early stage, 2019 batch or later, at most 150 people, a software tag, no hardware/health/food/real-estate tags, at least one founder listed.
- **Founders.** I read them from each company's public YC page: name, title, bio, links. robots.txt there allows `/companies/<slug>` and disallows only the search URLs, which I didn't use. No logins anywhere.
- **Community lists, for discovery only.** Two StartupsMap community spreadsheets (Bengaluru AI & agentic startups 2026, with its "website not confirmed" tab; Bangalore startups contacts) gave 160 rows, 156 distinct companies. None of their facts are used. `scripts/data/discover.mjs` removes duplicates by domain, name and founder name, then re-checks each new company through the same polite fetcher:
  - **YC companies** go through the same rule as above, using yc-oss and the YC page.
  - **Other companies** are kept only if their own site loads, names at least one listed founder, and shows an Indian presence (an Indian city, an Indian company name such as "Pvt Ltd", or "based in/HQ … India"; event and customer lines don't count). The site must also describe a software product. Stage and team size usually aren't on a website, so the list's funding note was only allowed to *remove* a company (Series B or later, "unicorn", or $50M or more raised), never to add one. These companies have no team size on record, and the UI says "Not YC".
  - **Outcome:** 41 were already in the pool, 14 were kept, and 101 were dropped. The reasons for dropping were: no listed founder named on the company's own pages (31; mostly JavaScript-only sites); YC companies that fail the rule (22: growth stage, acquired, US-based, excluded or no software tag, or batch before 2019); no Indian presence on the site (16); no founder named in the list (11); the site couldn't be read (7); excluded sector (6); late stage (3); no website (3); a YC page belonging to a different company (1); and no software product (1).
  - Every kept row has `discovered_via: "StartupsMap community list"`, and its sources are the primary pages. The full audit, with every candidate and its reason, is `data/discovery.json`.
- **Hiring.** I read the company homepage, followed it to a careers page or a known applicant-tracking page, and looked for engineering roles. Across the 106, 26 startups have an engineering role posted, 28 have a weaker signal, and 52 have none found. I kept the last group as a labelled **watchlist** rather than loosen the definition of "hiring", because a student may still want to write to them, and the UI says plainly that no signal was found on the date checked. A daily job (below) keeps the hiring fields fresh.
- **Founder facts.** School and past companies come from the founder's own bio and keep the exact sentence as evidence. 55 founders have a school and 54 have past companies (for the 14 companies outside YC, this comes from the team text on their own about pages). The rest have bios too thin to say.
- **Politeness.** Every request checks robots.txt, waits 2 s per host, is cached on disk, and says who it is in its user agent. The first build fetched and cached 712 responses between 00:57 and 01:16 IST on 7 Dec 2026, according to the cache files' own timestamps.
- **Hiring refresh.** `scripts/data/refresh-hiring.mjs` re-reads each startup's public YC page (job postings) and its careers page through the same polite fetcher, and records when each role was first and last seen (`data/hiring-history.json`). A GitHub Action runs it daily at 08:00 IST and commits the data if it changed; it needs no secrets. Its first run in CI read all 92 YC pages and 33 careers pages, and found 1 role that hadn't been there in the morning. The hosted site picks the data up on its next deploy.

Things I chose not to use: LinkedIn (its terms forbid scraping), Crunchbase and Tracxn (logins and paywalls), and other VC portfolio pages. The portfolio pages are mostly JavaScript-rendered and rarely name founders, so they'd have added companies without the founder facts matching depends on. That's the main reason the YC pool is 92 rather than 120. The community lists were a way round that: they name the companies, and I confirm each one on a page I can cite.

## Email-finding method

The pipeline is in `scripts/emails/`. I ran it on 7 Dec 2026 on 146 founders at 75 startups: everyone at the 54 startups with a hiring signal, plus founders at watchlist startups for whom a community list gives an address. Each founder goes through these steps, and each step is recorded as evidence shown in the UI:

1. **Public first.** Read the company's own home, about, team, contact, privacy, terms and careers pages. An address counts as the founder's only if it matches their name. Privacy pages turned out to be useful: Indian companies often name a grievance officer there.
2. **Listed by a community list.** If a list gives this founder's address, it's a third-party claim. It's recorded with that origin and checked: syntax, MX, whether it's at the company's own domain, and whether it fits a pattern seen in a published address there. It's never marked verified. A team inbox from a list (support@, founders@) is shown as one only if it's at the company's domain and the company's own pages don't already publish one, and it's labelled as coming from the list.
3. **Pattern.** If a real person at the domain has a published address, learn the pattern (`first@`, `first.last@`, …) from it. Otherwise rank the usual patterns by how common they are, and say that this is a guess.
4. **Syntax**, then **MX** over DNS-over-HTTPS (Cloudflare), then **mail provider** from the MX hosts. An empty DNS answer is retried twice before it counts. One run had marked a domain with working MX as undeliverable.
5. **SMTP probe and catch-all test, only if outbound port 25 works.** The script tests this first. On my network it timed out, so it reports "port 25 blocked" and skips the probe rather than pretending.

**Status rule.** This lives in `src/lib/emailfinder/patterns.ts` and is unit-tested:

| Status | Meaning |
|---|---|
| **Public** | Published by the company itself, with the URL. |
| **Verified** | The mail server accepted the address *and* the domain is not catch-all. Never set without an SMTP acceptance. |
| **Likely** | The pattern was learned from a real address at the domain, and the domain has MX. |
| **Listed (unverified)** | A community list gives the address, and it passes syntax, MX and company-domain checks. Confidence is 50%, or 35% if it contradicts a pattern seen on the company's pages. |
| **Masked guess** (unknown) | The most common pattern, MX ok, no evidence. |
| **Invalid** | No MX record, or the address was rejected. |

**Results, 146 founders, 7 Dec 2026:**

| Status | Founders |
|---|---|
| Public | 9 |
| Verified | 0 (no SMTP probing possible from this network) |
| Likely | 4 |
| Listed (unverified) | 4 |
| Masked guess | 129 |
| Invalid | 0 |

- **Mail providers:** Google Workspace 137, Microsoft 365 8, Zoho 1.
- **Coverage:** 364 company pages were read; robots.txt blocked 9.
- **Team inboxes:** 112 of the 146 founders' companies publish one on their own pages (hello@, founders@, careers@…). For 10 more, only a community list gives one. The profile shows the inbox, because it's often the more polite first contact.

**How good is the pattern guess? A measured, small test.** For 11 founders, a community list gives an address at the company's own domain that matches the founder's name. I withheld that address and ran the guesser as it would run without it: public pages, then a pattern from a teammate's published address, then the most common pattern. **Its top guess matched the listed address for 11 of 11 founders** (`scripts/emails/measure-guesser.mjs`, `data/pattern-check.json`). Caveats:

- n = 11.
- All 11 listed addresses are `first@`, which is also the guesser's default, so this tests one pattern, not the ranking.
- The list's own accuracy is unknown; its addresses aren't verified either.
- Lists carry addresses someone found published. 3 of the 11 were also on the company's own pages. Those skew towards short, public addresses, so the rate for founders no list covers is probably lower.

What it does show is that, where there's any evidence, small Indian startups mostly use `first@`. It doesn't show that a guessed address is deliverable.

This is an honest result, not a good-looking one. Founders of small Indian startups rarely publish their own address, and without port 25 a pattern guess can't be verified. That's why Warmline **masks guessed addresses**, never sends to them, and shows a confidence number with every status. On a host with port 25 open, the SMTP step would move some guesses to verified or invalid. Catch-all domains would stay unknown even then. I didn't measure how many of these domains are catch-all, because that also needs port 25.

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

**Drafts.** Drafts are at most 120 words, with one ask. There are three tones (warm, direct, formal), three subject lines, single-sentence rewording, and follow-ups for day 4 and day 9. The template tier opens with what you share, then ties your closest CV project to what the startup builds in one sentence ("I built Askdocs, a RAG assistant over college notes…, which is close to the AI work RocketSDR does"). It uses the CV's own words and picks phrasing per founder by a stable hash, so drafts vary but are reproducible. A unit test drafts for all 201 founders in 3 tones and 3 variants and requires every draft to pass the checker.

**Other tools, all held to the same rule:**

- **Pitch coach.** Up to five tips per draft. Each tip pairs one fact about you with one about them: a shared school or company, your closest project, a skill an open role or their description names, a posted role next to what you're looking for, a sector, the city, or something you marked as built. It shows both sources and a ready sentence that has already passed the checker. One click inserts the sentence before the ask, and the checks run again. When the draft already uses everything you share, the coach says so rather than padding.
- **Founder and product brief.** Claims come only from stored public facts (the YC page, the company site), numbered with their URLs. Rules write a three-sentence summary. With a model, each summary sentence must cite claim numbers and pass the truthfulness checker against those claims; anything else is dropped.
- **Paste a founder's profile.** The user copies a founder's public LinkedIn or X text themselves. Warmline keeps only the schools, companies, skills and a headline it recognises, each with its line number, in IndexedDB. The pasted text isn't stored, lines containing an email address or phone number are skipped, and one click deletes what was kept. Kept facts are labelled "from the profile you pasted", never as public record.
- **LinkedIn import (your own data).** The profile's "Save to PDF" file, or the account data export: the ZIP, of which only Positions.csv, Education.csv and Skills.csv are read, or those CSVs on their own. The facts merge into your list without duplicates (schools are compared by canonical name), each keeping its file and line.
- **Build something for them.** Two or three project ideas per startup, each 1–2 days of work: an evaluation set for AI products, an example on their public docs for developer tools, an onboarding teardown with one prototype fix, or a tiny version of the core idea. Each cites the public fact it rests on and comes with a README outline and an email hook. They're marked as suggestions. **An email can't say you built something for them** until you tick "I built this" and add a link: the checker flags "I built/made/prototyped … for you / your … / <startup>'s …" without that.
- **Warm intros.** Paths through a shared school or company: directly, via a co-founder, via another founder in the database who shares something with both of you, or via someone in your contacts list (pasted lines or LinkedIn's Connections.csv; only name, company, school and position are kept, in the browser). Every path lists its sources and says what is actually known. A shared school is not a friendship. With no path, it says so. Paths through a person come with a draft intro request for you to send yourself.
- **Hiring freshness.** Roles show "New role" (first seen after tracking began) or "Posted N days ago" (YC's own relative date, within 14 days), and every founder page says when hiring was last checked. A role from the last 30 days whose title names one of your skills earns the full hiring points and its own reason. Otherwise an engineering role gives 70% of them and a weaker signal 35%.
- **Deliverability.** This is separate from truthfulness. It scores spam-trigger words, link count, length (40–120 words), personalisation depth (at least two facts about them, and one sentence linking you and them), subject length, all caps (known acronyms such as IIT and SaaS allowed) and exclamation marks, and checks for an ask. Each failing item says how to fix it. **Check my sending domain** looks up SPF, DKIM at 16 common selectors and DMARC over Cloudflare DNS-over-HTTPS, from the browser, sending only the domain name. It explains them in plain English. For gmail.com and other provider domains, it explains that the provider handles them.
- **Replies.** A pasted reply is tagged interested, later, referral, not now or no. Rules decide on the hosted site. With Ollama, the model's label counts only if the phrase it quotes is really in the reply. The UI shows the deciding words, updates the tracker (a check-back in 14–45 days for "later", closed for "no" or "not now"), and offers a short answer draft that passes the checker. Replies stay in the browser and can be deleted.
- **Send time and follow-ups.** The send window comes from the startup's location: Tue–Thu 10:00–11:30 IST for India, or US morning for US-based startups. The day-4 and day-9 follow-ups are planned at the first test send, each on the next weekday in that window. They stop when a reply is logged or the card moves past "sent", and can be exported as .ics reminders (no attendees, so importing them emails no one). **Nothing is sent automatically.**

**Truthfulness check.** This lives in `src/lib/email/check.ts` and is unit-tested:

- every capitalised word, acronym or number in a sentence must appear in a fact the sentence cites;
- a word the model forgot to cite is accepted if a short canonical fact (a school, company, tag or skill) contains it, and the UI shows it as "not cited, but backs a word here";
- numbers must always be cited, and only from the side the sentence is about (your year from your facts, never their YC batch year);
- the first word counts too ("Rahul from your team suggested…" is flagged), unless it's an ordinary opener;
- restating a cited fact in another form is fine ("LLMs" for "LLM", "Kubernetes-based"), as are generic role words such as founder, team and backend;
- saying you built something for them needs a ticked "I built this" with a link;
- a long CV line can't vouch for a single word, so "time-series" can't support "Series B";
- a first-person claim needs a fact about you, and a claim about them needs a public fact;
- anything else is flagged "Unsupported, edit or remove" and blocks sending.

The same check also scores length, spam phrases, personalisation and having exactly one ask, giving the quality score used in batch review.

## Tools and AI used

I built Warmline with **Claude Code** (Anthropic's coding agent). I set the requirements and made the product, data and privacy decisions. Claude Code wrote most of the code, ran the scrapers and tests, and checked the UI in a browser, and I reviewed what it produced.

At runtime, Warmline uses **only open-source models and free tools. No API keys.** It picks the best tier available and shows which one is in use:

| Tier | When | Used for |
|---|---|---|
| **Ollama, qwen2.5:7b** | Ollama is running on the user's machine | CV extraction (second pass), drafts, rewording |
| **WebLLM, Qwen2.5-1.5B-Instruct** (q4f16), *experimental* | The browser has WebGPU and the user opts in | Rewording single sentences, brief summaries, CV extraction second pass. Not full drafts (see below). |
| **Rules and templates** | Always available; the default on the hosted site | Extraction, drafts, rewording, briefs, coach tips, reply tags |

**The in-browser model, tested once end to end** in Chrome on my Mac (Apple Silicon, WebGPU) on 7 Dec 2026:

- **Download:** about 933 MB of browser cache (measured with the Cache Storage API), finished within 275 s of clicking.
- **Warm start:** 4.5–5 s to load from cache on later visits.
- **Bugs found and fixed:** WebLLM 0.2.89 threw "Cannot pass non-string to std::string" when asked for `json_object` output, and the 1.5B model cited facts by number. I dropped the JSON mode and accept numbered citations.
- **Results:** a full draft took 10–17 s, but the drafts were generic ("Js, TypeScript, Redis… SuperKalam uses these tools as well!") and dropped the ask. So that tier now only rewords single sentences: about 8 s each, checked as usual.
- **Status:** opt-in and labelled experimental.

Every tier's output goes through the same checks. For CV extraction, a model must cite the line number of each fact, and a fact that isn't on its line is dropped. For drafts, the truthfulness checker runs as above. Rules run first and instantly, so the app never waits on a model.

Other tools:

- **transformers.js:** MiniLM embeddings in the browser.
- **pdf.js:** CV text extraction, in the browser.
- **zod:** schemas for model output.
- **Dexie/IndexedDB:** user data stays in the browser, with JSON export and import.
- **nodemailer** with **Ethereal**, **Mailpit**, or optionally the user's own SMTP: test sends.
- **Cloudflare DNS-over-HTTPS:** MX lookups, and SPF/DKIM/DMARC for the sending-domain check.
- **fflate:** reading the LinkedIn data-export ZIP in the browser.
- **GitHub Actions:** CI, and the daily hiring refresh.

## Tech stack and architecture

Next.js 16 (App Router) with TypeScript and Tailwind 4, deployed on Vercel's free tier.

- **The database** is a static JSON file built by scripts, fetched once per visit and cached.
- **Everything personal stays in the browser:** the CV, facts, drafts, tracker, pasted founder profiles (only what was kept), contacts and replies live in IndexedDB.
- **The server has two routes:** `/api/send` (test sends) and `/api/ollama` (a proxy to a local Ollama, which only does anything when run locally).

**The send guard** (`src/lib/send/guard.ts`) is the piece I cared most about:

- The client never supplies a recipient. The founder's address is passed for display only.
- With real SMTP configured, the server refuses to start unless `TEST_RECIPIENT` is set, and rewrites every send to that one address.
- With a capture sink (Ethereal or Mailpit), mail goes to the user's own address inside the sink.
- Every message gets a `[TEST]` subject and a footer, and the UI says "Test mode: delivered to …, not to <founder>".

There is no code path that takes a recipient from the request. Unit tests cover the guard, and the end-to-end test checks a real delivery captured by Mailpit.

**No tracking pixels.** Open tracking is unreliable (Apple Mail Privacy Protection preloads images), it's a privacy cost the founder never agreed to, and image-heavy cold mail is more likely to be filtered. The tracker is manual on purpose.

**Quality.**

- 80 unit tests: scoring, extraction, the truthfulness checker in both directions, every template draft for every founder, the send guard, email patterns, the coach, briefs, paste and LinkedIn parsing, intros, deliverability and DNS verdicts, hiring merges, reply tags, the planner, community-list parsing and the "listed" email status.
- Two Playwright tests: the full demo flow (a made-up claim is blocked), and the founder tools (paste, coach tip applied, a "built for you" claim blocked, a test send, a reply logged and the follow-ups stopped).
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
- **DIY with SMTP probing: not measured.** Probing would settle some guesses as verified or invalid, but catch-all domains would stay unknown. I can't say how many without a host where port 25 is open.
- **Commercial finders: not measured here.** They add their own databases to probing, so they would likely find more addresses. They also label catch-all results "risky" or "accept-all", which isn't the same as verified.

For this product the gap matters less than it looks. The recommended first contact is often the company's own published inbox, and a guessed address is never sent to.

## Limitations and trade-offs

- **Mostly YC.** 92 of the 106 startups come from YC, one source with good founder data and clear terms. The other 14 came from community lists and were confirmed on their own sites. For those, there's no team size or YC batch, and founder backgrounds are only what their about pages say. Companies whose sites render only with JavaScript couldn't be confirmed and were left out (31 of the list's candidates), so the pool still misses good startups.
- **Emails are mostly guesses.** Only 17 of 146 have evidence beyond MX: 9 public, 4 likely, and 4 listed by a community list, which is a third-party claim. I chose masking and honesty over looking complete.
- **Founder facts come from bios.** If a founder's bio doesn't mention their school, a same-college match is missed. It's never invented.
- **Rules-based CV extraction** handles conventional CV layouts. Unusual layouts, scanned PDFs (no OCR) and non-English CVs need the form. The model tiers help when they're available.
- **Template drafts are still templates.** They now vary their openings and tie a project to the startup in one sentence, but a careful reader can tell. Ollama writes better, and is checked the same way. The in-browser model wasn't good enough for whole drafts.
- **The truthfulness check is lexical.** It catches invented names, numbers and acronyms, but not a false claim made only of ordinary words ("I love your culture"). That's why every sentence stays editable and the user reads it before sending.
- **Hosted, the only tiers are WebLLM** (experimental, if WebGPU is available and the user downloads about 1 GB) **and rules.** Ollama only works locally.
- **Data ages, less now.** Hiring is refreshed daily, but founder bios and emails are not. The hosted copy updates only when it's redeployed, because the Vercel project isn't connected to git.
- **The reply classifier and deliverability check are rules.** They explain themselves, but they miss sarcasm, unusual phrasing and non-English replies. Unclear replies are tagged "later", so nothing is closed by mistake.
- **No social-profile scraping, on purpose.** LinkedIn's and X's terms forbid automated collection. Collecting people's details across platforms without their knowledge is a privacy problem, whatever the terms say. And scraped profiles go stale and are often wrong (old titles, someone with the same name), which would undercut a tool whose point is that every fact is true. Instead:
  - Warmline uses public, terms-allowed sources (the YC page, the company's own site), each with its URL and date.
  - For more, it lets the user paste what they themselves read on a profile. It keeps only the schools, companies and skills it finds, with line numbers, in their browser; they can delete them, and they're labelled as pasted, not as public record.
  - Your own LinkedIn data comes in only through files LinkedIn gives you.

## Beyond the product

Ideas I'd pursue next, and what I learned, are in [`BEYOND.md`](BEYOND.md). In short:

- the best "email finder" for this audience is a warm path (a shared college group, an open-source contribution), not a better guesser; the intro finder is a first step;
- showing beats telling: a small project built for a startup, linked from the email, is worth more than any sentence;
- founders should be able to say how they'd like to be contacted.

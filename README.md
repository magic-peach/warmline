# Warmline

Cold emails to founders of early-stage Indian startups, built only from facts you and they really share.

**Hosted:** https://warmline-eta.vercel.app · runs free, no keys, nothing to sign up for

Add your CV. Warmline pulls out your schools, companies, skills and interests, each linked to the CV line it came from. It ranks founders of 106 early-stage Indian software startups by what you have in common, and drafts a short email for each. A checker marks any sentence that isn't backed by a fact, and test sends go only to you.

![Compose: the draft as a letter, its checks, and the test-mode postmark](docs/screenshots/3-review-light.png)

## Try the demo in two minutes

1. Open the hosted site and choose **Use the demo profile** (a fictional final-year student). Click any fact, such as *IIT Delhi*, to see the CV line it came from. Add any email address for test sends, for example `you@example.com`.
2. **Matches.** Founders are ranked for you. Each match draws a thread from your fact to theirs; click a reason ("You and Siddarth both studied at IIT Delhi") to see both sources, and hover or focus the score for its breakdown. Filter by sector, stage, city, hiring, YC or not, and email status, and switch between list and gallery. Click *Hide* on one startup and watch similar ones move down.
3. **Draft the top 5**, then go through them in the **Review queue** (<kbd>J</kbd>/<kbd>K</kbd>), or open one in **Compose**. Click a sentence to see the facts behind it. Edit one to add something untrue, such as "I won ICPC in 2024": it's marked *Unsupported* and sending is blocked.
4. **Send test to me.** The message goes to a throwaway Ethereal inbox (there's a link to open it), never to the founder. The letter gets a postmark.
5. **Outreach.** The send is logged, with a follow-up due in 4 days. Export as CSV or JSON.

The app has one screen per job: Start, Matches, Compose, Review queue, Outreach and Tools, with founder pages under Matches. <kbd>⌘</kbd>&nbsp;<kbd>K</kbd> works on every screen. The design notes are in [`docs/DESIGN.md`](docs/DESIGN.md).

Then try the newer tools (all in the demo):

6. Under the draft, **Apply** a pitch-coach tip: the sentence goes in before your ask and the checks run again. The **Deliverability** box scores the email, and **Check my sending domain** reads SPF, DKIM and DMARC (try `gmail.com`, then your own domain).
7. Paste a made-up reply in **Got a reply?**, e.g. "circle back next month". It's tagged *Later*, with the words that decided it and an answer draft. **Log reply in the tracker** stops the follow-ups.
8. Open a founder's **profile** for:
   - a brief with numbered sources;
   - **Paste their profile** (text you copied yourself);
   - **Warm intros**;
   - **Build something for them**: tick *I built this* and add a link, and the coach offers it as a line for the email.

Also see **The data and how it's checked** (selection rule, sources, the full email-finder audit). <kbd>⌘K</kbd> opens commands.

## Features

| | What it does | Grounded in |
|---|---|---|
| **Fact extraction** | Schools, companies, skills, projects and interests from your CV, or from your own LinkedIn export (profile PDF, or the data-export ZIP/CSVs). Deduplicated, with file and line. | Your files |
| **Ranking** | Weighted, visible parts: shared college or company, stack, sector, city, fresh roles matching your skills, MiniLM similarity. | Both sides, cited |
| **Drafts** | Under 120 words, 3 tones, varied but reproducible templates; Ollama when local. | Cited facts only |
| **Truthfulness check** | Flags names, numbers and acronyms no cited fact backs, and "I built X for you" unless you ticked it. It blocks the send. | The fact book |
| **Pitch coach** | Up to 5 tips. Each pairs one fact about you with one about them, and is applied in one click. | Both sides, cited |
| **Founder brief** | A 3-sentence summary whose sentences cite numbered public sources; a model's version is kept only where it passes the checker. | YC page, company site |
| **Paste a founder's profile** | Keeps only schools, companies and skills you pasted, in your browser, deletable. | What you pasted |
| **Build something for them** | 2–3 project ideas, 1–2 days each, with a README outline and an email hook. | Their public product |
| **Warm intros** | Paths via a shared school or company, a co-founder, other founders in the database, or your contacts list. It says when there's none. | Stored facts only |
| **Hiring freshness** | A daily refresh (GitHub Action) records each role's first-seen date: "New role" and "Posted N days ago" badges, and "last checked". | YC and careers pages |
| **Deliverability** | Spam words, links, length, personalisation, subject, caps, exclamation marks and the ask, each with a fix; SPF, DKIM and DMARC over DoH. | Rules, DNS |
| **Replies** | Tags interested, later, referral, not now or no; shows why; updates the tracker; drafts an answer. | The pasted reply |
| **Send time and follow-ups** | A send window from the founder's location, day-4 and day-9 follow-ups that stop on reply, and .ics reminders. Never sends by itself. | Startup location |

| | |
|---|---|
| ![Start: your background](docs/screenshots/1-background-light.png) | ![Matches](docs/screenshots/2-people-dark.png) |
| ![Founder page](docs/screenshots/4-profile-light.png) | ![Outreach](docs/screenshots/5-track-dark.png) |
| ![Pitch coach and deliverability](docs/screenshots/7-coach-light.png) | ![Warm intros, brief and paste box](docs/screenshots/8-founder-tools-dark.png) |
| ![A reply, classified, with an answer draft](docs/screenshots/9-reply-light.png) | ![Tools: data and sources](docs/screenshots/6-data-dark.png) |
| ![Matches on a phone, with the tab bar](docs/screenshots/10-mobile-light.png) | ![Matches on a phone, dark](docs/screenshots/10-mobile-dark.png) |

## How it works

```mermaid
flowchart LR
  subgraph Build["Build time: scripts/, polite, cached, robots.txt respected"]
    YC[yc-oss dataset + public YC pages] --> SEL[select.mjs<br/>data/criteria.json]
    CAR[company homepages + careers pages] --> SEL
    SEL --> DB[(data/startups.json<br/>106 startups, 201 founders)]
    LISTS[community lists<br/>discovery only] --> DISC[discover.mjs<br/>re-checked on YC page or own site] --> SEL
    DB --> EM[emails pipeline<br/>public, pattern, MX via DoH]
    EM --> DB
    DB --> EMB[MiniLM vectors<br/>public/data/embeddings.json]
  end
  subgraph Browser["Browser: your data stays here"]
    CV[CV PDF: pdf.js] --> EX[facts: rules, then model<br/>each checked against its CV line]
    EX --> IDB[(IndexedDB: Dexie)]
    IDB --> RANK[rank: shared facts + MiniLM]
    DB -. fetched once .-> RANK
    RANK --> DRAFT[draft: rules / WebLLM / Ollama]
    DRAFT --> CHECK[truthfulness + quality check]
    CHECK --> TRACK[tracker]
  end
  subgraph Server["Next.js server"]
    SEND["/api/send<br/>allowlist guard"] --> SINK[Ethereal / Mailpit / your own inbox]
    OLL["/api/ollama"] --> OLLAMA[local Ollama]
  end
  CHECK -- test send --> SEND
  DRAFT -. local only .-> OLL
```

### AI tiers

Warmline picks the best one available automatically. The badge at the bottom left shows which one is in use and lets you switch.

| Tier | Where | Model | Used for |
|---|---|---|---|
| Ollama | Running locally with Ollama installed | `qwen2.5:7b` | Full drafts (about 13 s), rewording, CV extraction (second pass), briefs, reply tags |
| In-browser, **experimental** | Any browser with WebGPU; you opt in | `Qwen2.5-1.5B-Instruct` (WebLLM, q4f16) | Rewording single sentences, briefs. Not full drafts. |
| Rules and templates | Everywhere; the hosted default | none | Everything, instantly |

By environment:

- **Hosted:** rules, plus the in-browser model if you download it.
- **Local:** Ollama if it's running, else the same as hosted.
- **CI and e2e:** rules (`DISABLE_OLLAMA=1`).

**The in-browser model, tested once end to end** (Chrome on an Apple Silicon Mac, 7 Dec 2026):

- **Download:** about 933 MB of browser cache, done within 275 s.
- **Later loads:** about 5 s from cache.
- **Bugs found and fixed:** WebLLM 0.2.89 crashed on JSON mode ("Cannot pass non-string to std::string"), and the model cited facts by number.
- **Full drafts:** 10–17 s, but generic, and they dropped the ask.
- **Result:** it only rewords single sentences (about 8 s, checked like everything else) and stays labelled experimental.

Matching uses `all-MiniLM-L6-v2` via transformers.js (23 MB, in the browser), with word overlap until it loads. Every draft goes through the same checker, whichever tier wrote it.

### The data, in one paragraph

106 early-stage Indian software startups and 201 founders:

- **92 YC companies** (active, early stage, 2019 or later, at most 150 people, software), chosen by a written rule and a script.
- **14 more**, found through two StartupsMap community lists. The lists were used for discovery only: every row was re-checked against a primary source (the YC page, or the company's own site naming a founder and an Indian presence), and the facts come from there. 101 of the lists' 156 companies were dropped and 41 were already in the pool; [`data/discovery.json`](data/discovery.json) gives the reason for each.

54 show a hiring signal (26 with an engineering role posted); the rest are a labelled watchlist. Schools and past companies come from public bios, each with the quoted sentence and URL. See [`data/README.md`](data/README.md).

### Founder emails, in one table

The pipeline ran on 7 Dec 2026 on 146 founders: everyone at hiring startups, plus founders a community list gives an address for. The steps are public pages first, then the list's address as an unverified claim, then pattern inference, syntax, MX over DNS-over-HTTPS, and provider. An SMTP probe runs only if port 25 is open; it wasn't, so nothing is marked verified.

| Public | Verified | Likely | Listed (unverified) | Masked guess | Invalid | Team inbox on the company's site |
|---|---|---|---|---|---|---|
| 9 | 0 | 4 | 4 | 129 | 0 | 112 (+10 only on a list) |

**Pattern guesser, measured:** for the 11 founders where a list gives an address at the company's domain, our top guess (made with that address withheld) matched 11 of 11. All 11 use `first@`, the sample is small, and the list's accuracy is unknown; see [the methodology](docs/METHODOLOGY.md#email-finding-method).

Guessed addresses are masked in the app and in this repo, and nothing is ever sent to them. The full method, and costs against Hunter, Snov.io and ZeroBounce, are in [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md).

## Run it locally

Requires Node 24.

```sh
git clone https://github.com/magic-peach/warmline && cd warmline
npm install
npm run dev            # http://localhost:3000, test sends go to Ethereal
```

**Optional: a local model.** Install [Ollama](https://ollama.com), then run:

```sh
ollama pull qwen2.5:7b   # about 4.7 GB; Warmline detects it automatically
```

**Optional: a local test inbox.** Captures every test send on your machine.

```sh
docker compose up -d mailpit
echo "MAILPIT_SMTP=127.0.0.1:1025" >> .env.local
# open http://localhost:8025
```

**Optional: real delivery to your own inbox.** Set `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` (for example a Gmail app password) and `TEST_RECIPIENT` in `.env.local`; see `.env.example`. The server sends only to `TEST_RECIPIENT`, whatever the browser asks for, and refuses to start real SMTP without it.

**Checks:**

```sh
npm test               # 80 unit tests
npm run e2e            # Playwright: the demo flow, and the founder tools + reply flow
npm run typecheck && npm run lint
```

**Rebuild the data** (polite and slow on purpose, cached in `data/cache/`):

```sh
npm run data:yc && node scripts/data/discover.mjs   # lists in data/private/community/ (gitignored)
npm run data:careers && npm run data:select
npm run data:emails && npm run data:select && npm run data:embed
node scripts/data/refresh-hiring.mjs   # daily in CI: .github/workflows/refresh-hiring.yml
node scripts/emails/measure-guesser.mjs # pattern guess vs list addresses -> data/pattern-check.json
```

## Privacy and safety

- Your CV, facts, drafts, tracker, pasted profiles (only what was kept), contacts and replies live in your browser (IndexedDB). Export or import them as JSON, or reset them, from the sidebar.
- The sending-domain check sends only the domain name to Cloudflare's DNS-over-HTTPS.
- Test sends never reach a founder. The recipient is decided on the server and is never taken from the request. Unit tests and the end-to-end test cover this.
- No tracking pixels or open tracking. The tracker is manual; [the methodology](docs/METHODOLOGY.md#tech-stack-and-architecture) explains why.
- No API keys. `.env.example` lists only optional settings, and `.env*` files are gitignored.

## Limitations

- The pool is mostly YC companies (one source with clean founder data and clear terms). Community lists added 14 more, but only where the company's own site could be read and named a founder, so JavaScript-only sites and other good startups are still missing.
- Founder emails are mostly unverified guesses, because port 25 is blocked on most networks. They're shown masked, with their confidence.
- The rules extractor handles conventional CVs. Scanned PDFs need the form.
- The truthfulness check catches invented names, numbers and acronyms, not every false sentence. Read before you send.
- Ollama works only when you run Warmline locally. The in-browser model is experimental and rewords only.
- The hiring data refreshes daily in the repo, but the hosted site shows it only after a redeploy, because Vercel isn't connected to git here.
- The reply classifier and deliverability check are rules: clear and explainable, but they miss unusual phrasing.
- No LinkedIn or X scraping, on purpose (their terms, privacy, and stale data). You paste what you read yourself, and Warmline keeps only schools, companies and skills, in your browser. See [the methodology](docs/METHODOLOGY.md#limitations-and-trade-offs).

## Docs

- [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md): approach, data, email finding, matching, AI, architecture, costs, limitations
- [`docs/BEYOND.md`](docs/BEYOND.md): what I learned and would build next
- [`docs/FORM_NOTE.md`](docs/FORM_NOTE.md): the short version
- [`data/README.md`](data/README.md): sources, selection rule, fields

Built with Claude Code as a coding assistant. At runtime it uses only open-source models.

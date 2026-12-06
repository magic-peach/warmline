# Warmline

Cold emails to founders of early-stage Indian startups, built only from facts you and they really share.

**Hosted:** https://warmline-eta.vercel.app · runs free, no keys, nothing to sign up for

Add your CV. Warmline pulls out your schools, companies, skills and interests, each linked to the CV line it came from. It ranks founders of 92 early-stage Indian software startups by what you have in common, and drafts a short email for each. A checker marks any sentence that isn't backed by a fact, and test sends go only to you.

![Review and send: the draft as a letter, checks, and the test-mode postmark](docs/screenshots/3-review-light.png)

## Try the demo in two minutes

1. Open the hosted site and choose **Use the demo profile** (a fictional final-year student). Click any fact, such as *IIT Delhi*, to see the CV line it came from. Add any email address for test sends, for example `you@example.com`.
2. **Find people.** Founders are ranked for you. Click a reason ("You and Siddarth both studied at IIT Delhi") to see both sources, and hover the score for its breakdown. Click *Not interested* on one startup and watch similar ones move down.
3. **Draft the top 5**, then review them one by one (<kbd>J</kbd>/<kbd>K</kbd>). Click a sentence to see the facts behind it. Edit one to add something untrue, such as "I won ICPC in 2024": it's marked *Unsupported* and sending is blocked.
4. **Send test to me.** The message goes to a throwaway Ethereal inbox (there's a link to open it), never to the founder. The letter gets a postmark.
5. **Track outreach.** The send is logged, with a follow-up due in 4 days. Export as CSV or JSON.

Also see a founder's **profile** (research notes, each with a source and date, plus an audit of how their email was looked for) and **The data and how it's checked** (selection rule, sources, the full email-finder audit). <kbd>⌘K</kbd> opens commands.

| | |
|---|---|
| ![Background](docs/screenshots/1-background-light.png) | ![People](docs/screenshots/2-people-dark.png) |
| ![Profile](docs/screenshots/4-profile-light.png) | ![Track](docs/screenshots/5-track-dark.png) |

## How it works

```mermaid
flowchart LR
  subgraph Build["Build time: scripts/, polite, cached, robots.txt respected"]
    YC[yc-oss dataset + public YC pages] --> SEL[select.mjs<br/>data/criteria.json]
    CAR[company homepages + careers pages] --> SEL
    SEL --> DB[(data/startups.json<br/>92 startups, 170 founders)]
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

| Tier | Where | Model | Notes |
|---|---|---|---|
| Ollama | Local runs | `qwen2.5:7b` | Used if Ollama is running on your machine. |
| In-browser | Any browser with WebGPU | `Qwen2.5-1.5B-Instruct` (WebLLM, q4f16) | You opt in; about 1 GB downloaded once, then cached. |
| Rules and templates | Everywhere | none | Instant; the hosted default. |

Matching uses `all-MiniLM-L6-v2` via transformers.js (23 MB, in the browser), with word overlap until it loads. Every draft goes through the same checker, whichever tier wrote it.

### The data, in one paragraph

92 YC-backed Indian startups (active, early stage, 2019 or later, at most 150 people, software), chosen by a written rule and a script. 47 show a hiring signal (24 with an engineering role posted); the rest are a labelled watchlist. 170 founders, with schools and past companies taken from their public bios, each with the quoted sentence and URL. See [`data/README.md`](data/README.md).

### Founder emails, in one table

The pipeline ran on 7 Dec 2026 on the 89 founders at hiring startups: public pages first, then pattern inference, syntax, MX over DNS-over-HTTPS, and provider. An SMTP probe runs only if port 25 is open; it wasn't, so nothing is marked verified.

| Public | Verified | Likely | Unverified guess | Invalid | Company publishes a team inbox |
|---|---|---|---|---|---|
| 2 | 0 | 1 | 86 | 0 | 68 |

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
npm test               # unit tests: scoring, extraction, truthfulness, send guard, email rules
npm run e2e            # Playwright: the demo flow end to end
npm run typecheck && npm run lint
```

**Rebuild the data** (polite and slow on purpose, cached in `data/cache/`):

```sh
npm run data:yc && npm run data:careers && npm run data:select
npm run data:emails && npm run data:select && npm run data:embed
```

## Privacy and safety

- Your CV, facts, drafts and tracker live in your browser (IndexedDB). Export or import them as JSON, or reset them, from the sidebar.
- Test sends never reach a founder. The recipient is decided on the server and is never taken from the request. Unit tests and the end-to-end test cover this.
- No tracking pixels or open tracking. The tracker is manual; [the methodology](docs/METHODOLOGY.md#tech-stack-and-architecture) explains why.
- No API keys. `.env.example` lists only optional settings, and `.env*` files are gitignored.

## Limitations

- The pool is YC companies only (one source with clean founder data and clear terms), so other good startups are missing.
- Founder emails are mostly unverified guesses, because port 25 is blocked on most networks. They're shown masked, with their confidence.
- The rules extractor handles conventional CVs. Scanned PDFs need the form.
- The truthfulness check catches invented names, numbers and acronyms, not every false sentence. Read before you send.
- Ollama works only when you run Warmline locally.

## Docs

- [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md): approach, data, email finding, matching, AI, architecture, costs, limitations
- [`docs/BEYOND.md`](docs/BEYOND.md): what I learned and would build next
- [`docs/FORM_NOTE.md`](docs/FORM_NOTE.md): the short version
- [`data/README.md`](data/README.md): sources, selection rule, fields

Built with Claude Code as a coding assistant. At runtime it uses only open-source models.

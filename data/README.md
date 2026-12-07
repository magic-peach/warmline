# The startup database

`startups.json` is the only pool Warmline recommends from: **106 early-stage Indian software startups and 201 founders**, built on 7 Dec 2026. 92 are YC companies chosen by the rule below. 14 (31 founders) were found through community lists and confirmed on primary sources (see *Community lists*). It's read-only in the app and rebuilt by scripts. Every fact carries the URL it was read from and when.

## How it's built

```sh
npm run data:yc        # candidates + founders from public YC pages     -> data/raw/yc.json
node scripts/data/discover.mjs  # community lists, re-checked on primary sources -> data/raw/discovered.json, data/discovery.json
npm run data:careers   # homepage -> careers page, engineering roles     -> data/raw/careers.json
npm run data:select    # apply data/criteria.json, merge, tag            -> data/startups.json
npm run data:emails    # founder email pipeline (see scripts/emails/)    -> data/emails.json
npm run data:select    # again, to merge the email results
npm run data:embed     # MiniLM vectors for matching                     -> public/data/embeddings.json
```

## Daily hiring refresh

```sh
node scripts/data/refresh-hiring.mjs   # -> data/startups.json (hiring fields), data/hiring-history.json
```

The refresh re-reads each startup's public YC page (job postings) and its careers page through the same polite fetcher. For each role it records `first_seen` and `last_seen`, plus `posted_approx`, YC's own "posted N days ago" as a date. It then rewrites the startup's roles and hiring signal, using the same engineering-role rule as `select.mjs`:

- A role that's gone drops off the startup but stays in the history.
- A page that can't be read changes nothing.
- `hiring_baseline` is the day tracking began; a role first seen after it is shown as "New role".

[`.github/workflows/refresh-hiring.yml`](../.github/workflows/refresh-hiring.yml) runs it daily at 02:30 UTC (08:00 IST) and commits the two files if they changed, using only the built-in `GITHUB_TOKEN`; no secrets. Its first run, on 7 Dec 2026, read 92 YC pages and 33 careers pages, and found 1 new role. Companies outside YC have no YC page, so only their careers page is re-read. The hosted site shows new data after its next deploy.

## Community lists (discovery only)

Two StartupsMap community spreadsheets were used to find companies the YC rule can't see:

- "Bengaluru AI & Agentic AI Startups 2026": 95 rows, plus 12 on its "website not confirmed" tab;
- "Bangalore Startups Contacts": 53 rows.

The raw lists sit in `data/private/community/`, which is gitignored, because they include personal addresses. Nothing in them is used as a fact. `scripts/data/discover.mjs` works like this:

1. **Dedupe.** It removes duplicates within the lists and against the YC pool, by domain, normalised name and founder name. That leaves 160 rows, 156 companies, and 41 already in the pool.
2. **Re-check on a primary source,** with the same polite fetcher.
   - **YC companies** must pass the rule below, using yc-oss and their YC page.
   - **Other companies** are kept only if their own site loads, names a listed founder and shows an Indian presence (a city, "Pvt Ltd", or "based/HQ … India"). The site must also describe a software product.
   - Stage and team size are rarely on a website, so the list's funding note may only **drop** a company (Series B or later, "unicorn", $50M or more), never add one.
3. **Record.** Kept rows carry `discovered_via: "StartupsMap community list"`, and their `sources` are the primary pages. Founders cite the page that names them.

**Result:** 14 kept and 101 dropped. [`discovery.json`](discovery.json) lists every candidate with its outcome and reason. The most common reason for dropping is that no listed founder is named on the company's own pages (31), usually because the site renders only with JavaScript.

**Emails from the lists** are third-party claims. They're stored privately (`data/private/listed-emails.json`) and go through the email pipeline as status `listed`: syntax, MX, same domain as the company, and consistency with any pattern published there. They're never marked verified. In the committed files, personal addresses are masked, and only standard team inboxes (support@, founders@…) appear in full.

All fetching goes through `scripts/lib/polite.mjs`:

- it reads and obeys each host's robots.txt (longest match wins, ties go to Allow);
- it waits 2 s between requests to the same host;
- it caches every response on disk (`data/cache/`, gitignored), so a rebuild doesn't hit anyone twice;
- it identifies itself as `warmline-research/0.1 (student project; polite, cached, robots.txt respected)`.

## Sources

| Source | What it gives | Terms |
|---|---|---|
| [yc-oss/api](https://github.com/yc-oss/api) (`companies/all.json`) | The candidate list: 6,414 YC companies with location, status, stage, tags, team size | An open dataset built from YC's public directory |
| `ycombinator.com/companies/<slug>` | Founders (name, title, public bio, LinkedIn/X links), open jobs | robots.txt allows company pages (it disallows only the `/companies?` search URLs, which aren't used); no login |
| The company's own homepage and careers page | Hiring signal and engineering roles | robots.txt checked per host |
| The company's own about/team/contact/privacy/terms pages | Published email addresses (email pipeline only) | robots.txt checked per host |

Not used, on purpose: LinkedIn (no scraping, and its terms forbid it), Crunchbase or Tracxn (logins and paywalls), and GitHub commit emails (GitHub's Acceptable Use Policy forbids using them for unsolicited email). Other VC portfolio pages were considered, but most render with JavaScript and don't list founders, so they would have added companies without the founder facts that matching needs.

## Selection rule

This is written down in `criteria.json` and applied by `scripts/data/select.mjs`, with no hand-picking:

- a YC company located in India, status Active, stage Early, batch 2019 or later, team of 150 or fewer;
- at least one software tag (AI, developer tools, SaaS, B2B, infrastructure, data, security, fintech infrastructure…);
- none of the excluded tags (hardware, aerospace, medical devices, biotech, food, real estate);
- at least one founder listed.

**Hiring signal.** An engineering role on the YC page or the careers page counts as strong (26 startups). YC marking the company as hiring, or a careers page with no engineering role, counts as weaker (28). With no signal found, a company stays in as a labelled **watchlist** entry (52): it ranks lower, and the UI says no signal was found on the date checked. I chose this over loosening "hiring" until enough companies passed.

## Fields

**Per startup:** id, name, website, domain, one-liner, description, sector tags, rationale tags, stage, batch, founded year, city, location, remote-friendly, team size, hiring signal with roles and URLs and the date checked, tech hints (each with evidence and source), founders, and sources (url, what, retrieved_at).

**Per founder:** id, name, role, public bio, technical (yes/no), education and past companies (each with the sentence it came from and the URL), LinkedIn/X links as listed by YC, email (status, confidence, evidence steps, published team inbox), source URL and retrieved_at.

**Rationale tags** ("why work here") are defined in `criteria.json`, each with the rule that sets it: ai-native, dev-tools, infra, saas, hiring-engineers, hiring, technical-founder, small-team, recent-batch, remote-friendly, watchlist.

## Coverage, 7 Dec 2026 (after the community-list additions)

| | |
|---|---|
| Startups / founders | 106 / 201 (YC 92 / 170; from community lists 14 / 31) |
| Cities | Bengaluru 73, Gurugram 7, New Delhi 6, Hyderabad 5, others 15 |
| Founders with school found in their public bio | 55 |
| Founders with past companies found | 54 |
| Founders marked technical | 84 |
| Careers pages: engineering roles listed / page but no eng role / no careers link found / HTTP errors | 9 / 30 / 57 / 10 |

## Emails

`emails.json` holds the email pipeline's results. Only addresses the company itself publishes are stored in full. Inferred addresses are masked (`a•••@domain`). Full candidates go to `data/private/`, which is gitignored and never deployed. The method and results are in `docs/METHODOLOGY.md`.

## Limits

- YC bios are short and written by the founders, so school and company facts are only as complete as those bios.
- "Early stage" is YC's label, not a funding check.
- Team size changes. Every row says when it was read; hiring is re-read daily.

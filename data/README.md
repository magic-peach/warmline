# The startup database

`startups.json` is the only pool Warmline recommends from: **92 early-stage Indian software startups and 170 founders**, built on 7 Dec 2026. It's read-only in the app and rebuilt by scripts. Every fact carries the URL it was read from and when.

## How it's built

```sh
npm run data:yc        # candidates + founders from public YC pages     -> data/raw/yc.json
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

[`.github/workflows/refresh-hiring.yml`](../.github/workflows/refresh-hiring.yml) runs it daily at 02:30 UTC (08:00 IST) and commits the two files if they changed, using only the built-in `GITHUB_TOKEN`; no secrets. Its first run, on 7 Dec 2026, read 92 YC pages and 33 careers pages, and found 1 new role. The hosted site shows new data after its next deploy.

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

**Hiring signal.** An engineering role on the YC page or the careers page counts as strong (24 startups). YC marking the company as hiring, or a careers page with no engineering role, counts as weaker (23). With no signal found, a company stays in as a labelled **watchlist** entry (45): it ranks lower, and the UI says no signal was found on the date checked. I chose this over loosening "hiring" until enough companies passed.

## Fields

**Per startup:** id, name, website, domain, one-liner, description, sector tags, rationale tags, stage, batch, founded year, city, location, remote-friendly, team size, hiring signal with roles and URLs and the date checked, tech hints (each with evidence and source), founders, and sources (url, what, retrieved_at).

**Per founder:** id, name, role, public bio, technical (yes/no), education and past companies (each with the sentence it came from and the URL), LinkedIn/X links as listed by YC, email (status, confidence, evidence steps, published team inbox), source URL and retrieved_at.

**Rationale tags** ("why work here") are defined in `criteria.json`, each with the rule that sets it: ai-native, dev-tools, infra, saas, hiring-engineers, hiring, technical-founder, small-team, recent-batch, remote-friendly, watchlist.

## Coverage, 7 Dec 2026

| | |
|---|---|
| Startups / founders | 92 / 170 |
| Cities | Bengaluru 60, Gurugram 7, New Delhi 6, others 19 |
| Founders with school found in their public bio | 52 |
| Founders with past companies found | 49 |
| Founders marked technical | 72 |
| Careers pages: engineering roles listed / page but no eng role / no careers link found / HTTP errors | 7 / 26 / 50 / 9 |

## Emails

`emails.json` holds the email pipeline's results. Only addresses the company itself publishes are stored in full. Inferred addresses are masked (`a•••@domain`). Full candidates go to `data/private/`, which is gitignored and never deployed. The method and results are in `docs/METHODOLOGY.md`.

## Limits

- YC bios are short and written by the founders, so school and company facts are only as complete as those bios.
- "Early stage" is YC's label, not a funding check.
- Team size changes. Every row says when it was read; hiring is re-read daily.

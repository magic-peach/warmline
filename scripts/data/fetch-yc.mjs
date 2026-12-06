// Step 1 of the data pipeline: candidate Indian startups from YC's public data.
//
// 1. The company list comes from yc-oss (https://github.com/yc-oss/api), an open dataset
//    built from YC's public directory, so YC's search endpoint is never queried.
// 2. Each pre-filtered company's public YC page (allowed by ycombinator.com/robots.txt)
//    is read once, politely, for its founders, team size, city and job postings.
//    Pages embed this as JSON in a `data-page` attribute; only public fields are kept
//    (no avatars: their URLs are short-lived signed links).
//
// Output: data/raw/yc.json. Usage: node scripts/data/fetch-yc.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cachedFetch } from "../lib/polite.mjs";

const criteria = JSON.parse(await readFile("data/criteria.json", "utf8"));
const LIST_URL = "https://yc-oss.github.io/api/companies/all.json";

const decode = (s) =>
  s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

const batchYear = (b) => Number((b ?? "").match(/(\d{4})/)?.[1] ?? 0);

export function prefilter(c) {
  const inIndia =
    (c.regions ?? []).includes("India") || /\bIndia\b/.test(c.all_locations ?? "");
  if (!inIndia) return false;
  if (!criteria.status.includes(c.status)) return false;
  if (!criteria.stage.includes(c.stage)) return false;
  if (batchYear(c.batch) < criteria.min_batch_year) return false;
  if ((c.team_size ?? 0) > criteria.max_team_size) return false;
  const tags = c.tags ?? [];
  if (tags.some((t) => criteria.exclude_tags.includes(t))) return false;
  const software =
    tags.some((t) => criteria.software_tags.includes(t)) ||
    criteria.software_industries.includes(c.industry);
  return software;
}

const list = await cachedFetch(LIST_URL);
if (list.status !== 200) throw new Error(`yc-oss list: HTTP ${list.status}`);
const all = JSON.parse(list.body);
const candidates = all.filter(prefilter);
console.log(`yc-oss: ${all.length} companies, ${candidates.length} pass the pre-filter`);

const out = [];
let n = 0;
for (const c of candidates) {
  n += 1;
  const page = await cachedFetch(c.url);
  if (page.blocked) {
    console.log(`  ${c.slug}: skipped, robots.txt disallows ${c.url}`);
    continue;
  }
  const m = page.body?.match(/data-page="([^"]+)"/);
  if (page.status !== 200 || !m) {
    console.log(`  ${c.slug}: HTTP ${page.status}, no embedded data`);
    continue;
  }
  const props = JSON.parse(decode(m[1])).props;
  const co = props.company ?? {};
  const founders = (co.founders ?? [])
    .filter((f) => f.is_active !== false)
    .map((f) => ({
      name: f.full_name,
      title: f.title || "Founder",
      bio: (f.founder_bio ?? "").trim(),
      linkedin_url: f.linkedin_url || null,
      twitter_url: f.twitter_url || null,
    }));
  const jobs = (props.jobPostings ?? []).map((j) => ({
    title: j.title,
    posted: j.createdAt ?? null,
    location: j.location ?? null,
    type: j.type ?? null,
    url: j.url ? new URL(j.url, "https://www.ycombinator.com").href : null,
  }));
  out.push({
    slug: c.slug,
    name: c.name,
    yc_url: c.url,
    website: co.website || c.website || null,
    one_liner: c.one_liner,
    long_description: c.long_description,
    tags: c.tags ?? [],
    industry: c.industry,
    batch: c.batch,
    stage: c.stage,
    status: c.status,
    year_founded: co.year_founded ?? null,
    team_size: co.team_size ?? c.team_size ?? null,
    city: co.city || null,
    location: co.location || c.all_locations || null,
    regions: c.regions ?? [],
    is_hiring: Boolean(c.isHiring),
    jobs,
    jobs_url: props.jobsUrl ? new URL(props.jobsUrl, "https://www.ycombinator.com").href : null,
    company_links: { linkedin: co.linkedin_url || null, twitter: co.twitter_url || null, github: co.github_url || null },
    founders,
    retrieved_at: page.fetched_at,
    sources: [
      { url: LIST_URL, what: "company list (yc-oss open dataset)", retrieved_at: list.fetched_at },
      { url: c.url, what: "YC company page: founders, team, jobs", retrieved_at: page.fetched_at },
    ],
  });
  if (n % 10 === 0) console.log(`  ${n}/${candidates.length} pages read`);
}

await mkdir("data/raw", { recursive: true });
await writeFile("data/raw/yc.json", JSON.stringify(out, null, 1) + "\n");
console.log(`wrote data/raw/yc.json: ${out.length} companies, ${out.reduce((s, c) => s + c.founders.length, 0)} founders`);

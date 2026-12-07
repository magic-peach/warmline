// Step 2: apply data/criteria.json to data/raw/yc.json and write data/startups.json.
// Deterministic: the same raw input always gives the same output.
// Founder backgrounds come only from public bios on the YC page, and every fact keeps
// the sentence it was read from.
//
// Usage: node scripts/data/select.mjs
import { readFile, writeFile } from "node:fs/promises";
import { findCompanies, findInstitutes, findSkills } from "../../src/lib/knowledge.ts";

const criteria = JSON.parse(await readFile("data/criteria.json", "utf8"));
const raw = JSON.parse(await readFile("data/raw/yc.json", "utf8"));
// Companies a community list pointed to, re-checked on a primary source by discover.mjs.
try {
  const found = JSON.parse(await readFile("data/raw/discovered.json", "utf8"));
  for (const d of found) if (!raw.some((r) => r.slug === d.slug)) raw.push(d);
} catch {
  /* discovery not run */
}
let careers = {};
try {
  careers = JSON.parse(await readFile("data/raw/careers.json", "utf8"));
} catch {
  /* careers check not run yet */
}
let emails = {};
try {
  emails = JSON.parse(await readFile("data/emails.json", "utf8")).founders ?? {};
} catch {
  /* email pipeline not run yet */
}

const ENGINEERING = /engineer|developer|\bSDE\b|backend|front[- ]?end|full[- ]?stack|\bML\b|machine learning|data scien|devops|\bSRE\b|platform|infra|\bAI\b/i;
const TECHNICAL = /\bCTO\b|engineer|computer science|\bCS\b|software|developer|machine learning|\bML\b|\bAI research|\bPhD\b|\bbuilt\b|\bcoded\b|programm|hacker|open[- ]source|kernel|distributed systems/i;
const has = (tags, list) => tags.some((t) => list.includes(t));

function sentences(text) {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Facts of one kind from a bio, each with the sentence it came from. */
function factsFrom(bio, finder, url) {
  const out = [];
  for (const s of sentences(bio)) {
    for (const v of finder(s)) {
      if (!out.some((f) => f.value === v)) out.push({ value: v, source_url: url, evidence: s });
    }
  }
  return out;
}

const slugify = (s) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

function domainOf(url) {
  if (!url) return null;
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

const notChecked = {
  address: null,
  display: null,
  pattern: null,
  status: "not_checked",
  confidence: 0,
  steps: [],
  checked_at: null,
};

const startups = [];
const dropped = {};
const drop = (why) => (dropped[why] = (dropped[why] ?? 0) + 1);

for (const c of raw) {
  if (criteria.require_founders && c.founders.length === 0) {
    drop("no public founders");
    continue;
  }
  const site = careers[c.slug];
  const siteRoles = (site?.engineering ?? []).map((t) => ({ title: t, posted: null, url: site.careers_url }));
  const engRoles = [...c.jobs.filter((j) => ENGINEERING.test(j.title)), ...siteRoles];
  const hiringSignal = engRoles.length
    ? "engineering_roles"
    : c.is_hiring || c.jobs.length || site?.careers_url
      ? "hiring"
      : "none";
  // No signal found: kept, but labelled "watchlist" and given no hiring points.
  const ycPage = c.yc_url; // null for non-YC companies: each founder then cites the page that names them
  const founders = c.founders.map((f) => {
    const id = `${c.slug}--${slugify(f.name)}`;
    const text = `${f.title}. ${f.bio}`;
    return {
      id,
      name: f.name,
      role: f.title,
      bio: f.bio,
      technical: TECHNICAL.test(text),
      education: factsFrom(f.bio, findInstitutes, f.source_url ?? ycPage),
      companies: factsFrom(f.bio, (s) => findCompanies(s).filter((x) => x.toLowerCase() !== c.name.toLowerCase()), f.source_url ?? ycPage),
      links: { linkedin: f.linkedin_url, twitter: f.twitter_url },
      email: emails[id] ?? notChecked,
      source_url: f.source_url ?? ycPage,
      retrieved_at: f.retrieved_at ?? c.retrieved_at,
    };
  });

  const tags = c.tags;
  const year = Number((c.batch ?? "").match(/\d{4}/)?.[0] ?? c.year_founded ?? 0);
  const remote = c.regions.some((r) => /remote/i.test(r)) || /remote/i.test(c.location ?? "");
  const rationale = [];
  if (has(tags, ["Artificial Intelligence", "AI", "Generative AI", "Machine Learning", "AI Assistant"])) rationale.push("ai-native");
  if (has(tags, ["Developer Tools", "API", "Open Source"])) rationale.push("dev-tools");
  if (has(tags, ["Infrastructure", "DevOps", "Cloud Computing", "Data Engineering", "Security"])) rationale.push("infra");
  if (has(tags, ["SaaS", "B2B", "Enterprise Software"]) || c.industry === "B2B") rationale.push("saas");
  if (engRoles.length) rationale.push("hiring-engineers");
  else if (hiringSignal === "hiring") rationale.push("hiring");
  else rationale.push("watchlist");
  if (founders.some((f) => f.technical)) rationale.push("technical-founder");
  if ((c.team_size ?? 99) <= 30) rationale.push("small-team");
  if (year >= 2022) rationale.push("recent-batch");
  if (remote) rationale.push("remote-friendly");

  const descText = `${c.one_liner}. ${c.long_description ?? ""}`;
  const tech = [
    ...factsFrom(descText, findSkills, c.yc_url ?? c.website),
    ...c.jobs.flatMap((j) => findSkills(j.title).map((v) => ({ value: v, source_url: j.url ?? c.yc_url, evidence: `Job posting: ${j.title}` }))),
  ].filter((f, i, a) => a.findIndex((g) => g.value === f.value) === i);

  const website = (c.website ?? "").split(/[,\s]+/).find((u) => /^https?:\/\//.test(u)) ?? null;
  startups.push({
    id: c.slug,
    name: c.name,
    website,
    domain: domainOf(website),
    one_liner: c.one_liner,
    description: c.long_description ?? "",
    sector_tags: tags,
    rationale_tags: rationale,
    stage: c.stage,
    batch: c.batch ?? null,
    ...(c.discovered_via ? { discovered_via: c.discovered_via } : {}),
    founded_year: c.year_founded,
    city: c.city,
    location: c.location,
    remote_friendly: remote,
    team_size: c.team_size,
    hiring: {
      signal: hiringSignal,
      roles: [...c.jobs.map((j) => ({ title: j.title, posted: j.posted, url: j.url })), ...siteRoles],
      jobs_url: c.jobs_url ?? site?.careers_url ?? null,
      careers_url: site?.careers_url ?? null,
      checked_at: site?.checked_at ?? c.retrieved_at,
    },
    tech_hints: tech,
    founders,
    sources: site?.careers_url
      ? [...c.sources, { url: site.careers_url, what: `careers page (${site.status})`, retrieved_at: site.checked_at }]
      : c.sources,
  });
}

startups.sort((a, b) => a.name.localeCompare(b.name));
const db = {
  generated_at: new Date().toISOString(),
  criteria:
    `Y Combinator companies located in India, status ${criteria.status.join("/")}, stage ${criteria.stage.join("/")}, ` +
    `batch ${criteria.min_batch_year} or later, team of ${criteria.max_team_size} or fewer, with a software tag (AI, developer tools, SaaS, infrastructure and similar) ` +
    `and none of the hardware, health, food or real-estate tags, and at least one founder listed. Hiring is checked on the YC page and the company's careers page; ` +
    `companies with no hiring signal stay in as a labelled watchlist. Rules in data/criteria.json, applied by scripts/data/select.mjs. ` +
    `Also: companies two StartupsMap community lists pointed to, kept only where a primary source (the YC page, or the company's own site naming a founder and an Indian presence) confirms them; see data/discovery.json.`,
  counts: { startups: startups.length, founders: startups.reduce((s, x) => s + x.founders.length, 0) },
  startups,
};
await writeFile("data/startups.json", JSON.stringify(db, null, 1) + "\n");
console.log(`kept ${db.counts.startups} startups, ${db.counts.founders} founders`);
console.log("dropped:", dropped);
const tagCounts = {};
for (const s of startups) for (const t of s.rationale_tags) tagCounts[t] = (tagCounts[t] ?? 0) + 1;
console.log("rationale tags:", tagCounts);

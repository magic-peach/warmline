// Step 1c: community lists as DISCOVERY sources only.
//
// Two StartupsMap community lists (Bengaluru AI & agentic startups 2026; Bangalore startups
// contacts) name companies we may have missed. Nothing in them is used as a fact. Each new
// candidate is re-checked against a primary public source, through the same polite fetcher
// (robots.txt, 2 s per host, disk cache):
//
//   - a YC company: its yc-oss record and public YC page, then the same pre-filter as
//     fetch-yc.mjs (India, Active, Early, batch 2019+, team <= 150, software, no excluded tag);
//   - any other company: its own website. The site must load, name at least one listed
//     founder, and mention India. The same criteria are applied where the site can show them;
//     where it can't (stage, team size), the list's claim may only remove a company, never
//     add one (e.g. "Series C" or "unicorn" drops it as not early stage).
//
// Inputs (gitignored, they contain third-party personal addresses):
//   data/private/community/ai.csv, ai-needs-check.csv, contacts.csv
// Outputs:
//   data/raw/discovered.json          kept companies, in the shape of data/raw/yc.json
//   data/discovery.json               committed audit: every candidate, outcome and reason;
//                                     listed personal addresses masked, team inboxes shown
//   data/private/listed-emails.json   full listed addresses, for the email pipeline
//
// Usage: node scripts/data/discover.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { cachedFetch } from "../lib/polite.mjs";
import { prefilterReason } from "./prefilter.mjs";
import { decode, domainOf, emailsIn, founderNames, lateStage, normName, parseCsv, slugify } from "./discover-lib.mjs";
import { isRoleAddress, maskAddress, SYNTAX } from "../../src/lib/emailfinder/patterns.ts";

const LISTS = {
  ai: { file: "ai.csv", title: "StartupsMap: Bengaluru AI & Agentic AI Startups 2026" },
  "ai-needs-check": { file: "ai-needs-check.csv", title: "StartupsMap: Bengaluru AI & Agentic AI Startups 2026 (website not confirmed tab)" },
  contacts: { file: "contacts.csv", title: "StartupsMap: Bangalore Startups Contacts" },
};
const VIA = "StartupsMap community list";
const YC_LIST = "https://yc-oss.github.io/api/companies/all.json";
const now = new Date().toISOString();

// List categories that map to the excluded YC tags (hardware, biotech, consumer health…).
const EXCLUDED_CATEGORY = [
  [/semiconductor|ai hardware|hardware \/|robotics|physical ai/i, "Hardware"],
  [/drug discovery|biotech/i, "Biotech"],
  [/food|restaurant/i, "Food Tech"],
  [/proptech|real estate|storage/i, "Real Estate"],
];
const SOFTWARE = [
  [/\bAI\b|artificial intelligence|\bLLMs?\b|\bagent(s|ic)?\b|machine learning|generative/i, "AI"],
  [/developer|\bAPIs?\b|\bSDK\b|codebase|coding|open[- ]source|engineers?\b/i, "Developer Tools"],
  [/enterprise|\bB2B\b|\bSaaS\b|for teams|workflow/i, "B2B"],
  [/security|compliance/i, "Security"],
  [/infrastructure|\bcloud\b|inference|observability|\bSRE\b|devops/i, "Infrastructure"],
  [/fintech|lending|banking|\bBFSI\b|credit teams?|underwrit|insurers?\b|payment (?:infrastructure|gateway|APIs?)/i, "Fintech"],
];

function pageText(html) {
  return decode(
    (html ?? "")
      .replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, " ")
      .replace(/<[^>]+>/g, "\n"),
  )
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}
const meta = (html, name) =>
  decode(
    html.match(new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']+)["']`, "i"))?.[1] ??
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${name}["']`, "i"))?.[1] ??
      "",
  ).trim();

const SITE_PAGES = ["", "/about", "/about-us", "/team", "/company", "/our-team"];

/** Read a company's own site and look for the listed founders and an Indian presence. */
async function checkSite(domain, names) {
  const origin = "https://" + domain;
  const pages = [];
  let home = null;
  for (const p of SITE_PAGES) {
    const r = await cachedFetch(origin + p);
    if (r.blocked) { pages.push({ url: origin + p, result: "robots.txt disallows" }); continue; }
    if (r.status !== 200 || !r.body) { pages.push({ url: origin + p, result: `HTTP ${r.status || r.error}` }); if (p === "") break; continue; }
    // Some sites answer every path with the homepage; count each body once.
    if (pages.some((x) => x.body === r.body)) continue;
    pages.push({ url: r.final_url ?? origin + p, result: "read", body: r.body, fetched_at: r.fetched_at });
    if (p === "") home = pages.at(-1);
  }
  const read = pages.filter((p) => p.result === "read");
  const found = [];
  for (const n of names) {
    const re = new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+")}\\b`, "i");
    for (const p of read) {
      const text = pageText(p.body);
      const line = text.split("\n").find((l) => re.test(l));
      // The name may also sit only in the page's embedded data (JS-rendered sites).
      if (line || re.test(decode(p.body))) {
        const lines = text.split("\n");
        const i = lines.indexOf(line);
        const others = names.filter((m) => m !== n).map((m) => m.toLowerCase());
        const next = (lines.slice(i + 1, i + 3) ?? []).filter((l) => !others.some((o) => l.toLowerCase().includes(o)));
        const title = next.find((l) => l.length < 60 && /founder|\bC[ETOR]O\b|chief|director|partner/i.test(l)) ?? null;
        const about = next.find((l) => l !== title && l.length > 40) ?? null;
        const ctx = line ? [line.slice(0, 160), title, about?.slice(0, 220)].filter(Boolean).join(" · ") : `${n} (named in the page's embedded data)`;
        found.push({ name: n, url: p.url, evidence: ctx, title, fetched_at: p.fetched_at });
        break;
      }
    }
  }
  // Event and customer lines ("Meet us at … Mumbai", "India's leading insurer") aren't a presence.
  const allText = read.map((p) => pageText(p.body)).join("\n").split("\n").filter((l) => !/meet us|summit|conference|webinar|event|customers?|clients?|leading/i.test(l)).join("\n");
  // A presence, not a mention: an Indian city, an Indian company form, or "based/HQ/office … India".
  const india =
    allText.match(/[^\n]*\b(Bengaluru|Bangalore|Karnataka|Mumbai|New Delhi|Gurugram|Gurgaon|Noida|Hyderabad|Pune|Chennai)\b[^\n]*/i)?.[0] ??
    allText.match(/[^\n]*\b(Pvt\.?\s+Ltd|Private\s+Limited)\b[^\n]*/i)?.[0] ??
    allText.match(/[^\n]*\b(based|headquartered|HQ|offices?)\b[^\n]{0,40}\bIndia\b[^\n]*|[^\n]*\bIndia\b.{0,12}\b(HQ|office)\b[^\n]*/i)?.[0] ??
    null;
  const founded = Number(allText.match(/\b(?:founded|established|started)\s+(?:in\s+)?(20\d\d)\b/i)?.[1] ?? 0) || null;
  const description = home ? meta(home.body, "description") || meta(home.body, "og:description") : "";
  const title = home ? decode(home.body.match(/<title[^>]*>([^<]*)/i)?.[1] ?? "").trim() : "";
  return { pages: pages.map(({ url, result }) => ({ url, result })), home, found, india, founded, description, title, read: read.length, text: allText };
}

// ---- Load lists -------------------------------------------------------------------
const dir = "data/private/community/";
const rows = [];
{
  const ai = parseCsv(await readFile(dir + LISTS.ai.file, "utf8")).filter((r) => /^\d+$/.test(r[0]));
  for (const r of ai) rows.push({ list: "ai", name: r[1], category: r[2], founded: r[3], founders: r[4], about: r[5], site: r[6], emails: emailsIn(r[7]), where: r[9], funding: r[10] });
  const nc = parseCsv(await readFile(dir + LISTS["ai-needs-check"].file, "utf8")).filter((r) => /^\d+$/.test(r[0]));
  for (const r of nc) rows.push({ list: "ai-needs-check", name: r[1], category: r[2], founded: r[3], founders: r[4], site: r[6].match(/[a-z0-9-]+\.[a-z.]{2,}/i)?.[0] ?? "", emails: [], funding: r[7] });
  const ct = parseCsv(await readFile(dir + LISTS.contacts.file, "utf8"));
  const h = ct.findIndex((r) => r[0] === "Company");
  for (const r of ct.slice(h + 1).filter((r) => r[0] && r[1]))
    rows.push({ list: "contacts", name: r[0], category: `${r[3]} / ${r[4]}`, founded: r[5], founders: r[1], emails: emailsIn(r[2]), batch: r[6], funding: r[7], status: r[8], site: r[9], source: r[10] });
}
for (const r of rows) {
  r.domain = domainOf(r.site);
  r.founderList = founderNames(r.founders);
}
console.log(`lists: ${rows.length} rows (${Object.keys(LISTS).map((k) => `${k} ${rows.filter((r) => r.list === k).length}`).join(", ")})`);

// ---- Dedupe within the lists ------------------------------------------------------
const cands = [];
for (const r of rows) {
  const same = cands.find((c) => (r.domain && c.domain === r.domain) || normName(c.name) === normName(r.name));
  if (same) {
    same.lists.push(r.list);
    same.emails = [...new Set([...same.emails, ...r.emails])];
    for (const n of r.founderList) if (!same.founderList.some((m) => m.toLowerCase() === n.toLowerCase())) same.founderList.push(n);
    same.domain ??= r.domain;
    same.source ??= r.source;
    continue;
  }
  cands.push({ ...r, lists: [r.list] });
}

// ---- Dedupe against the database ----------------------------------------------------
// Compare with the YC-built pool only, so a rerun doesn't treat its own earlier finds as duplicates.
const db = JSON.parse(await readFile("data/startups.json", "utf8"));
db.startups = db.startups.filter((s) => !s.discovered_via);
const byDomain = new Map(db.startups.filter((s) => s.domain).map((s) => [s.domain, s]));
const byName = new Map(db.startups.map((s) => [normName(s.name), s]));
const byFounder = new Map(db.startups.flatMap((s) => s.founders.map((f) => [f.name.toLowerCase(), s])));
const ycList = JSON.parse((await cachedFetch(YC_LIST)).body);
const ycByDomain = new Map();
const ycByName = new Map();
for (const c of ycList) {
  const d = domainOf(c.website);
  if (d) ycByDomain.set(d, c);
  ycByName.set(normName(c.name), c);
}
const ycBySlug = new Map(ycList.map((c) => [c.slug, c]));

const audit = [];
const kept = [];
const listedEmails = [];

async function ycPage(url) {
  const page = await cachedFetch(url);
  const m = page.status === 200 ? page.body?.match(/data-page="([^"]+)"/) : null;
  if (!m) return null;
  const props = JSON.parse(decode(m[1])).props;
  return { page, props, co: props.company ?? {} };
}

function auditEmails(c, startupDomain) {
  return c.emails.map((a) => {
    const role = isRoleAddress(a);
    const domain = a.split("@")[1];
    const lp = a.split("@")[0];
    const founder = c.founderList.some((n) => lp.includes(n.split(" ")[0].toLowerCase()));
    // Only standard team inboxes are shown in full; anything that may be a person's is masked.
    return {
      display: role ? a : maskAddress(a),
      kind: role ? "team inbox" : founder ? "a founder's (masked)" : "other address (masked)",
      domain_matches_company: Boolean(startupDomain) && (domain === startupDomain || domain.endsWith("." + startupDomain)),
      syntax_ok: SYNTAX.test(a),
      origin: VIA,
    };
  });
}

async function verify(c) {
  const out = { name: c.name, domain: c.domain, lists: c.lists, founders_listed: c.founderList.length, outcome: "dropped", reason: "", primary_url: null };
  // Already in the database?
  const existing =
    (c.domain && byDomain.get(c.domain)) ||
    byName.get(normName(c.name)) ||
    c.founderList.map((n) => byFounder.get(n.toLowerCase())).find(Boolean);
  if (existing) {
    out.outcome = "already in the database";
    out.reason = `matches ${existing.name}`;
    out.existing_id = existing.id;
    out.emails = auditEmails(c, existing.domain);
    for (const a of c.emails) listedEmails.push({ startup_id: existing.id, domain: existing.domain, address: a, list: c.lists[0], founders: c.founderList });
    return out;
  }
  // A YC company?
  const slugFromSource = c.source?.match(/ycombinator\.com\/companies\/([a-z0-9-]+)/)?.[1];
  const yc = (c.domain && ycByDomain.get(c.domain)) || ycByName.get(normName(c.name)) || (slugFromSource && ycBySlug.get(slugFromSource));
  const ycUrl = yc?.url ?? (slugFromSource ? `https://www.ycombinator.com/companies/${slugFromSource}` : null);
  if (yc) {
    const why = prefilterReason(yc);
    if (why) {
      out.reason = `YC company that fails the selection rule: ${why}`;
      out.primary_url = yc.url;
      return out;
    }
  }
  if (ycUrl) {
    const p = await ycPage(ycUrl);
    if (p) {
      const co = p.co;
      out.primary_url = ycUrl;
      if (c.domain && domainOf(co.website) && domainOf(co.website) !== c.domain && !yc) {
        out.reason = `the YC page at ${ycUrl} is a different company (${domainOf(co.website)})`;
        return out;
      }
      if (!yc) {
        // Too new for the yc-oss snapshot: apply what the YC page itself shows.
        const year = Number((co.batch_name ?? "").match(/\d{4}/)?.[0] ?? 0);
        const why =
          co.ycdc_status && co.ycdc_status !== "Active" ? `status ${co.ycdc_status}` :
          co.country && co.country !== "IN" ? `YC lists the location as ${co.location}` :
          year && year < 2019 ? `batch ${co.batch_name}` :
          (co.team_size ?? 0) > 150 ? `team of ${co.team_size}` : null;
        if (why) { out.reason = `YC company that fails the selection rule: ${why}`; return out; }
      }
      const founders = (co.founders ?? []).filter((f) => f.is_active !== false);
      if (!founders.length) { out.reason = "YC page lists no founders"; return out; }
      out.outcome = "kept";
      out.reason = yc ? "YC company that passes the selection rule but was missing from the first build" : `YC company (${co.batch_name}) too new for the yc-oss snapshot; checked on its YC page`;
      out.founders_confirmed = founders.length;
      kept.push({
        slug: yc?.slug ?? slugFromSource,
        name: co.name ?? c.name,
        yc_url: ycUrl,
        website: co.website || yc?.website || null,
        one_liner: co.one_liner ?? yc?.one_liner ?? "",
        long_description: co.long_description ?? yc?.long_description ?? "",
        tags: yc?.tags ?? (co.tags ?? []).map((t) => (typeof t === "string" ? t : t.name)).filter(Boolean),
        industry: yc?.industry ?? null,
        batch: co.batch_name ?? yc?.batch ?? null,
        stage: yc?.stage ?? "Early",
        status: co.ycdc_status ?? yc?.status ?? "Active",
        year_founded: co.year_founded ?? null,
        team_size: co.team_size ?? yc?.team_size ?? null,
        city: co.city || null,
        location: co.location || yc?.all_locations || null,
        regions: yc?.regions ?? ["India"],
        is_hiring: Boolean(yc?.isHiring),
        jobs: (p.props.jobPostings ?? []).map((j) => ({ title: j.title, posted: j.createdAt ?? null, location: j.location ?? null, type: j.type ?? null, url: j.url ? new URL(j.url, "https://www.ycombinator.com").href : null })),
        jobs_url: p.props.jobsUrl ? new URL(p.props.jobsUrl, "https://www.ycombinator.com").href : null,
        company_links: { linkedin: co.linkedin_url || null, twitter: co.twitter_url || null, github: co.github_url || null },
        founders: founders.map((f) => ({ name: f.full_name, title: f.title || "Founder", bio: (f.founder_bio ?? "").trim(), linkedin_url: f.linkedin_url || null, twitter_url: f.twitter_url || null })),
        retrieved_at: p.page.fetched_at,
        discovered_via: VIA,
        sources: [
          ...(yc ? [{ url: YC_LIST, what: "company list (yc-oss open dataset)", retrieved_at: now }] : []),
          { url: ycUrl, what: "YC company page: founders, team, jobs", retrieved_at: p.page.fetched_at },
        ],
      });
      out.emails = auditEmails(c, domainOf(co.website));
      for (const a of c.emails) listedEmails.push({ startup_id: yc?.slug ?? slugFromSource, domain: domainOf(co.website), address: a, list: c.lists[0], founders: founders.map((f) => f.full_name) });
      return out;
    }
  }
  // Not YC: the company's own site is the primary source.
  if (!c.domain) { out.reason = "no website in the list, and none found on a primary source"; return out; }
  out.primary_url = "https://" + c.domain;
  const late = lateStage(c.funding);
  // Consumer health apps carry YC's excluded "Consumer Health Services" tag; B2B health software doesn't.
  const consumerHealth = /health/i.test(c.category ?? "") && /companion|symptom|your health/i.test(c.about ?? "");
  const excluded = EXCLUDED_CATEGORY.find(([re]) => re.test(c.category ?? ""))?.[1] ?? (consumerHealth ? "Consumer Health Services" : null);
  if (late) { out.reason = `not early stage (the list says "${late}")`; return out; }
  if (excluded) { out.reason = `excluded sector (${excluded}: the list's category is "${c.category}")`; return out; }
  if (!c.founderList.length) { out.reason = "the list names no founder to confirm"; return out; }
  const site = await checkSite(c.domain, c.founderList);
  out.pages = site.pages;
  if (!site.read) { out.reason = `the company's site couldn't be read (${site.pages[0]?.result ?? "no response"})`; return out; }
  if (!site.found.length) { out.reason = `no listed founder named on ${site.read} page${site.read === 1 ? "" : "s"} of the company's own site`; return out; }
  if (!site.india) { out.reason = "the company's own site doesn't mention India or Bengaluru"; return out; }
  if (site.founded && site.founded < 2019) { out.reason = `founded ${site.founded}, per the company's site`; return out; }
  // What the company says it is: page title, meta description and the top of the homepage.
  const blob = site.description ? `${site.title}. ${site.description}` : `${site.title}. ${pageText(site.home.body).slice(0, 300)}`;
  const tags = SOFTWARE.filter(([re]) => re.test(blob)).map(([, t]) => t);
  if (!tags.length) { out.reason = "no software signal on the company's own site"; return out; }
  out.outcome = "kept";
  out.reason = `${site.found.length} listed founder${site.found.length > 1 ? "s" : ""} named on the company's own site, which mentions India`;
  out.founders_confirmed = site.found.length;
  const name = c.name.replace(/\s*\(.*?\)\s*/g, " ").trim();
  const slug = slugify(name);
  const where = site.india;
  const city = /Bengaluru|Bangalore/i.test(where) ? "Bengaluru" : null;
  kept.push({
    slug,
    name,
    yc_url: null,
    website: "https://" + c.domain,
    one_liner: site.description || site.title || name,
    long_description: site.description,
    tags,
    industry: null,
    batch: null,
    stage: "Early",
    status: "Active",
    year_founded: site.founded,
    team_size: null,
    city,
    location: city ? "Bengaluru, India" : "India",
    regions: ["India"],
    is_hiring: false,
    jobs: [],
    jobs_url: null,
    company_links: { linkedin: null, twitter: null, github: null },
    founders: site.found.map((f) => ({ name: f.name, title: f.title ?? "Founder", bio: f.evidence.includes("embedded data") ? "" : f.evidence, linkedin_url: null, twitter_url: null, source_url: f.url, retrieved_at: f.fetched_at })),
    retrieved_at: site.home.fetched_at,
    discovered_via: VIA,
    sources: [
      { url: site.home.url, what: `company homepage: description${city ? ", Bengaluru presence" : ", India presence"}`, retrieved_at: site.home.fetched_at },
      ...[...new Set(site.found.map((f) => f.url))].map((u) => ({ url: u, what: "company site: names the founders", retrieved_at: site.found.find((f) => f.url === u).fetched_at })),
    ],
    evidence: { india: where },
  });
  out.emails = auditEmails(c, c.domain);
  for (const a of c.emails) listedEmails.push({ startup_id: slug, domain: c.domain, address: a, list: c.lists[0], founders: site.found.map((f) => f.name) });
  return out;
}

// A few companies at a time; the fetcher still spaces requests to each host 2 s apart.
const queue = [...cands];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const c = queue.shift();
      try {
        audit.push(await verify(c));
      } catch (e) {
        audit.push({ name: c.name, domain: c.domain, lists: c.lists, outcome: "dropped", reason: `check failed: ${String(e).slice(0, 80)}` });
      }
    }
  }),
);
// Listed addresses of dropped candidates are kept privately too, for the pattern test.
for (const c of cands) {
  const a = audit.find((x) => x.name === c.name);
  if (a?.outcome === "dropped") for (const e of c.emails) listedEmails.push({ startup_id: null, domain: c.domain, address: e, list: c.lists[0], founders: c.founderList, dropped: true });
}

audit.sort((a, b) => a.name.localeCompare(b.name));
kept.sort((a, b) => a.name.localeCompare(b.name));
const tally = {};
for (const a of audit) {
  const k = a.outcome === "dropped" ? `dropped: ${a.reason.replace(/\(.*$|:.*$|\d+ pages?.*$/, "").replace(/on \d+ page.*/, "").trim()}` : a.outcome;
  tally[k] = (tally[k] ?? 0) + 1;
}
await mkdir("data/raw", { recursive: true });
await writeFile("data/raw/discovered.json", JSON.stringify(kept, null, 1) + "\n");
await writeFile(
  "data/discovery.json",
  JSON.stringify(
    {
      generated_at: now,
      note:
        "Community lists used for discovery only. Every kept company was re-checked against a primary public source (its YC page, or its own website naming a founder); nothing from the lists is used as a fact. Listed personal addresses are masked; team inboxes are shown.",
      lists: Object.values(LISTS).map((l) => l.title),
      rows: rows.length,
      candidates: cands.length,
      tally,
      candidates_detail: audit,
    },
    null,
    1,
  ) + "\n",
);
await mkdir("data/private", { recursive: true });
await writeFile("data/private/listed-emails.json", JSON.stringify(listedEmails, null, 1) + "\n");
console.log(`${rows.length} rows -> ${cands.length} distinct candidates`);
console.log(tally);
console.log(`kept ${kept.length} companies, ${kept.reduce((n, k) => n + k.founders.length, 0)} founders`);

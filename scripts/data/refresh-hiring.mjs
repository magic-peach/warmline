// Daily hiring refresh. Politely re-reads each startup's public YC page (job postings) and
// its own careers page, records when each role was first and last seen, and rewrites the
// hiring fields of data/startups.json. robots.txt is respected and requests to a host are
// spaced 2 s apart (scripts/lib/polite.mjs). No keys, no logins.
//
// Output: data/startups.json (hiring fields), data/hiring-history.json.
// Usage: node scripts/data/refresh-hiring.mjs [--max-age-hours 20]
import { readFile, writeFile } from "node:fs/promises";
import { cachedFetch } from "../lib/polite.mjs";
import { ENG, approxPosted, decodeEntities, mergeRoles, signalFor } from "./hiring-lib.mjs";

const maxAgeHours = Number(process.argv[process.argv.indexOf("--max-age-hours") + 1]) || 20;
const maxAgeDays = maxAgeHours / 24;
const now = new Date().toISOString();
const db = JSON.parse(await readFile("data/startups.json", "utf8"));
let history = {};
try {
  history = JSON.parse(await readFile("data/hiring-history.json", "utf8"));
} catch {
  /* first run */
}
history.startups ??= {};
history.baseline ??= now.slice(0, 10);

const decode = decodeEntities;
const tally = { checked: 0, yc_ok: 0, yc_failed: 0, careers_ok: 0, careers_failed: 0, changed: 0, new_roles: 0 };

for (const s of db.startups) {
  tally.checked++;
  // Companies found via a community list may have no YC page; then only the careers page is read.
  const ycUrl = s.sources.find((x) => /ycombinator\.com\/companies\//.test(x.url))?.url ?? [s.founders[0]?.source_url].find((u) => /ycombinator\.com\/companies\//.test(u ?? ""));
  let seen = [];
  let ok = false;
  let ycHiring = false;
  if (ycUrl) {
    const page = await cachedFetch(ycUrl, { maxAgeDays });
    const m = page.status === 200 ? page.body?.match(/data-page="([^"]+)"/) : null;
    if (m) {
      const props = JSON.parse(decode(m[1])).props;
      ycHiring = Boolean(props.company?.isHiring);
      for (const j of props.jobPostings ?? [])
        seen.push({ title: j.title, posted: j.createdAt ?? null, posted_approx: approxPosted(j.createdAt, page.fetched_at ?? now), url: j.url ? new URL(j.url, "https://www.ycombinator.com").href : null });
      ok = true;
      tally.yc_ok++;
    } else tally.yc_failed++;
  }
  if (s.hiring.careers_url) {
    const page = await cachedFetch(s.hiring.careers_url, { maxAgeDays });
    if (page.status === 200 && !page.blocked) {
      const text = page.body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, "\n");
      const lines = [...new Set(text.split(/\n+/).map((l) => decodeEntities(l.trim())).filter((l) => l.length > 4 && l.length < 90 && ENG.test(l)))].slice(0, 6);
      for (const l of lines) if (!seen.some((x) => x.title === l)) seen.push({ title: l, posted: null, posted_approx: null, url: s.hiring.careers_url });
      ok = true;
      tally.careers_ok++;
    } else tally.careers_failed++;
  }
  const prev = history.startups[s.id] ?? {};
  const before = new Set(Object.keys(prev));
  const r = mergeRoles({ history: prev, startup: s, seen: ok ? seen : null, now });
  history.startups[s.id] = r.history;
  tally.new_roles += Object.keys(r.history).filter((k) => !before.has(k)).length;
  if (ok) {
    s.hiring.roles = r.roles;
    s.hiring.signal = signalFor(r.roles, s.hiring.careers_url, ycHiring);
    s.hiring.checked_at = now;
    s.rationale_tags = s.rationale_tags.filter((t) => t !== "hiring-engineers" && t !== "hiring" && t !== "watchlist");
    s.rationale_tags.push(s.hiring.signal === "engineering_roles" ? "hiring-engineers" : s.hiring.signal === "hiring" ? "hiring" : "watchlist");
  }
  if (r.changed) tally.changed++;
}

history.last_run = now;
db.hiring_checked_at = now;
db.hiring_baseline = history.baseline;
await writeFile("data/startups.json", JSON.stringify(db, null, 1) + "\n");
await writeFile("data/hiring-history.json", JSON.stringify(history, null, 1) + "\n");
console.log(tally);

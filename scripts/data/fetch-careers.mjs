// Step 1b: a second hiring signal from each company's own website.
// Reads the homepage (robots.txt permitting), follows one careers/jobs link if there is
// one (or recognises a hosted job board such as Lever, Greenhouse or Ashby), and records
// whether that page names engineering roles. One request at a time, cached.
//
// Output: data/raw/careers.json. Usage: node scripts/data/fetch-careers.mjs
import { readFile, writeFile } from "node:fs/promises";
import { cachedFetch } from "../lib/polite.mjs";

const raw = JSON.parse(await readFile("data/raw/yc.json", "utf8"));
try {
  raw.push(...JSON.parse(await readFile("data/raw/discovered.json", "utf8")));
} catch {
  /* discovery not run */
}
const ATS = /(jobs\.lever\.co|boards\.greenhouse\.io|job-boards\.greenhouse\.io|jobs\.ashbyhq\.com|apply\.workable\.com|[a-z0-9-]+\.keka\.com\/careers|zohorecruit|wellfound\.com\/company|instahyre\.com|cutshort\.io|careers\.[a-z0-9-]+\.[a-z.]+|notion\.site\/[^"']*(career|job|hiring))/i;
const LINK = /href=["']([^"'#]+)["'][^>]*>([\s\S]{0,120}?)<\/a>/gi;
const ENG = /\b(software|backend|back-end|frontend|front-end|full[- ]?stack|founding|platform|ml|machine learning|ai|data|devops|sre|mobile|android|ios)\s+(engineer|developer)|\bSDE\b|engineering intern/i;

function careersLink(html, base) {
  for (const m of html.matchAll(LINK)) {
    const href = m[1];
    const text = m[2].replace(/<[^>]+>/g, " ");
    if (ATS.test(href) || /career|jobs|join[- ]?us|we.?re hiring|open roles|work with us/i.test(href + " " + text)) {
      try {
        return new URL(href, base).href;
      } catch {
        /* bad href */
      }
    }
  }
  return null;
}

const out = {};
let i = 0;
for (const c of raw) {
  i += 1;
  const website = (c.website ?? "").split(/[,\s]+/).find((u) => /^https?:\/\//.test(u));
  if (!website) continue;
  const home = await cachedFetch(website);
  const rec = { checked_at: new Date().toISOString(), homepage: website, careers_url: null, engineering: [], status: "no careers link found" };
  if (home.blocked) rec.status = "homepage disallowed by robots.txt";
  else if (home.status !== 200) rec.status = `homepage HTTP ${home.status || home.error}`;
  else {
    const link = careersLink(home.body, home.final_url ?? website);
    if (link) {
      rec.careers_url = link;
      rec.checked_at = home.fetched_at;
      const page = await cachedFetch(link);
      if (page.blocked) rec.status = "careers page disallowed by robots.txt";
      else if (page.status === 200) {
        const text = page.body.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, "\n");
        const lines = text.split(/\n+/).map((l) => l.trim()).filter((l) => l.length > 4 && l.length < 90);
        rec.engineering = [...new Set(lines.filter((l) => ENG.test(l)))].slice(0, 6);
        rec.status = rec.engineering.length ? "engineering roles listed" : "careers page, no engineering role found in its HTML";
        rec.checked_at = page.fetched_at;
      } else rec.status = `careers page HTTP ${page.status || page.error}`;
    }
  }
  out[c.slug] = rec;
  if (i % 10 === 0) console.log(`  ${i}/${raw.length}`);
}
await writeFile("data/raw/careers.json", JSON.stringify(out, null, 1) + "\n");
const tally = {};
for (const r of Object.values(out)) tally[r.status.replace(/HTTP \S+/, "HTTP error")] = (tally[r.status.replace(/HTTP \S+/, "HTTP error")] ?? 0) + 1;
console.log(tally);

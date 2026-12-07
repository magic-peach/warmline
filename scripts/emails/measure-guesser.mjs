// How good is the pattern guesser? A small, honest test against a community list.
//
// For each founder whose address a StartupsMap list gives AT the company's own domain (and
// whose name the address matches), compute what the pipeline would guess WITHOUT that address:
// public pages first (the listed address itself excluded), then a pattern learned from a
// teammate's published address, else the most common pattern. Compare with the listed address.
//
// Caveats, also written into the methodology: the sample is small; the list's accuracy is
// unknown; lists favour short, published addresses, which flatters a "first@" prior.
//
// Output: data/pattern-check.json (committed; addresses masked). Usage: node scripts/emails/measure-guesser.mjs
import { readFile, writeFile } from "node:fs/promises";
import { cachedFetch } from "../lib/polite.mjs";
import { candidates, inferPattern, isRoleAddress, maskAddress, nameParts } from "../../src/lib/emailfinder/patterns.ts";

const listed = JSON.parse(await readFile("data/private/listed-emails.json", "utf8"));
const db = JSON.parse(await readFile("data/startups.json", "utf8"));
const PAGES = ["", "/about", "/about-us", "/team", "/contact", "/contact-us", "/privacy", "/privacy-policy", "/terms"];

async function published(domain) {
  const out = new Set();
  for (const p of PAGES) {
    const r = await cachedFetch(`https://${domain}${p}`);
    if (r.status !== 200 || !r.body) {
      if (p === "") break;
      continue;
    }
    const text = r.body.replace(/&#64;|\[at\]|\(at\)/gi, "@");
    for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
      const a = m[0].toLowerCase();
      if (a.endsWith("@" + domain) && !/\.(png|jpe?g|svg|webp|gif)$/.test(a)) out.add(a);
    }
  }
  return out;
}

const rows = [];
const seen = new Set();
for (const x of listed) {
  if (seen.has(x.address)) continue;
  seen.add(x.address);
  const [lp, dom] = x.address.split("@");
  if (isRoleAddress(x.address) || dom !== x.domain) continue;
  const s = db.startups.find((y) => y.id === x.startup_id);
  const names = s ? s.founders.map((f) => f.name) : x.founders;
  const name = names.find((n) => inferPattern(x.address, n) || lp === nameParts(n).first);
  if (!name) continue; // a team or staff address, not a founder's
  const pub = await published(dom);
  const onSite = pub.has(x.address);
  pub.delete(x.address);
  let learned = null;
  for (const a of pub) {
    if (isRoleAddress(a)) continue;
    for (const t of names.filter((n) => n !== name)) learned ??= inferPattern(a, t);
  }
  const cands = candidates(name, dom);
  const guess = (learned ? cands.find((c) => c.pattern === learned) : null) ?? cands[0];
  rows.push({
    startup: s?.name ?? dom,
    in_database: Boolean(s),
    listed: maskAddress(x.address),
    listed_pattern: inferPattern(x.address, name),
    guess: guess ? maskAddress(guess.address) : null,
    guess_pattern: guess?.pattern ?? null,
    guess_basis: learned ? "learned from a teammate's published address" : "most common pattern (no evidence)",
    match: guess?.address === x.address,
    listed_address_on_company_pages: onSite,
  });
}
const n = rows.length;
const matches = rows.filter((r) => r.match).length;
const report = {
  generated_at: new Date().toISOString(),
  what: "Our top pattern guess vs a founder address a StartupsMap community list gives at the company's own domain. The listed address is withheld from the guesser.",
  n,
  matches,
  match_rate: n ? Math.round((matches / n) * 100) / 100 : null,
  listed_patterns: rows.reduce((a, r) => ((a[r.listed_pattern ?? "other"] = (a[r.listed_pattern ?? "other"] ?? 0) + 1), a), {}),
  also_published_on_company_pages: rows.filter((r) => r.listed_address_on_company_pages).length,
  caveats: [
    "Small sample.",
    "The list's own accuracy is unknown; its addresses are not verified either.",
    "Lists tend to carry short, published addresses, which favours a first-name guess; the real rate on unlisted founders may be lower.",
  ],
  rows,
};
await writeFile("data/pattern-check.json", JSON.stringify(report, null, 1) + "\n");
console.log({ n, matches, match_rate: report.match_rate, listed_patterns: report.listed_patterns, on_pages: report.also_published_on_company_pages });
for (const r of rows) console.log(r.startup, r.listed_pattern, r.guess_pattern, r.match, r.guess_basis, r.listed_address_on_company_pages);

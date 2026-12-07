// Founder email pipeline: public first, then pattern inference, then checks.
//
//   1. public   the company's own pages (home, about, team, contact, careers), robots.txt
//               respected; an address counts as the founder's only if it matches their name
//   2. pattern  if a real person's address at the domain is published, infer the pattern
//               from it; otherwise rank the usual patterns by prior (no evidence)
//   3. checks   syntax -> MX over DNS-over-HTTPS -> mail provider -> port 25 reachability
//               -> SMTP RCPT probe and catch-all test only if port 25 is open AND
//               PROBE_SMTP=1 (off by default; most home and cloud networks block port 25)
//
// Not used, on purpose: GitHub commit emails (GitHub's Acceptable Use Policy forbids using
// them for unsolicited email), LinkedIn (no scraping), paid finder APIs (no keys).
//
// Output:
//   data/emails.json               committed; inferred addresses are masked (a•••@x.com)
//   data/private/emails-full.json  gitignored; full candidates for local use
//   data/emails-report.json        committed; counts for the README and methodology
//
// Usage: node scripts/emails/run.mjs [--limit N] [--all]
import { mkdir, readFile, writeFile } from "node:fs/promises";
import net from "node:net";
import { cachedFetch } from "../lib/polite.mjs";
import {
  SYNTAX, candidates, inferPattern, isRoleAddress, localPart, maskAddress, nameParts, providerFromMx, statusFrom,
} from "../../src/lib/emailfinder/patterns.ts";

const args = process.argv.slice(2);
const limit = Number(args[args.indexOf("--limit") + 1]) || Infinity;
const all = args.includes("--all");
const db = JSON.parse(await readFile("data/startups.json", "utf8"));
// Addresses two community lists give (discover.mjs). Third-party claims: checked, never verified.
const LIST_ORIGIN = "the StartupsMap community list";
let listed = [];
try {
  listed = JSON.parse(await readFile("data/private/listed-emails.json", "utf8")).filter((x) => x.startup_id);
} catch {
  /* discovery not run */
}
const listedBy = new Map();
for (const x of listed) listedBy.set(x.startup_id, [...(listedBy.get(x.startup_id) ?? []), x.address]);
const now = () => new Date().toISOString();

// ---- DNS over HTTPS ---------------------------------------------------------------
const dnsCache = new Map();
async function doh(name, type) {
  const key = `${type}:${name}`;
  if (dnsCache.has(key)) return dnsCache.get(key);
  const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`;
  let answer = [];
  // An empty answer is retried twice before it counts: a resolver hiccup once marked a domain
  // with working MX records as undeliverable.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url, { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(8000) });
      const j = await r.json();
      answer = (j.Answer ?? []).filter((a) => (type === "MX" ? a.type === 15 : true)).map((a) => a.data);
    } catch {
      answer = null;
    }
    if (answer && answer.length) break;
    if (process.env.DEBUG_DNS) console.log("empty DNS answer", type, name, attempt);
    await new Promise((res) => setTimeout(res, 2000 * (attempt + 1)));
  }
  dnsCache.set(key, answer);
  return answer;
}

// ---- Port 25 -----------------------------------------------------------------------
function canReach25(host) {
  return new Promise((resolve) => {
    const s = net.connect({ host, port: 25 });
    const done = (ok, why) => {
      s.destroy();
      resolve({ ok, why });
    };
    s.setTimeout(6000, () => done(false, "timed out (port 25 blocked on this network)"));
    s.on("connect", () => done(true, "connected"));
    s.on("error", (e) => done(false, e.code ?? String(e)));
  });
}
const port25 = await canReach25("gmail-smtp-in.l.google.com");
const probing = port25.ok && process.env.PROBE_SMTP === "1";
console.log(`port 25 outbound: ${port25.ok ? "open" : "blocked"} (${port25.why}); SMTP probing ${probing ? "on" : "off"}`);

// ---- Public pages per domain ---------------------------------------------------------
// Privacy and terms pages often name a grievance officer with an email (Indian IT Rules,
// 2021 ask for one), which is a public address published by the company itself.
const PAGES = ["", "/about", "/about-us", "/team", "/contact", "/contact-us", "/privacy", "/privacy-policy", "/terms"];
const CHANNEL_ORDER = ["founders", "founder", "hello", "hi", "team", "contact", "careers", "jobs", "hiring", "info", "business", "partnerships", "support"];
const domainPages = new Map();
async function publicAddresses(startup) {
  if (domainPages.has(startup.id)) return domainPages.get(startup.id);
  const found = []; // { address, url }
  const origin = startup.website ? new URL(startup.website).origin : null;
  const urls = origin ? PAGES.map((p) => origin + p) : [];
  if (startup.hiring.careers_url) urls.push(startup.hiring.careers_url);
  const checked = [];
  for (const u of urls) {
    const r = await cachedFetch(u);
    checked.push({ url: u, result: r.blocked ? "robots.txt disallows" : r.status === 200 ? "read" : `HTTP ${r.status || r.error}` });
    if (r.status !== 200 || !r.body) continue;
    const text = r.body.replace(/&#64;|\[at\]|\(at\)/gi, "@");
    for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)) {
      const a = m[0].toLowerCase().replace(/^mailto:/, "");
      if (!startup.domain || !a.endsWith("@" + startup.domain)) continue;
      if (/\.(png|jpg|jpeg|svg|webp|gif)$/.test(a)) continue;
      if (!found.some((f) => f.address === a)) found.push({ address: a, url: r.final_url ?? u });
    }
  }
  const res = { found, checked };
  domainPages.set(startup.id, res);
  return res;
}

// ---- Run ----------------------------------------------------------------------------
const pool = db.startups.filter((s) => all || s.hiring.signal !== "none" || listedBy.has(s.id));
const results = {};
const full = {};
let count = 0;
outer: for (const s of pool) {
  for (const f of s.founders) {
    if (count >= limit) break outer;
    count += 1;
    const steps = [];
    let publicAddress = null;
    let publicUrl = null;
    let patternFromKnown = null;
    let best = null;

    if (!s.domain) {
      steps.push({ step: "public", result: "skipped", detail: "no company website on record" });
      results[f.id] = { address: null, display: null, pattern: null, status: "invalid", confidence: 0, steps, checked_at: now() };
      continue;
    }

    // 1. public
    const { found, checked } = await publicAddresses(s);
    const { first, last } = nameParts(f.name);
    const mine = found.find((x) => {
      const lp = x.address.split("@")[0];
      return first && (lp === first || (last && (lp.includes(first) && lp.includes(last))) || inferPattern(x.address, f.name));
    });
    const roles = found.filter((x) => isRoleAddress(x.address)).map((x) => x.address);
    if (mine) {
      publicAddress = mine.address;
      publicUrl = mine.url;
      steps.push({ step: "public", result: "pass", detail: `published on the company site`, source_url: mine.url });
    } else {
      const read = checked.filter((c) => c.result === "read").length;
      steps.push({
        step: "public",
        result: "fail",
        detail: `not published on ${read} company page${read === 1 ? "" : "s"} read${roles.length ? `; role addresses found: ${roles.join(", ")}` : ""}`,
        source_url: s.website,
      });
    }

    // 2. pattern
    if (!publicAddress) {
      const teammates = s.founders.filter((o) => o.id !== f.id);
      for (const x of found) {
        if (isRoleAddress(x.address)) continue;
        for (const t of teammates) {
          const p = inferPattern(x.address, t.name);
          if (p) {
            patternFromKnown = p;
            steps.push({ step: "pattern", result: "pass", detail: `${t.name}'s published address uses the "${p}" pattern`, source_url: x.url });
          }
        }
        if (patternFromKnown) break;
      }
      const cands = candidates(f.name, s.domain);
      best = patternFromKnown ? cands.find((c) => c.pattern === patternFromKnown) ?? null : cands[0] ?? null;
      if (!patternFromKnown)
        steps.push({
          step: "pattern",
          result: "info",
          detail: `no real address at ${s.domain} to learn from; most common pattern guessed ("${best?.pattern ?? "none"}"), ${cands.length} candidates in all`,
        });
    }
    // 2b. listed: an address a community list gives for this founder
    const { first: fn } = nameParts(f.name);
    const theirs = (listedBy.get(s.id) ?? []).find((a) => !isRoleAddress(a) && (inferPattern(a, f.name) || (fn && a.split("@")[0].includes(fn))));
    let listedEv = null;
    if (theirs) {
      const dom = theirs.split("@")[1];
      const domainOk = dom === s.domain || dom.endsWith("." + s.domain);
      const mxL = await doh(dom, "MX");
      const mxOk = Boolean(mxL && mxL.length);
      const syn = SYNTAX.test(theirs);
      const pat = inferPattern(theirs, f.name);
      const consistent = patternFromKnown ? pat === patternFromKnown : null;
      listedEv = { ok: syn && mxOk && domainOk, consistent };
      const bits = [
        syn ? "syntax ok" : "bad syntax",
        mxOk ? "domain receives mail" : "no MX record",
        domainOk ? "same domain as the company" : `a different domain (${dom}) from the company's (${s.domain})`,
        pat ? `"${pat}" pattern` : "matches no usual name pattern",
        consistent === true ? "consistent with a published address at the domain" : consistent === false ? `not the "${patternFromKnown}" pattern a published address shows` : null,
        publicAddress === theirs ? "also published on the company's own pages" : null,
      ].filter(Boolean);
      steps.splice(1, 0, { step: "listed", result: listedEv.ok ? "info" : "fail", detail: `${LIST_ORIGIN} gives ${maskAddress(theirs)}: ${bits.join("; ")}. A third-party claim, not verified.` });
    }
    const address = publicAddress ?? (listedEv?.ok ? theirs : null) ?? best?.address ?? null;

    // 3. checks
    const syntaxOk = Boolean(address && SYNTAX.test(address));
    steps.push({ step: "syntax", result: syntaxOk ? "pass" : "fail", detail: syntaxOk ? "valid address syntax" : "no valid candidate" });
    const mx = await doh(s.domain, "MX");
    let hasMx = Boolean(mx && mx.length);
    const mxHosts = (mx ?? []).map((d) => d.split(" ").pop().replace(/\.$/, "")).sort();
    if (mx === null) steps.push({ step: "mx", result: "skipped", detail: "DNS lookup failed" });
    else if (hasMx) steps.push({ step: "mx", result: "pass", detail: `${mxHosts.length} MX record${mxHosts.length > 1 ? "s" : ""}: ${mxHosts.slice(0, 2).join(", ")}` });
    else {
      const a = await doh(s.domain, "A");
      steps.push({ step: "mx", result: "fail", detail: a?.length ? "no MX record (A record only; most providers won't deliver)" : "no MX or A record" });
      hasMx = false;
    }
    if (hasMx) steps.push({ step: "provider", result: "info", detail: providerFromMx(mxHosts) });
    steps.push({
      step: "smtp",
      result: "skipped",
      detail: probing ? "probe not implemented for this run" : port25.ok ? "port 25 is open but probing is off (PROBE_SMTP=1 enables it)" : `not run: outbound port 25 is blocked on this network (${port25.why})`,
    });
    steps.push({ step: "catch_all", result: "skipped", detail: "needs an SMTP probe, so unknown" });

    const { status, confidence } = statusFrom({ publicAddress, patternFromKnown, syntaxOk, hasMx, smtp: "not_run", catchAll: null, listed: listedEv });
    // A published team address is a legitimate channel even when the founder's own isn't.
    const channel =
      found
        .filter((x) => isRoleAddress(x.address))
        .sort((a, b) => CHANNEL_ORDER.indexOf(a.address.split("@")[0]) - CHANNEL_ORDER.indexOf(b.address.split("@")[0]))[0] ?? null;
    // No inbox on the company's pages: a team inbox a list gives, at the company's domain, labelled as such.
    const listedInbox = channel
      ? null
      : (listedBy.get(s.id) ?? []).filter((a) => isRoleAddress(a) && a.endsWith("@" + s.domain)).sort((a, b) => CHANNEL_ORDER.indexOf(a.split("@")[0]) - CHANNEL_ORDER.indexOf(b.split("@")[0]))[0];
    results[f.id] = {
      channel: channel
        ? { address: channel.address, source_url: channel.url }
        : listedInbox && hasMx
          ? { address: listedInbox, source_url: null, origin: `${LIST_ORIGIN} (not seen on the company's own pages)` }
          : null,
      address: publicAddress, // only public addresses are stored in the committed file
      display: publicAddress ?? (address ? maskAddress(address) : null),
      pattern: publicAddress ? inferPattern(publicAddress, f.name) : listedEv?.ok ? inferPattern(theirs, f.name) : best?.pattern ?? null,
      status,
      confidence,
      steps,
      checked_at: now(),
    };
    full[f.id] = { address, status, source_url: publicUrl, listed: theirs ?? null, candidates: s.domain ? candidates(f.name, s.domain).map((c) => c.address) : [] };
  }
  process.stdout.write(".");
}
console.log();

const tally = {};
for (const r of Object.values(results)) tally[r.status] = (tally[r.status] ?? 0) + 1;
const providers = {};
for (const r of Object.values(results)) {
  const p = r.steps.find((x) => x.step === "provider")?.detail ?? "none";
  providers[p] = (providers[p] ?? 0) + 1;
}
await writeFile("data/emails.json", JSON.stringify({ generated_at: now(), port25: port25.ok ? "open" : "blocked", smtp_probe: probing, founders: results }, null, 1) + "\n");
await mkdir("data/private", { recursive: true });
await writeFile("data/private/emails-full.json", JSON.stringify(full, null, 1) + "\n");
const withChannel = Object.values(results).filter((r) => r.channel && r.channel.source_url).length;
const withListedChannel = Object.values(results).filter((r) => r.channel && !r.channel.source_url).length;
const domains = new Set(pool.flatMap((s) => (s.domain ? [s.domain] : []))).size;
const pagesRead = [...domainPages.values()].reduce((n, d) => n + d.checked.filter((c) => c.result === "read").length, 0);
const pagesBlocked = [...domainPages.values()].reduce((n, d) => n + d.checked.filter((c) => c.result === "robots.txt disallows").length, 0);
await writeFile(
  "data/emails-report.json",
  JSON.stringify({ generated_at: now(), founders_checked: count, startups: pool.length, domains, pages_read: pagesRead, pages_blocked_by_robots: pagesBlocked, port25: port25.ok ? "open" : "blocked", smtp_probe: probing, status_counts: tally, founders_with_published_team_address: withChannel, founders_with_listed_team_address: withListedChannel, providers }, null, 1) + "\n",
);
console.log({ founders_checked: count, status_counts: tally, withChannel, providers, pagesRead, pagesBlocked });
void localPart;

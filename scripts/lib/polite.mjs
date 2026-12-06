// Polite HTTP for the data scripts: robots.txt, a per-host delay, and a disk cache.
// Nothing here logs in, sends cookies, or retries aggressively.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const USER_AGENT =
  "warmline-research/0.1 (student project; polite, cached, robots.txt respected)";
const CACHE_DIR = join(process.cwd(), "data", "cache", "http");
const DELAY_MS = Number(process.env.POLITE_DELAY_MS ?? 2000);
const lastHit = new Map();
const robotsCache = new Map();

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitTurn(host) {
  const last = lastHit.get(host) ?? 0;
  const wait = last + DELAY_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastHit.set(host, Date.now());
}

/** Parse the `User-agent: *` group of a robots.txt into allow/disallow rules. */
export function parseRobots(text) {
  const rules = [];
  let applies = false;
  let inGroupHeader = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    if (!line) continue;
    const [k, ...rest] = line.split(":");
    const key = k.trim().toLowerCase();
    const value = rest.join(":").trim();
    if (key === "user-agent") {
      if (!inGroupHeader) applies = false;
      inGroupHeader = true;
      if (value === "*") applies = true;
      continue;
    }
    inGroupHeader = false;
    if (!applies) continue;
    if (key === "allow" || key === "disallow") rules.push({ allow: key === "allow", path: value });
  }
  return rules;
}

function patternToRegex(path) {
  const esc = path.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp("^" + (esc.endsWith("\\$") ? esc.slice(0, -2) + "$" : esc));
}

/** Longest matching rule wins; ties go to Allow (Google's documented behaviour). */
export function robotsAllows(rules, pathAndQuery) {
  let best = null;
  for (const r of rules) {
    if (!r.path) continue; // "Disallow:" with no value allows everything
    if (!patternToRegex(r.path).test(pathAndQuery)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))
      best = r;
  }
  return best ? best.allow : true;
}

async function robotsFor(origin) {
  if (robotsCache.has(origin)) return robotsCache.get(origin);
  let rules = [];
  try {
    const res = await cachedFetch(origin + "/robots.txt", { skipRobots: true });
    if (res.status === 200) rules = parseRobots(res.body);
  } catch {
    rules = [];
  }
  robotsCache.set(origin, rules);
  return rules;
}

function cachePath(url) {
  const h = createHash("sha256").update(url).digest("hex").slice(0, 24);
  return join(CACHE_DIR, new URL(url).host, h + ".json");
}

/**
 * GET a URL once: cached on disk, robots.txt checked, rate-limited per host.
 * Returns { url, status, body, fetched_at, from_cache } or { blocked: "robots" }.
 */
export async function cachedFetch(url, { skipRobots = false, maxAgeDays = 30 } = {}) {
  try {
    new URL(url);
  } catch {
    return { url, status: 0, error: "invalid URL", body: "" };
  }
  const file = cachePath(url);
  try {
    const hit = JSON.parse(await readFile(file, "utf8"));
    const age = (Date.now() - Date.parse(hit.fetched_at)) / 86400000;
    if (age < maxAgeDays) return { ...hit, from_cache: true };
  } catch {
    /* not cached */
  }
  const u = new URL(url);
  if (!skipRobots) {
    const rules = await robotsFor(u.origin);
    if (!robotsAllows(rules, u.pathname + u.search)) return { url, blocked: "robots", status: 0 };
  }
  await waitTurn(u.host);
  const ctrl = AbortSignal.timeout(15000);
  let res;
  try {
    res = await fetch(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html,application/json;q=0.9,*/*;q=0.5" },
      redirect: "follow",
      signal: ctrl,
    });
  } catch (e) {
    return { url, status: 0, error: String(e?.cause?.code ?? e?.name ?? e), body: "" };
  }
  const body = await res.text();
  const out = { url, final_url: res.url, status: res.status, body, fetched_at: new Date().toISOString() };
  if (res.status < 500) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(out));
  }
  return { ...out, from_cache: false };
}

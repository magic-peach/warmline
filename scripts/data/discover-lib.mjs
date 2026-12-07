// Pure helpers for discover.mjs (no I/O), shared with the unit tests.

export function parseCsv(t) {
  const rows = [];
  let r = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"' && t[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ",") { r.push(f); f = ""; }
    else if (c === "\n") { r.push(f); rows.push(r); r = []; f = ""; }
    else if (c !== "\r") f += c;
  }
  if (f || r.length) { r.push(f); rows.push(r); }
  return rows;
}

export const decode = (s) =>
  s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
export const domainOf = (u) => {
  u = (u ?? "").trim();
  if (!u || !/^[^\s]+\.[a-z]{2,}/i.test(u.replace(/^https?:\/\//, ""))) return null;
  try { return new URL(/^https?:/.test(u) ? u : "https://" + u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return null; }
};
export const normName = (s) =>
  s.toLowerCase().replace(/\(.*?\)/g, "").replace(/\.(ai|io|dev|so|com)\b/g, "").replace(/\b(ai|labs?|technologies|inc|money|app)\b/g, "").replace(/[^a-z0-9]/g, "");
export const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export function founderNames(cell) {
  return (cell ?? "")
    .replace(/\(.*?\)/g, "")
    .split(/,|\band\b|&/)
    .map((s) => s.trim().replace(/^(Prof|Dr)\.?\s+/i, "").replace(/\s+/g, " ").trim())
    .filter((s) => s && !/^n\/?a$/i.test(s) && /\s/.test(s) && !/founders|names|verified/i.test(s));
}
export const emailsIn = (cell) => [...(cell ?? "").matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g)].map((m) => m[0].toLowerCase());

/** Rough stage check from the list's own funding note. It may only drop a row. */
export function lateStage(funding) {
  const f = funding ?? "";
  if (/series\s+[b-z]\b|unicorn|later-stage|\bipo\b/i.test(f)) return f.trim();
  const m = f.match(/\$\s?([\d.]+)\s?M/i);
  if (m && Number(m[1]) >= 50) return f.trim();
  return null;
}


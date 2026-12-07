// Pure helpers for the hiring refresh (no I/O), shared by the script and its tests.

export const ENG = /\b(software|backend|back-end|frontend|front-end|full[- ]?stack|founding|platform|ml|machine learning|ai|data|devops|sre|mobile|android|ios)\s+(engineer|developer)|\bSDE\b|engineering intern/i;

// The same rule select.mjs uses to call a posted title an engineering role.
export const ENGINEERING = /engineer|developer|\bSDE\b|backend|front[- ]?end|full[- ]?stack|\bML\b|machine learning|data scien|devops|\bSRE\b|platform|infra|\bAI\b/i;

export const decodeEntities = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

export const roleKey = (title) => title.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** YC shows "3 days", "2 weeks", "about 1 month": an approximate posting date, or null. */
export function approxPosted(rel, now) {
  const m = String(rel ?? "").match(/(\d+|an?|about an?)\s*(minute|hour|day|week|month|year)s?/i);
  if (!m) return null;
  const n = /^\d+$/.test(m[1]) ? Number(m[1]) : 1;
  const unit = { minute: 1 / 1440, hour: 1 / 24, day: 1, week: 7, month: 30, year: 365 }[m[2].toLowerCase()];
  return new Date(Date.parse(now) - n * unit * 86400000).toISOString().slice(0, 10);
}

/**
 * Merges what was seen today into the history and the startup's roles.
 * - first_seen never moves once set; roles not seen today drop out of the startup but stay in history.
 * - when a page couldn't be read (seen === null), nothing changes except that the failure is recorded.
 */
export function mergeRoles({ history, startup, seen, now }) {
  const day = now.slice(0, 10);
  const h = { ...(history ?? {}) };
  if (seen === null) return { history: h, roles: startup.hiring.roles, changed: false };
  const roles = [];
  for (const r of seen) {
    const k = roleKey(r.title);
    if (roles.some((x) => roleKey(x.title) === k)) continue;
    const prev = h[k];
    h[k] = { title: r.title, first_seen: prev?.first_seen ?? day, last_seen: day, url: r.url ?? prev?.url ?? null };
    roles.push({ title: r.title, posted: r.posted ?? null, posted_approx: r.posted_approx ?? null, url: r.url ?? null, first_seen: h[k].first_seen, last_seen: day });
  }
  const before = startup.hiring.roles.map((r) => roleKey(r.title)).sort().join("|");
  const after = roles.map((r) => roleKey(r.title)).sort().join("|");
  return { history: h, roles, changed: before !== after };
}

export function signalFor(roles, careersUrl, ycHiring) {
  if (roles.some((r) => ENGINEERING.test(r.title))) return "engineering_roles";
  if (roles.length || careersUrl || ycHiring) return "hiring";
  return "none";
}

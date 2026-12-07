// Hiring freshness, for badges and the ranking boost. Dates come from the daily refresh
// (scripts/data/refresh-hiring.mjs): first_seen is when Warmline first saw a role, and
// posted_approx is YC's own "posted N days ago", turned into a date.
import type { Startup, UserFact } from "./types";

type Role = Startup["hiring"]["roles"][number];
const DAY = 86_400_000;

export function freshness(r: Role, baseline: string | undefined, now: number): { label: string; days: number | null } {
  const since = (d: string) => Math.max(0, Math.round((now - Date.parse(d)) / DAY));
  if (r.first_seen && baseline && r.first_seen > baseline) return { label: "new", days: since(r.first_seen) };
  if (r.posted_approx) {
    const d = since(r.posted_approx);
    return { label: d === 0 ? "posted today" : `posted about ${d} day${d === 1 ? "" : "s"} ago`, days: d };
  }
  if (r.posted) return { label: `posted ${r.posted.replace(/^about /, "about ")} ago`, days: null };
  if (r.first_seen) return { label: `seen since ${new Date(r.first_seen).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`, days: since(r.first_seen) };
  return { label: "", days: null };
}

const mentions = (title: string, skill: string) =>
  new RegExp(`(^|[^a-z0-9+#])${skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9+#])`).test(title.toLowerCase()) ||
  (skill === "Go" && /golang/i.test(title));

/** A role posted or first seen in the last 30 days whose title names one of your skills. */
export function freshMatch(s: Startup, skills: UserFact[], baseline: string | undefined, now: number): { role: Role; skill: UserFact; label: string } | null {
  for (const r of s.hiring.roles) {
    const f = freshness(r, baseline, now);
    if (f.days === null || f.days > 30) continue;
    const sk = skills.find((k) => k.value.length > 1 && mentions(r.title, k.value));
    if (sk) return { role: r, skill: sk, label: f.label };
  }
  return null;
}

/** The badge for a startup's freshest role: "New role" or "Posted 5 days ago" (within 14 days), else null. */
export function freshBadge(s: Startup, baseline: string | undefined, now: number): string | null {
  if (!now) return null;
  let best: { label: string; days: number } | null = null;
  for (const r of s.hiring.roles) {
    const f = freshness(r, baseline, now);
    if (f.label === "new") return "New role";
    if (f.days !== null && f.days <= 14 && f.label.startsWith("posted") && (!best || f.days < best.days)) best = { label: f.label, days: f.days };
  }
  return best ? best.label.charAt(0).toUpperCase() + best.label.slice(1) : null;
}

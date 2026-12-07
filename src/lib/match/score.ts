// Ranking: a transparent weighted sum of signals. Each signal is 0..1; the weights add up
// to 1, so the score is 0..100. Reasons are only generated from signals backed by a fact
// on BOTH sides (the user's CV or form, and the founder's or startup's public record).
import { freshMatch } from "../hiring";
import { SECTORS } from "../knowledge";
import type { Founder, Preferences, SourcedFact, Startup, UserFact } from "../types";

export const WEIGHTS = {
  semantic: 0.17,
  same_college: 0.2,
  same_company: 0.2,
  shared_stack: 0.12,
  sector: 0.14,
  location: 0.06,
  stage: 0.03,
  hiring: 0.05,
  technical_founder: 0.03,
} as const;
export type Signal = keyof typeof WEIGHTS;

export const SIGNAL_LABELS: Record<Signal, string> = {
  semantic: "Profile similarity",
  same_college: "Same college",
  same_company: "Same past company",
  shared_stack: "Shared tech stack",
  sector: "Sector you want",
  location: "Location fit",
  stage: "Stage you prefer",
  hiring: "Hiring engineers now",
  technical_founder: "Technical founder",
};

export type Reason = {
  signal: Signal;
  text: string;
  userFacts: UserFact[];
  theirFacts: SourcedFact[];
};

export type Ranked = {
  founder: Founder;
  startup: Startup;
  score: number; // 0..100
  parts: Record<Signal, number>; // contribution in points, sums to score
  reasons: Reason[];
  penalty: number;
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim();

/** "IIT" (generic) and "IIT Bombay" count as the same school family. */
function sameSchool(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (x === y) return true;
  const fam = (s: string) => s.split(" ")[0];
  return ["iit", "iiit", "nit", "iim"].includes(fam(x)) && fam(x) === fam(y) && (x === fam(x) || y === fam(y));
}

function first(name: string) {
  return name.split(/\s+/)[0];
}

export function sectorTagsFor(interests: string[]): string[] {
  const out = new Set<string>();
  for (const i of interests) {
    const key = Object.keys(SECTORS).find((k) => norm(k) === norm(i));
    if (key) for (const t of SECTORS[key]) out.add(t);
    else out.add(i);
  }
  return [...out];
}

export type MatchInput = {
  facts: UserFact[];
  prefs: Preferences;
  /** Cosine similarity per founder id, if embeddings are loaded. */
  semantic?: Map<string, number>;
  /** Startup ids the user marked "not interested". */
  dismissed?: Set<string>;
  startups: Startup[];
  /** Day hiring tracking began (roles first seen after it are "new"), and the clock. */
  baseline?: string;
  now?: number;
};

/** Lexical fallback for similarity when embeddings aren't loaded: token overlap. */
export function lexicalSimilarity(a: string, b: string): number {
  const ta = new Set(norm(a).split(" ").filter((w) => w.length > 2));
  const tb = new Set(norm(b).split(" ").filter((w) => w.length > 2));
  if (!ta.size || !tb.size) return 0;
  let inter = 0;
  for (const w of ta) if (tb.has(w)) inter += 1;
  return inter / Math.sqrt(ta.size * tb.size);
}

export function userText(facts: UserFact[], prefs: Preferences): string {
  return [...facts.map((f) => f.value), prefs.lookingFor, ...prefs.sectors].join(". ");
}

export function startupText(s: Startup, f?: Founder): string {
  return [s.name, s.one_liner, s.description, s.sector_tags.join(", "), s.tech_hints.map((t) => t.value).join(", "), f?.bio ?? ""].join(". ");
}

export function rank(input: MatchInput): Ranked[] {
  const { facts, prefs, startups } = input;
  const by = (k: UserFact["kind"]) => facts.filter((f) => f.kind === k);
  const edu = by("education");
  const comps = by("company");
  const skills = by("skill");
  const interests = [...by("interest").map((f) => f.value), ...prefs.sectors];
  const wantTags = sectorTagsFor(interests);
  const locs = by("location").map((f) => norm(f.value));
  const prefCities = prefs.cities.map(norm);
  const uText = userText(facts, prefs);

  // "Not interested" teaches the ranking: tags shared with dismissed startups cost points.
  const dismissed = input.dismissed ?? new Set<string>();
  const tagDislike = new Map<string, number>();
  for (const s of startups) if (dismissed.has(s.id)) for (const t of s.sector_tags) tagDislike.set(t, (tagDislike.get(t) ?? 0) + 1);

  const out: Ranked[] = [];
  for (const s of startups) {
    if (dismissed.has(s.id)) continue;
    for (const f of s.founders) {
      const sig: Record<Signal, number> = {
        semantic: 0, same_college: 0, same_company: 0, shared_stack: 0, sector: 0,
        location: 0, stage: 0, hiring: 0, technical_founder: 0,
      };
      const reasons: Reason[] = [];

      sig.semantic = input.semantic?.get(f.id) ?? Math.min(1, lexicalSimilarity(uText, startupText(s, f)) * 2.5);

      const eduPairs = edu.flatMap((u) => f.education.filter((t) => sameSchool(u.value, t.value)).map((t) => [u, t] as const));
      if (eduPairs.length) {
        sig.same_college = 1;
        const [u, t] = eduPairs[0];
        reasons.push({
          signal: "same_college",
          text: `You and ${first(f.name)} both studied at ${t.value === u.value ? t.value : `${u.value} / ${t.value}`}.`,
          userFacts: [u],
          theirFacts: [t],
        });
      }

      const compPairs = comps.flatMap((u) => f.companies.filter((t) => norm(t.value) === norm(u.value)).map((t) => [u, t] as const));
      if (compPairs.length) {
        sig.same_company = 1;
        const [u, t] = compPairs[0];
        reasons.push({ signal: "same_company", text: `You've both worked at ${t.value}.`, userFacts: [u], theirFacts: [t] });
      }

      const stack = skills.flatMap((u) => s.tech_hints.filter((t) => norm(t.value) === norm(u.value)).map((t) => [u, t] as const));
      if (stack.length) {
        sig.shared_stack = Math.min(1, stack.length / 3);
        const names = stack.slice(0, 3).map(([, t]) => t.value);
        reasons.push({
          signal: "shared_stack",
          text: `${s.name} works with ${names.join(", ")}, which is on your CV.`,
          userFacts: stack.slice(0, 3).map(([u]) => u),
          theirFacts: stack.slice(0, 3).map(([, t]) => t),
        });
      }

      const sectorHits = s.sector_tags.filter((t) => wantTags.some((w) => norm(w) === norm(t)));
      if (sectorHits.length) {
        sig.sector = Math.min(1, 0.6 + 0.2 * sectorHits.length);
        const ufact = by("interest").find((i) => sectorTagsFor([i.value]).some((w) => sectorHits.some((h) => norm(h) === norm(w))));
        reasons.push({
          signal: "sector",
          text: `${s.name} is in ${sectorHits.slice(0, 2).join(" and ")}, a sector you said you want.`,
          userFacts: ufact ? [ufact] : [],
          theirFacts: [{ value: sectorHits.join(", "), source_url: s.sources[0]?.url ?? "", evidence: `${s.batch ? "YC tags" : "Tags from the company's site"}: ${s.sector_tags.join(", ")}` }],
        });
      }

      const city = norm(s.city ?? "");
      const sameCity = city && (locs.includes(city) || prefCities.includes(city) || (city === "bangalore" && locs.includes("bengaluru")));
      if (sameCity) {
        sig.location = 1;
        const ufact = by("location").find((l) => norm(l.value) === city);
        reasons.push({
          signal: "location",
          text: `${s.name} is in ${s.city}, ${ufact ? "where you are" : "a city you picked"}.`,
          userFacts: ufact ? [ufact] : [],
          theirFacts: [{ value: s.city ?? "", source_url: s.sources[1]?.url ?? s.sources[0]?.url ?? "", evidence: `Location: ${s.location}` }],
        });
      } else if (s.remote_friendly && prefs.remoteOk) sig.location = 0.8;
      else if (prefs.openToRelocate) sig.location = 0.5;

      sig.stage = prefs.stages.length === 0 || prefs.stages.includes(s.stage) ? 1 : 0;
      // A fresh role (last 30 days) that names one of your skills gets the full hiring points.
      const fresh = freshMatch(s, skills, input.baseline, input.now ?? Date.now());
      sig.hiring = fresh ? 1 : s.hiring.signal === "engineering_roles" ? 0.7 : s.hiring.signal === "hiring" ? 0.35 : 0;
      if (fresh)
        reasons.push({
          signal: "hiring",
          text: `${s.name} has a ${fresh.role.title} role (${fresh.label}), and ${fresh.skill.value} is on your CV.`,
          userFacts: [fresh.skill],
          theirFacts: [{ value: fresh.role.title, source_url: fresh.role.url ?? s.hiring.jobs_url ?? s.sources[0]?.url ?? "", evidence: fresh.label }],
        });
      sig.technical_founder = f.technical ? 1 : 0;

      const parts = Object.fromEntries(
        (Object.keys(WEIGHTS) as Signal[]).map((k) => [k, +(sig[k] * WEIGHTS[k] * 100).toFixed(1)]),
      ) as Record<Signal, number>;
      const raw = Object.values(parts).reduce((a, b) => a + b, 0);
      const penalty = Math.min(15, s.sector_tags.reduce((p, t) => p + 3 * (tagDislike.get(t) ?? 0), 0));

      // Strongest reasons first: by the points each signal contributed.
      reasons.sort((a, b) => parts[b.signal] - parts[a.signal]);
      out.push({ founder: f, startup: s, score: Math.max(0, +(raw - penalty).toFixed(1)), parts, reasons: reasons.slice(0, 3), penalty });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.founder.name.localeCompare(b.founder.name));
}

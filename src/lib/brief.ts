// Founder and product brief. The claims are the stored public facts, each with its URL.
// The summary is either written from them by rules, or by a local model and then kept only
// sentence by sentence where each sentence cites claims that back every name and number in it.
import { complete, parseJsonLoose } from "./ai";
import { checkSentence } from "./email/check";
import type { FactBook } from "./email/factbook";
import { findCompanies, findInstitutes, findSkills } from "./knowledge";
import type { Founder, PastedItem, Startup } from "./types";

export type Claim = { n: number; text: string; url: string; when?: string };
export type BriefSentence = { text: string; cites: number[] };
export type Brief = { sentences: BriefSentence[]; by: "rules" | "ollama" | "webllm" };

export function briefClaims(s: Startup, f: Founder): Claim[] {
  const c: Omit<Claim, "n">[] = [];
  const first = f.name.split(" ")[0];
  c.push({ text: `${s.name}: ${s.one_liner}`, url: s.sources[0]?.url ?? f.source_url, when: s.sources[0]?.retrieved_at });
  if (s.batch) c.push({ text: `Y Combinator ${s.batch}${s.founded_year ? `, founded ${s.founded_year}` : ""}${s.team_size ? `, team of ${s.team_size}` : ""}`, url: f.source_url, when: f.retrieved_at });
  if (s.hiring.roles.length)
    c.push({ text: `Hiring: ${s.hiring.roles.slice(0, 3).map((r) => r.title).join("; ")}${s.hiring.roles.length > 3 ? ` and ${s.hiring.roles.length - 3} more` : ""}`, url: s.hiring.jobs_url ?? s.hiring.careers_url ?? f.source_url, when: s.hiring.checked_at });
  else c.push({ text: "No open engineering role found when checked", url: s.hiring.careers_url ?? s.website ?? f.source_url, when: s.hiring.checked_at });
  for (const t of s.tech_hints.slice(0, 3)) c.push({ text: `Uses ${t.value}${t.evidence ? `: “${t.evidence}”` : ""}`, url: t.source_url });
  c.push({ text: `${f.name} is ${f.role} at ${s.name}${s.city ? `, in ${s.city}` : ""}`, url: f.source_url, when: f.retrieved_at });
  for (const e of f.education) c.push({ text: `${first} studied at ${e.value}`, url: e.source_url });
  for (const co of f.companies) c.push({ text: `${first} worked at ${co.value}`, url: co.source_url });
  return c.map((x, i) => ({ ...x, n: i + 1 }));
}

/** A FactBook whose "them" facts are the claims, so the truthfulness checker can test a summary. */
function claimBook(claims: Claim[]): FactBook {
  return new Map(claims.map((c) => [`c${c.n}`, { id: `c${c.n}`, side: "them" as const, label: "claim", value: c.text, origin: c.url, url: c.url }]));
}

/** Keeps a sentence only if it cites claims and the checker finds every specific word in them. */
export function verifyBrief(sentences: BriefSentence[], claims: Claim[], names: string[]): BriefSentence[] {
  const book = claimBook(claims);
  return sentences.filter((s) => {
    const cites = s.cites.filter((n) => claims.some((c) => c.n === n));
    if (!cites.length) return false;
    // Brief sentences describe the founder, so "you/your" pronoun rules don't apply here.
    const r = checkSentence({ text: s.text.replace(/\b(I|my|me)\b/g, "they"), factIds: cites.map((n) => `c${n}`) }, 0, book, names);
    return r.ok;
  });
}

export function briefWithRules(s: Startup, f: Founder, claims: Claim[]): Brief {
  const out: BriefSentence[] = [];
  const first = f.name.split(" ")[0];
  const find = (re: RegExp) => claims.filter((c) => re.test(c.text)).map((c) => c.n);
  out.push({ text: `${s.name}: ${s.one_liner.replace(/[.!]+$/, "")}.`, cites: [1] });
  const roleLine = claims.find((c) => c.text.startsWith(`${f.name} is`));
  const edu = f.education.map((e) => e.value);
  const cos = f.companies.map((e) => e.value);
  if (roleLine) out.push({ text: `${first} is ${f.role}${edu.length ? `, studied at ${edu.join(" and ")}` : ""}${cos.length ? `${edu.length ? "," : ""} and worked at ${cos.join(" and ")}` : ""}.`, cites: [roleLine.n, ...find(/ studied at | worked at /)] });
  const hiring = claims.find((c) => c.text.startsWith("Hiring:"));
  if (hiring) out.push({ text: `They are hiring for ${s.hiring.roles.slice(0, 2).map((r) => r.title).join(" and ")}${s.hiring.roles.length > 2 ? ", among others" : ""}.`, cites: [hiring.n] });
  else out.push({ text: "No open engineering role was found when their pages were checked.", cites: find(/^No open/) });
  return { sentences: out, by: "rules" };
}

export async function briefWithModel(s: Startup, f: Founder, claims: Claim[]): Promise<Brief | null> {
  const reply = await complete({
    system:
      "Summarise a startup and its founder for a student who wants to email them. Use only the numbered claims. " +
      'Write 2 to 4 short sentences. After each, list the claim numbers it uses. Reply with JSON only: {"sentences": [{"text": "...", "cites": [1, 3]}]}',
    prompt: claims.map((c) => `[${c.n}] ${c.text}`).join("\n"),
    json: true,
    temperature: 0.2,
  });
  if (!reply) return null;
  const raw = parseJsonLoose(reply.text) as { sentences?: { text?: unknown; cites?: unknown }[] } | null;
  const parsed: BriefSentence[] = (raw?.sentences ?? [])
    .filter((x) => typeof x.text === "string")
    .map((x) => ({ text: String(x.text).trim(), cites: (Array.isArray(x.cites) ? x.cites : []).map(Number).filter(Number.isFinite) }));
  const kept = verifyBrief(parsed, claims, [f.name, s.name]);
  if (kept.length < 2) return null;
  return { sentences: kept, by: reply.by === "rules" ? "rules" : reply.by };
}

/**
 * Pulls schools, companies and skills out of text the user pasted, with line numbers.
 * Nothing else is kept: no contact details, no free text beyond the matching line.
 */
export function summarisePaste(text: string): PastedItem[] {
  const items: PastedItem[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    // Lines with email addresses or phone numbers are skipped entirely.
    if (/@[\w-]+\.\w|(?:\+?\d[\d\s-]{8,}\d)/.test(line)) return;
    const excerpt = line.length > 160 ? `${line.slice(0, 157)}…` : line;
    const push = (label: PastedItem["label"], value: string) => {
      const k = `${label}:${value.toLowerCase()}`;
      if (seen.has(k)) return;
      seen.add(k);
      items.push({ label, value, line: i + 1, text: excerpt });
    };
    if (!items.some((x) => x.label === "Headline") && i < 6 && line.length <= 120 && /\b(founder|ceo|cto|engineer|building|co-founder)\b/i.test(line)) push("Headline", line);
    findInstitutes(line).forEach((v) => push("School", v));
    findCompanies(line).forEach((v) => push("Company", v));
    findSkills(line).forEach((v) => push("Skill", v));
  });
  return items;
}

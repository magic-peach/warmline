"use client";
// Model-written drafts. The model sees only the fact book, must say which fact ids each
// sentence uses, and its output goes through the same checker as everything else.
import { z } from "zod";
import { complete, parseJsonLoose } from "../ai";
import type { Ranked } from "../match/score";
import type { DraftSentence, Profile, Tone } from "../types";
import { firstName, type FactBook } from "./factbook";
import { greeting, signoff } from "./generate-rules";

// Lenient on shape (small models vary), strict on content: the checker judges every sentence.
const Out = z.object({
  subjects: z.array(z.string()).default([]),
  // Small models often cite facts by their number in the list instead of by id.
  sentences: z.array(z.object({ text: z.string().min(3).max(600), facts: z.array(z.union([z.string(), z.number()])).default([]) })).min(1),
});

/** Split multi-sentence items, drop greetings/sign-offs the model added anyway. */
function normalise<F>(items: { text: string; facts: F[] }[]): { text: string; facts: F[] }[] {
  const out: { text: string; facts: F[] }[] = [];
  for (const it of items) {
    const text = it.text.replace(/^(hi|hello|dear)\s+[^,]{1,40},\s*/i, "").trim();
    for (const s of text.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [text]) {
      const st = s.trim();
      if (st && !/^(thanks|thank you|best|regards|cheers)\b/i.test(st) && !/^(i'm|i am|my name is)\s+[A-Z][a-z]+(\s+[A-Z][a-z]+)?\.?$/.test(st)) out.push({ text: st[0].toUpperCase() + st.slice(1), facts: it.facts });
    }
  }
  return out.slice(0, 5);
}

const TONES: Record<Tone, string> = {
  warm: "friendly and warm, like a thoughtful student writing to someone they admire",
  direct: "brief and direct, no pleasantries beyond one line",
  formal: "polite and formal, but still short and human",
};

const listed = (book: FactBook) => [...book.values()].filter((f) => !["them:description"].includes(f.id));
function bookText(book: FactBook): string {
  return listed(book)
    .map((f, i) => `[${i + 1}] ${f.id} | ${f.side === "you" ? "about the sender" : "about the founder/startup"} | ${f.label}: ${f.value}`)
    .join("\n");
}
/** A cited fact as the model wrote it: an id, "[3]", "3" or 3. */
function resolveFact(book: FactBook, ref: string | number): string | null {
  const n = typeof ref === "number" ? ref : /^\[?(\d+)\]?$/.test(ref.trim()) ? Number(ref.trim().replace(/[[\]]/g, "")) : NaN;
  if (Number.isFinite(n)) return listed(book)[n - 1]?.id ?? null;
  const id = String(ref).trim();
  return book.has(id) ? id : null;
}

export async function draftWithModel(item: Ranked, profile: Profile, book: FactBook, tone: Tone) {
  const reasons = item.reasons.map((r) => `- ${r.text}`).join("\n") || "- (no shared facts; lead with why their product interests the sender)";
  const system = `You write short cold emails from a student or engineer to a startup founder in India.
Rules:
- Use ONLY the facts listed. Do not add numbers, names, schools, companies, tools or achievements that are not in a fact.
- 3 to 4 body sentences, under 90 words in total, no greeting and no sign-off (those are added for you).
- Open with the strongest thing they have in common. Make one clear ask, as a question, at the end.
- Tone: ${TONES[tone]}. No flattery, no buzzwords, no "I hope this email finds you well".
Reply with JSON only: {"subjects": [3 short subject lines], "sentences": [{"text": "...", "facts": ["fact ids used, e.g. you:skill:go or [3]"]}]}`;
  const prompt = `Founder: ${item.founder.name} (${item.founder.role}, ${item.startup.name})
Why they match:
${reasons}

Facts:
${bookText(book)}`;
  const reply = await complete({ system, prompt, json: true, temperature: 0.5 });
  if (!reply) return null;
  const parsed = Out.safeParse(parseJsonLoose(reply.text));
  if (!parsed.success) {
    console.warn("[warmline] model draft didn't match the schema; using templates", parsed.error.issues.slice(0, 3), reply.text.slice(0, 400));
    return null;
  }
  const body: DraftSentence[] = normalise(parsed.data.sentences).map((s) => ({
    text: s.text,
    factIds: [...new Set(s.facts.map((f) => resolveFact(book, f)).filter((x): x is string => Boolean(x)))],
  }));
  if (body.length < 2) {
    console.warn("[warmline] model draft had fewer than 2 usable sentences; using templates");
    return null;
  }
  return {
    by: reply.by,
    subjects: parsed.data.subjects.map((s) => s.trim()).filter((s) => s.length >= 8 && s.length <= 90 && /[A-Z]/.test(s) && /\s/.test(s)).slice(0, 3),
    sentences: [greeting(item.founder.name, tone), ...body, signoff(profile, tone)],
  };
}

export async function rewordWithModel(sentence: DraftSentence, book: FactBook, tone: Tone): Promise<DraftSentence | null> {
  const facts = sentence.factIds.map((id) => book.get(id)).filter(Boolean).map((f) => `${f!.id}: ${f!.value}`).join("\n");
  const reply = await complete({
    system: `Rewrite one sentence of a cold email with different wording. Keep its meaning and use only these facts. Tone: ${TONES[tone]}. Reply with JSON only: {"text": "..."}`,
    prompt: `Sentence: ${sentence.text}\nFacts:\n${facts || "(none)"}`,
    json: true,
    temperature: 0.8,
  });
  if (!reply) return null;
  const p = z.object({ text: z.string().min(3).max(300) }).safeParse(parseJsonLoose(reply.text));
  return p.success ? { text: p.data.text.trim(), factIds: sentence.factIds } : null;
}

export { firstName };

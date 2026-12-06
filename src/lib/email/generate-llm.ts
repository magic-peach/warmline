"use client";
// Model-written drafts. The model sees only the fact book, must say which fact ids each
// sentence uses, and its output goes through the same checker as everything else.
import { z } from "zod";
import { complete, parseJsonLoose } from "../ai";
import type { Ranked } from "../match/score";
import type { DraftSentence, Profile, Tone } from "../types";
import { firstName, type FactBook } from "./factbook";
import { greeting, signoff } from "./generate-rules";

const Out = z.object({
  subjects: z.array(z.string().min(3).max(90)).min(1).max(3),
  sentences: z.array(z.object({ text: z.string().min(3).max(300), facts: z.array(z.string()).max(6) })).min(2).max(6),
});

const TONES: Record<Tone, string> = {
  warm: "friendly and warm, like a thoughtful student writing to someone they admire",
  direct: "brief and direct, no pleasantries beyond one line",
  formal: "polite and formal, but still short and human",
};

function bookText(book: FactBook): string {
  return [...book.values()]
    .filter((f) => !["them:description"].includes(f.id))
    .map((f) => `${f.id} | ${f.side === "you" ? "about the sender" : "about the founder/startup"} | ${f.label}: ${f.value}`)
    .join("\n");
}

export async function draftWithModel(item: Ranked, profile: Profile, book: FactBook, tone: Tone) {
  const reasons = item.reasons.map((r) => `- ${r.text}`).join("\n") || "- (no shared facts; lead with why their product interests the sender)";
  const system = `You write short cold emails from a student or engineer to a startup founder in India.
Rules:
- Use ONLY the facts listed. Do not add numbers, names, schools, companies, tools or achievements that are not in a fact.
- 3 to 4 body sentences, under 90 words in total, no greeting and no sign-off (those are added for you).
- Open with the strongest thing they have in common. Make one clear ask, as a question, at the end.
- Tone: ${TONES[tone]}. No flattery, no buzzwords, no "I hope this email finds you well".
Reply with JSON only: {"subjects": [3 short subject lines], "sentences": [{"text": "...", "facts": ["fact ids used"]}]}`;
  const prompt = `Founder: ${item.founder.name} (${item.founder.role}, ${item.startup.name})
Why they match:
${reasons}

Facts:
${bookText(book)}`;
  const reply = await complete({ system, prompt, json: true, temperature: 0.5 });
  if (!reply) return null;
  const parsed = Out.safeParse(parseJsonLoose(reply.text));
  if (!parsed.success) return null;
  const body: DraftSentence[] = parsed.data.sentences.map((s) => ({ text: s.text.trim(), factIds: s.facts.filter((id) => book.has(id)) }));
  return {
    by: reply.by,
    subjects: parsed.data.subjects,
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

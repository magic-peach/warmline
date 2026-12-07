"use client";
import { aiStore } from "./ai";
import { db } from "./db";
import { buildFactBook } from "./email/factbook";
import { draftWithModel, rewordWithModel } from "./email/generate-llm";
import { draftWithRules, rewordSentence } from "./email/generate-rules";
import type { Ranked } from "./match/score";
import { rank } from "./match/score";
import type { Draft, DraftSentence, Founder, Outreach, Profile, Startup, Tone, UserFact } from "./types";

export function rankedFor(founder: Founder, startup: Startup, facts: UserFact[], profile: Profile): Ranked {
  return rank({ facts, prefs: profile.preferences, startups: [{ ...startup, founders: [founder] }] })[0];
}

/** Write a draft with the best available tier; rules if the model fails or isn't there. */
export async function generateDraft(item: Ranked, profile: Profile, facts: UserFact[], tone: Tone): Promise<Draft> {
  const book = buildFactBook(profile, facts, item.founder, item.startup);
  const base = draftWithRules(item, profile, facts, book, tone);
  let draft: Draft = { ...base, id: item.founder.id, approved: false, updatedAt: Date.now() };
  // Full drafts only from the 7B model. In testing, the 1.5B in-browser model wrote generic
  // drafts and dropped the ask, so it only rewords single sentences (see README).
  if (aiStore.get().tier === "ollama") {
    const m = await draftWithModel(item, profile, book, tone);
    if (m) draft = { ...draft, sentences: m.sentences, subjectOptions: [...new Set([...m.subjects, ...base.subjectOptions])].slice(0, 4), subject: m.subjects[0] ?? base.subject, generatedBy: m.by === "webllm" ? "webllm" : "ollama" };
  }
  return draft;
}

export async function createDraft(item: Ranked, profile: Profile, facts: UserFact[], tone: Tone = "warm"): Promise<Draft> {
  const draft = await generateDraft(item, profile, facts, tone);
  await db.drafts.put(draft);
  const existing = await db.outreach.get(item.founder.id);
  if (!existing) {
    const o: Outreach = {
      id: item.founder.id,
      founderId: item.founder.id,
      startupId: item.startup.id,
      stage: "drafted",
      events: [{ at: Date.now(), stage: "drafted" }],
      notes: "",
      followUpDue: null,
    };
    await db.outreach.put(o);
  }
  return draft;
}

export async function regenerateSentence(draft: Draft, index: number, item: Ranked, profile: Profile, facts: UserFact[], attempt: number): Promise<DraftSentence | null> {
  const book = buildFactBook(profile, facts, item.founder, item.startup);
  if (aiStore.get().tier !== "rules") {
    const m = await rewordWithModel(draft.sentences[index], book, draft.tone);
    if (m) return m;
  }
  return rewordSentence(index, item, profile, facts, book, draft.tone, attempt);
}

export function draftText(d: Pick<Draft, "sentences">): string {
  const [greet, ...rest] = d.sentences;
  const sign = rest.pop();
  return [greet?.text, "", rest.map((s) => s.text).join(" "), "", sign?.text].filter((x) => x !== undefined).join("\n");
}

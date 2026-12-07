import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { extractWithRules } from "@/lib/cv/extract-rules";
import { DEMO_CV, DEMO_PREFS } from "@/lib/demo";
import { checkDraft } from "@/lib/email/check";
import { buildFactBook } from "@/lib/email/factbook";
import { draftWithRules } from "@/lib/email/generate-rules";
import { rank } from "@/lib/match/score";
it("every template draft for every founder passes the checker (demo profile, 3 tones x 3 variants)", () => {
  const db = JSON.parse(readFileSync("data/startups.json", "utf8"));
  const facts = extractWithRules(DEMO_CV, "demo").facts;
  const profile = { id: "me", name: "Ananya Rao", email: "", headline: "Final-year B.Tech student", cvText: "", cvFileName: null, preferences: DEMO_PREFS, updatedAt: 0 } as never;
  const bad: string[] = [];
  for (const r of rank({ facts, prefs: DEMO_PREFS, startups: db.startups })) for (const tone of ["warm", "direct", "formal"] as const) for (const v of [0, 1, 2]) {
    const book = buildFactBook(profile, facts, r.founder, r.startup);
    const d = draftWithRules(r, profile, facts, book, tone, v);
    const c = checkDraft(d.sentences, book, { founderName: r.founder.name, startupName: r.startup.name, userName: "Ananya Rao" });
    if (c.score < 100) bad.push(`${r.startup.name} ${tone}${v}: ${c.issues.join("; ")} :: ${c.sentences.filter((s) => !s.ok).map((s) => d.sentences[s.index].text).join(" | ")}`);
  }
  expect(bad).toEqual([]);
});

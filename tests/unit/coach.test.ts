import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyTip, coachTips } from "@/lib/coach";
import { extractWithRules } from "@/lib/cv/extract-rules";
import { DEMO_CV, DEMO_PREFS } from "@/lib/demo";
import { checkDraft } from "@/lib/email/check";
import { buildFactBook } from "@/lib/email/factbook";
import { draftWithRules } from "@/lib/email/generate-rules";
import { rank } from "@/lib/match/score";

const db = JSON.parse(readFileSync("data/startups.json", "utf8"));
const facts = extractWithRules(DEMO_CV, "demo").facts;
const profile = { id: "me", name: "Ananya Rao", email: "", headline: "", cvText: "", cvFileName: null, preferences: DEMO_PREFS, updatedAt: 0 } as never;
const ranked = rank({ facts, prefs: DEMO_PREFS, startups: db.startups });

describe("pitch coach", () => {
  it("every tip cites one fact about you and one about them, and applying it keeps the draft checked", () => {
    let withTips = 0;
    for (const r of ranked.slice(0, 40)) {
      const book = buildFactBook(profile, facts, r.founder, r.startup);
      const d = draftWithRules(r, profile, facts, book, "warm", 0);
      const names = [r.founder.name, r.startup.name, "Ananya Rao"];
      const tips = coachTips(r, facts, book, d.sentences, names);
      if (tips.length) withTips++;
      expect(tips.length).toBeLessThanOrEqual(5);
      for (const t of tips) {
        expect(t.you.side).toBe("you");
        expect(t.them.side).toBe("them");
        const after = applyTip(d.sentences, t);
        const c = checkDraft(after, book, { founderName: r.founder.name, startupName: r.startup.name, userName: "Ananya Rao" });
        expect(c.sentences.every((s) => s.ok)).toBe(true);
        expect(after.findIndex((s) => s === t.sentence)).toBeLessThan(after.findIndex((s) => s.text.includes("?")));
      }
    }
    expect(withTips).toBeGreaterThan(20);
  });
  it("doesn't suggest a fact about you that the draft already uses", () => {
    const r = ranked[0];
    const book = buildFactBook(profile, facts, r.founder, r.startup);
    const d = draftWithRules(r, profile, facts, book, "warm", 0);
    const cited = new Set(d.sentences.flatMap((s) => s.factIds));
    for (const t of coachTips(r, facts, book, d.sentences, [r.founder.name, r.startup.name])) expect(cited.has(t.you.id)).toBe(false);
  });
});

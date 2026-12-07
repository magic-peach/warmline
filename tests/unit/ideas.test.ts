import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { extractWithRules } from "@/lib/cv/extract-rules";
import { DEMO_CV, DEMO_PREFS } from "@/lib/demo";
import { builtForThem, checkSentence } from "@/lib/email/check";
import { buildFactBook } from "@/lib/email/factbook";
import { ideasFor } from "@/lib/ideas";

const db = JSON.parse(readFileSync("data/startups.json", "utf8"));
const facts = extractWithRules(DEMO_CV, "demo").facts;
const profile = { id: "me", name: "Ananya Rao", email: "", headline: "", cvText: "", cvFileName: null, preferences: DEMO_PREFS, updatedAt: 0 } as never;

describe("build something for them", () => {
  it("gives 2-3 ideas for every startup, each grounded in a sourced fact and scoped small", () => {
    for (const s of db.startups) {
      const ideas = ideasFor(s, facts);
      expect(ideas.length).toBeGreaterThanOrEqual(2);
      expect(ideas.length).toBeLessThanOrEqual(3);
      for (const i of ideas) {
        expect(i.grounding.length).toBeGreaterThan(0);
        expect(i.grounding.every((g) => g.url.startsWith("http"))).toBe(true);
        expect(i.scope.length).toBeLessThanOrEqual(4);
      }
    }
  });
  it("the checker blocks 'I built X for you' until the user ticks it and adds a link", () => {
    const s = db.startups[0];
    const f = s.founders[0];
    const names = [f.name, s.name, "Ananya Rao"];
    const hook = ideasFor(s, facts)[0].hook;
    const text = `${hook} for you: https://github.com/ananya/demo`;
    expect(builtForThem(text, names)).toBe(true);
    const askdocs = facts.find((x) => x.value === "Askdocs")!;
    const before = checkSentence({ text, factIds: [`you:${askdocs.id}`, "them:oneliner"] }, 0, buildFactBook(profile, facts, f, s), names);
    expect(before.ok).toBe(false);
    expect(before.problems.join()).toMatch(/I built this/);
    const book = buildFactBook(profile, facts, f, s, { built: [{ id: "x", startupId: s.id, title: hook, link: "https://github.com/ananya/demo", at: 0 }] });
    expect(checkSentence({ text, factIds: ["you:built:x", "them:oneliner"] }, 0, book, names).problems.join()).not.toMatch(/I built this/);
    // A plain CV project sentence is not a claim about building for them.
    expect(builtForThem(`I built Askdocs, a RAG tool, which is close to what ${s.name} does.`, names)).toBe(false);
    expect(builtForThem(`I made a quick prototype of ${s.name}'s onboarding flow.`, names)).toBe(true);
    expect(builtForThem(`I made a quick prototype of your onboarding flow.`, names)).toBe(true);
  });
});

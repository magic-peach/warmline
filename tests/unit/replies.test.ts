import { describe, expect, it } from "vitest";
import { answerFor, classifyWithRules, nextStep } from "@/lib/replies";
import { checkDraft } from "@/lib/email/check";

const cases: [string, string][] = [
  ["Hi Ananya, happy to chat! Are you free on Thursday at 4?", "interested"],
  ["Thanks for reaching out. Could you send me your resume?", "interested"],
  ["We're heads down until our launch. Can you circle back next month?", "later"],
  ["Super swamped right now, reach out again in a few weeks.", "later"],
  ["Looping in Priya, who handles hiring for engineering.", "referral"],
  ["You should talk to Rahul on our team, he'll be able to help.", "referral"],
  ["We're not hiring right now, but I'll keep your resume on file.", "not_now"],
  ["Not hiring at the moment, but happy to chat about the space if useful.", "interested"],
  ["Thanks, but not interested. Please remove me from your list.", "no"],
  ["Ok.", "later"],
];

describe("reply classifier", () => {
  it.each(cases)("%s -> %s", (text, intent) => {
    const c = classifyWithRules(text);
    expect(c.intent).toBe(intent);
    expect(c.why.length).toBeGreaterThan(0);
  });
  it("matches referral phrases in any case, but names only when capitalised", () => {
    expect(classifyWithRules("Looping in Priya, who handles hiring.").why).toEqual(["Looping in", "handles hiring"]);
    expect(classifyWithRules("You should talk to our team about it.").intent).not.toBe("referral");
  });
  it("updates the tracker: closes on no / not now, schedules a check-back for later", () => {
    const now = Date.parse("2026-12-07T00:00:00Z");
    expect(nextStep(classifyWithRules("No thanks."), "No thanks.", now)).toMatchObject({ stage: "closed", followUpDue: null });
    const later = nextStep(classifyWithRules("circle back next month"), "circle back next month", now);
    expect(later.stage).toBe("replied");
    expect(later.followUpDue).toBe(now + 30 * 86_400_000);
  });
  it("answer drafts pass the checker with nothing but the founder's and startup's names", () => {
    for (const intent of ["interested", "later", "referral", "not_now", "no"] as const) {
      const sentences = answerFor(intent, "Meera", "Acme").map((text) => ({ text, factIds: [] }));
      const c = checkDraft(sentences, new Map(), { founderName: "Meera Iyer", startupName: "Acme", userName: "Ananya Rao" });
      expect(c.sentences.filter((s) => !s.ok), intent).toEqual([]);
    }
  });
});

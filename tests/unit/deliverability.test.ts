import { describe, expect, it } from "vitest";
import { deliverability, explainDomain, fixExclamations } from "@/lib/deliverability";
import type { DraftCheck } from "@/lib/email/check";

const check = (words: number, hasAsk = true) => ({ words, hasAsk }) as DraftCheck;
const s = (text: string, factIds: string[] = []) => ({ text, factIds });

describe("deliverability", () => {
  const good = [s("Hi Meera,"), s("We both studied at IIT Delhi, and your Go role fits my backend work.", ["you:education:iit-delhi", "them:edu:0", "them:role:0"]), s("Would you be open to a 15-minute chat?"), s("Thanks, Ananya")];
  it("a short, personal email with an ask passes everything", () => {
    const r = deliverability("IIT Delhi student, interested in Acme", good, check(60));
    expect(r.items.filter((i) => !i.ok).map((i) => i.id)).toEqual([]);
    expect(r.score).toBe(100);
  });
  it("flags spam words, links, caps, exclamations, a bad subject and no ask, each with a fix", () => {
    const bad = [s("Hi!"), s("This is a FREE, GUARANTEED opportunity!! See https://a.dev and https://b.dev and www.c.dev"), s("Reach out.")];
    const r = deliverability("URGENT!!! read this now please you will not regret it ok", bad, check(20, false));
    const failed = r.items.filter((i) => !i.ok);
    expect(failed.map((i) => i.id)).toEqual(expect.arrayContaining(["spam", "links", "length", "personal", "subject", "caps", "bangs", "ask"]));
    expect(failed.every((i) => i.fix)).toBe(true);
    expect(r.score).toBeLessThan(30);
  });
  it("acronyms like IIT, SaaS and API aren't shouting", () => {
    const r = deliverability("SaaS API role", [s("I studied at IIT and built an API for a SaaS team.")], check(60));
    expect(r.items.find((i) => i.id === "caps")?.ok).toBe(true);
  });
  it("fixes exclamation marks", () => {
    expect(fixExclamations([s("Great work!!")])[0].text).toBe("Great work.");
  });
});

describe("sending domain", () => {
  it("explains that Google handles gmail.com", () => {
    const l = explainDomain("gmail.com", null);
    expect(l).toHaveLength(1);
    expect(l[0].text).toMatch(/Google signs and authenticates/);
  });
  it("reads SPF, DKIM and DMARC in plain English", () => {
    const ok = explainDomain("acme.dev", { spf: ["v=spf1 include:_spf.google.com ~all"], dmarc: ["v=DMARC1; p=quarantine"], dkim: [{ selector: "google", found: true }] });
    expect(ok.map((l) => l.ok)).toEqual([true, true, true]);
    const none = explainDomain("acme.dev", { spf: [], dmarc: [], dkim: [{ selector: "google", found: false }] });
    expect(none.map((l) => l.ok)).toEqual([false, null, false]);
    expect(none[0].text).toMatch(/Missing/);
    const two = explainDomain("acme.dev", { spf: ["v=spf1 a ~all", "v=spf1 mx ~all"], dmarc: ["v=DMARC1; p=none"], dkim: [] });
    expect(two[0].ok).toBe(false);
    expect(two[2].text).toMatch(/monitor only/);
  });
});

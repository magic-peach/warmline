import { describe, expect, it } from "vitest";
import { domainOf, founderNames, lateStage, normName, parseCsv } from "../../scripts/data/discover-lib.mjs";
import { statusFrom } from "../../src/lib/emailfinder/patterns";

describe("community-list discovery helpers", () => {
  it("parses quoted CSV cells with commas and escaped quotes", () => {
    expect(parseCsv('a,"b, c","say ""hi"""\n1,2,3\n')).toEqual([["a", "b, c", 'say "hi"'], ["1", "2", "3"]]);
  });
  it("reads founder cells and skips placeholders", () => {
    expect(founderNames("Omkar Raikar (+1)")).toEqual(["Omkar Raikar"]);
    expect(founderNames("Prof. Kartik Sunagar, Dr. Vinay Prabhu")).toEqual(["Kartik Sunagar", "Vinay Prabhu"]);
    expect(founderNames("n/a")).toEqual([]);
    expect(founderNames("Ex-JustDoc founders (names not verified)")).toEqual([]);
    expect(founderNames("Saksham, Umesh (per TechCrunch)")).toEqual([]); // single names can't be confirmed
  });
  it("normalises domains and names for dedupe", () => {
    expect(domainOf("https://www.Lyzr.ai/")).toBe("lyzr.ai");
    expect(domainOf("adalat.ai")).toBe("adalat.ai");
    expect(domainOf("re")).toBeNull();
    expect(normName("Matters.AI")).toBe(normName("Matters"));
    expect(normName("Nurix AI (NuPlay)")).toBe("nurix");
  });
  it("lets the list's funding note only drop late-stage companies", () => {
    expect(lateStage("$130M Series C (unicorn)")).toBeTruthy();
    expect(lateStage("$275M total (unicorn)")).toBeTruthy();
    expect(lateStage("$524M total")).toBeTruthy();
    expect(lateStage("$25M Series A (Lightspeed)")).toBeNull();
    expect(lateStage("₹2 Cr pre-seed")).toBeNull();
    expect(lateStage("")).toBeNull();
  });
});

describe("listed addresses", () => {
  const base = { syntaxOk: true, hasMx: true };
  it("are never verified, and rank below a learned pattern", () => {
    expect(statusFrom({ ...base, listed: { ok: true, consistent: null } })).toEqual({ status: "listed", confidence: 0.5 });
    expect(statusFrom({ ...base, listed: { ok: true, consistent: false } }).confidence).toBeLessThan(0.5);
    expect(statusFrom({ ...base, patternFromKnown: "first", listed: { ok: true, consistent: true } }).status).toBe("likely");
  });
  it("don't count when they fail the checks", () => {
    expect(statusFrom({ ...base, listed: { ok: false, consistent: null } }).status).toBe("unknown");
    expect(statusFrom({ ...base, hasMx: false, listed: { ok: true, consistent: null } }).status).toBe("invalid");
  });
  it("lose to an address the company publishes itself", () => {
    expect(statusFrom({ ...base, publicAddress: "a@x.com", listed: { ok: true, consistent: null } }).status).toBe("public");
  });
});

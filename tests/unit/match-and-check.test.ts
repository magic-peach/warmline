import { describe, expect, it } from "vitest";
import { extractWithRules } from "@/lib/cv/extract-rules";
import { DEMO_CV, DEMO_PREFS } from "@/lib/demo";
import { checkDraft, claimTokens } from "@/lib/email/check";
import { buildFactBook } from "@/lib/email/factbook";
import { draftWithRules } from "@/lib/email/generate-rules";
import { WEIGHTS, rank } from "@/lib/match/score";
import type { Profile, Startup } from "@/lib/types";

const yc = "https://www.ycombinator.com/companies/acme";
const startup = (id: string, over: Partial<Startup> = {}): Startup => ({
  id,
  name: id === "acme" ? "Acme AI" : "Other Co",
  website: "https://acme.in",
  domain: "acme.in",
  one_liner: "Observability for LLM apps",
  description: "We help teams debug LLM pipelines.",
  sector_tags: ["Artificial Intelligence", "Developer Tools"],
  rationale_tags: [],
  stage: "Early",
  batch: "Winter 2024",
  founded_year: 2023,
  city: "Bengaluru",
  location: "Bengaluru, KA, India",
  remote_friendly: false,
  team_size: 8,
  hiring: { signal: "engineering_roles", roles: [{ title: "Founding Backend Engineer", posted: null, url: yc }], jobs_url: yc, careers_url: null, checked_at: "2026-12-07" },
  tech_hints: [{ value: "Go", source_url: yc, evidence: "Job posting: Go engineer" }],
  founders: [
    {
      id: `${id}--meera`,
      name: "Meera Iyer",
      role: "Founder",
      bio: "CTO. Previously at Swiggy. IIT Delhi.",
      technical: true,
      education: [{ value: "IIT Delhi", source_url: yc, evidence: "IIT Delhi." }],
      companies: [{ value: "Swiggy", source_url: yc, evidence: "Previously at Swiggy." }],
      links: { linkedin: null, twitter: null },
      email: { address: null, display: null, pattern: null, status: "not_checked", confidence: 0, steps: [], checked_at: null },
      source_url: yc,
      retrieved_at: "2026-12-07",
    },
  ],
  sources: [{ url: yc, what: "YC page", retrieved_at: "2026-12-07" }],
  ...over,
});

const facts = extractWithRules(DEMO_CV, "demo").facts;
const profile: Profile = {
  id: "me", name: "Ananya Rao", email: "me@example.com", headline: "Final-year B.Tech student", cvText: DEMO_CV, cvFileName: null,
  preferences: DEMO_PREFS, updatedAt: 0,
};

describe("ranking", () => {
  it("weights add up to 1", () => {
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
  });

  it("ranks shared college + company above a stranger, with fact-backed reasons", () => {
    const other = startup("other", {
      sector_tags: ["Fintech"], city: "Mumbai", tech_hints: [],
      founders: [{ ...startup("x").founders[0], id: "other--sam", name: "Sam Roy", bio: "Ex-banker.", technical: false, education: [], companies: [] }],
    });
    const out = rank({ facts, prefs: DEMO_PREFS, startups: [other, startup("acme")] });
    expect(out[0].founder.name).toBe("Meera Iyer");
    expect(out[0].score).toBeGreaterThan(out[1].score);
    const signals = out[0].reasons.map((r) => r.signal);
    expect(signals).toEqual(expect.arrayContaining(["same_college", "same_company"]));
    for (const r of out[0].reasons) {
      expect(r.userFacts.length + r.theirFacts.length).toBeGreaterThan(0);
      expect(r.theirFacts.every((t) => t.source_url)).toBe(true);
    }
    // The parts are the score (before any penalty).
    const sum = Object.values(out[0].parts).reduce((a, b) => a + b, 0);
    expect(out[0].score).toBeCloseTo(sum, 0);
  });

  it("'not interested' removes the startup and pushes similar ones down", () => {
    const a = startup("acme");
    const b = startup("other", { founders: [{ ...a.founders[0], id: "other--meera" }] });
    const before = rank({ facts, prefs: DEMO_PREFS, startups: [a, b] });
    const after = rank({ facts, prefs: DEMO_PREFS, startups: [a, b], dismissed: new Set(["acme"]) });
    expect(after.find((r) => r.startup.id === "acme")).toBeUndefined();
    const bBefore = before.find((r) => r.startup.id === "other")!;
    const bAfter = after.find((r) => r.startup.id === "other")!;
    expect(bAfter.score).toBeLessThan(bBefore.score);
    expect(bAfter.penalty).toBeGreaterThan(0);
  });
});

describe("truthfulness checker", () => {
  const s = startup("acme");
  const item = rank({ facts, prefs: DEMO_PREFS, startups: [s] })[0];
  const book = buildFactBook(profile, facts, s.founders[0], s);
  const opts = { founderName: "Meera Iyer", startupName: "Acme AI", userName: "Ananya Rao" };

  it("the rules draft passes its own check", () => {
    const d = draftWithRules(item, profile, facts, book, "warm");
    const c = checkDraft(d.sentences, book, opts);
    expect(c.sentences.filter((x) => !x.ok)).toEqual([]);
    expect(c.personalised).toBe(true);
    expect(c.hasAsk).toBe(true);
    expect(c.words).toBeLessThanOrEqual(120);
  });

  it("flags a claim that no cited fact supports", () => {
    const c = checkDraft([{ text: "I interned at Google and won the ACM ICPC in 2024.", factIds: ["you:company:swiggy"] }], book, opts);
    expect(c.sentences[0].ok).toBe(false);
    expect(c.sentences[0].unsupported).toEqual(expect.arrayContaining(["Google", "ACM", "ICPC", "2024"]));
  });

  it("flags first-person claims with no fact about the user", () => {
    const c = checkDraft([{ text: "I built a lot of distributed systems.", factIds: ["them:startup"] }], book, opts);
    expect(c.sentences[0].problems.join(" ")).toMatch(/about you/);
  });

  it("flags facts that don't exist, spam, length and a missing ask", () => {
    const long = Array.from({ length: 130 }, () => "word").join(" ");
    const c = checkDraft([{ text: `Act now, this is guaranteed. ${long}.`, factIds: ["you:made-up"] }], book, opts);
    expect(c.sentences[0].problems.join(" ")).toMatch(/don't exist/);
    expect(c.spam).toEqual(expect.arrayContaining(["act now", "guaranteed"]));
    expect(c.overLimit).toBe(true);
    expect(c.hasAsk).toBe(false);
    expect(c.score).toBeLessThan(50);
  });

  it("claim tokens skip the first word and catch numbers and acronyms", () => {
    expect(claimTokens("Like you, I studied at IIT Delhi in 2024.")).toEqual(["I", "IIT", "Delhi", "2024"]);
  });
});

describe("pitch cleaning", async () => {
  const { pitch } = await import("@/lib/email/generate-rules");
  it("drops the name prefix and cut-off text, keeps brand capitals", () => {
    expect(pitch("RamAIn", "RamAIn - AI Employees with a computer to perform business tasks just...")).toBe("");
    expect(pitch("Acme", "Acme - AI agents for courts, built for India, and more…")).toBe("AI agents for courts, built for India");
    expect(pitch("X", "Affordable insurance for the next billion Indians")).toBe("affordable insurance for the next billion Indians");
    expect(pitch("X", "AppX helps social media creators launch their own mobile apps.")).toBe("AppX helps social media creators launch their own mobile apps");
  });
});

describe("checker: uncited but true", async () => {
  const { checkDraft } = await import("@/lib/email/check");
  const { buildFactBook } = await import("@/lib/email/factbook");
  const { extractWithRules } = await import("@/lib/cv/extract-rules");
  const { DEMO_CV } = await import("@/lib/demo");
  it("accepts possessives and words backed by an uncited fact, still flags inventions", async () => {
    const yc = "https://www.ycombinator.com/companies/acme";
    const facts = extractWithRules(DEMO_CV, "demo").facts;
    const s = {
      id: "acme", name: "DrDroid", website: null, domain: null, one_liner: "Your best friend in production", description: "",
      sector_tags: ["Developer Tools", "SaaS"], rationale_tags: [], stage: "Early", batch: "Winter 2024", founded_year: null, city: "Bengaluru",
      location: null, remote_friendly: false, team_size: null,
      hiring: { signal: "none" as const, roles: [], jobs_url: null, careers_url: null, checked_at: "2026-12-07" }, tech_hints: [], sources: [],
      founders: [{ id: "acme--s", name: "Siddarth Jain", role: "Founder", bio: "", technical: true, education: [{ value: "IIT Delhi", source_url: yc }], companies: [],
        links: { linkedin: null, twitter: null }, email: { address: null, display: null, pattern: null, status: "not_checked" as const, confidence: 0, steps: [], checked_at: null }, source_url: yc, retrieved_at: "2026-12-07" }],
    };
    const profile = { id: "me" as const, name: "Ananya Rao", email: "", headline: "", cvText: "", cvFileName: null, preferences: { sectors: [], stages: [], cities: [], lookingFor: "", openToRelocate: true, remoteOk: true }, updatedAt: 0 };
    const book = buildFactBook(profile as never, facts, s.founders[0], s as never);
    const opts = { founderName: "Siddarth Jain", startupName: "DrDroid", userName: "Ananya Rao" };
    const ok = checkDraft([{ text: "We both studied at IIT Delhi, and I've followed DrDroid's work in developer tools and SaaS.", factIds: ["them:edu:0"] }], book, opts);
    expect(ok.sentences[0].ok).toBe(true);
    expect(ok.sentences[0].autoCited.length).toBeGreaterThan(0);
    const bad = checkDraft([{ text: "DrDroid's Series B from Sequoia impressed me.", factIds: ["them:startup"] }], book, opts);
    expect(bad.sentences[0].unsupported).toEqual(expect.arrayContaining(["Series", "Sequoia"]));
  });
});

describe("checker: numbers", async () => {
  const { checkSentence } = await import("@/lib/email/check");
  const book = new Map([
    ["you:looking", { id: "you:looking", side: "you" as const, label: "Looking for", value: "a backend role, starting mid-2026", origin: "your profile" }],
    ["them:batch", { id: "them:batch", side: "them" as const, label: "Batch", value: "Winter 2024", origin: "YC" }],
  ]);
  it("takes a number from your own facts for a sentence about you, not from theirs", () => {
    expect(checkSentence({ text: "Could I join your team starting mid-2026?", factIds: [] }, 1, book, []).unsupported).toEqual([]);
    expect(checkSentence({ text: "I shipped three products in 2024.", factIds: [] }, 1, book, []).unsupported).toContain("2024");
  });
});

describe("checker: model-style phrasing", async () => {
  const { checkSentence } = await import("@/lib/email/check");
  const book = new Map([
    ["them:oneliner", { id: "them:oneliner", side: "them" as const, label: "What they build", value: "Observability for LLM apps on Kubernetes", origin: "YC" }],
    ["you:skill:go", { id: "you:skill:go", side: "you" as const, label: "skill", value: "Go", origin: "CV line 3" }],
    ["you:company:swiggy", { id: "you:company:swiggy", side: "you" as const, label: "company", value: "Swiggy", origin: "CV line 9" }],
  ]);
  const ok = (text: string, factIds: string[]) => checkSentence({ text, factIds }, 1, book, ["Acme", "Meera Iyer"]);
  it("accepts restatements, role words and clause starts", () => {
    expect(ok("Your work on LLMs at Acme is exciting: I'd love to help the Founding Team.", ["them:oneliner"]).unsupported).toEqual([]);
    expect(ok("Kubernetes-based Observability is a space I care about; Backend work in Go is my focus.", ["them:oneliner", "you:skill:go"]).unsupported).toEqual([]);
    expect(ok("As a Backend Engineer intern at Swiggy, I worked on Go services.", ["you:company:swiggy", "you:skill:go"]).ok).toBe(true);
  });
  it("still flags invented companies, people, numbers, acronyms and funding", () => {
    expect(ok("I interned at Google and Stripe.", ["you:company:swiggy"]).unsupported).toEqual(expect.arrayContaining(["Google", "Stripe"]));
    expect(ok("Congrats on the $2M Series A led by Sequoia.", ["them:oneliner"]).unsupported).toEqual(expect.arrayContaining(["2M", "Series", "Sequoia"]));
    expect(ok("I was an ACM ICPC finalist.", ["you:company:swiggy"]).unsupported).toEqual(expect.arrayContaining(["ACM", "ICPC"]));
    expect(ok("Rahul from your team suggested I write.", ["them:oneliner"]).unsupported).toContain("Rahul");
  });
});

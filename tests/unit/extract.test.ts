import { describe, expect, it } from "vitest";
import { extractWithRules } from "@/lib/cv/extract-rules";
import { valueOnLine } from "@/lib/cv/extract-llm";
import { DEMO_CV } from "@/lib/demo";
import { findSkills } from "@/lib/knowledge";

describe("rules CV extraction", () => {
  const r = extractWithRules(DEMO_CV, "demo");
  const values = (k: string) => r.facts.filter((f) => f.kind === k).map((f) => f.value);

  it("finds name, email and headline", () => {
    expect(r.name).toBe("Ananya Rao");
    expect(r.email).toBe("ananya.demo@example.com");
    expect(r.headline).toMatch(/Final-year B\.Tech/);
  });

  it("finds education, companies, skills, interests and location", () => {
    expect(values("education")).toContain("IIT Delhi");
    expect(values("company")).toContain("Swiggy");
    expect(values("skill")).toEqual(expect.arrayContaining(["Python", "Go", "Kubernetes", "PostgreSQL", "LLM"]));
    expect(values("interest")).toEqual(expect.arrayContaining(["AI", "Developer tools", "Infrastructure", "SaaS"]));
    expect(values("location")).toContain("Bengaluru");
    expect(values("project").length).toBeGreaterThan(0);
  });

  it("points every fact at the CV line it came from", () => {
    const lines = DEMO_CV.split("\n");
    for (const f of r.facts) {
      if (f.origin.type === "form") continue;
      expect(lines[f.origin.line - 1].replace(/\s+/g, " ").trim()).toBe(f.origin.text);
    }
  });

  it("does not read English words as skills", () => {
    expect(findSkills("In spring I went to the market to rust-proof my bike")).toEqual([]);
    expect(findSkills("Let's go to the C-suite")).toEqual([]);
    expect(findSkills("Python, Go, Rust")).toEqual(expect.arrayContaining(["Python", "Go", "Rust"]));
  });
});

describe("model extraction check", () => {
  it("accepts a value only if it is on the cited line", () => {
    expect(valueOnLine("company", "Swiggy", "SDE Intern at Swiggy, Bengaluru")).toBe(true);
    expect(valueOnLine("company", "Google", "SDE Intern at Swiggy, Bengaluru")).toBe(false);
    expect(valueOnLine("education", "IIT Delhi", "B.Tech, Indian Institute of Technology Delhi")).toBe(true);
  });
});

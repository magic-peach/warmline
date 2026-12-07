import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { briefClaims, briefWithRules, summarisePaste, verifyBrief } from "@/lib/brief";

const db = JSON.parse(readFileSync("data/startups.json", "utf8"));

describe("founder brief", () => {
  it("rules brief: every sentence cites claims and passes the checker, for every founder", () => {
    for (const s of db.startups)
      for (const f of s.founders) {
        const claims = briefClaims(s, f);
        const b = briefWithRules(s, f, claims);
        expect(verifyBrief(b.sentences, claims, [f.name, s.name]).length, `${s.name} / ${f.name}: ${b.sentences.map((x) => x.text).join(" | ")}`).toBe(b.sentences.length);
      }
  });
  it("drops model sentences with invented facts or no citation", () => {
    const s = db.startups[0];
    const f = s.founders[0];
    const claims = briefClaims(s, f);
    const kept = verifyBrief(
      [
        { text: `${s.name} raised $5M from Sequoia.`, cites: [1] },
        { text: `${f.name.split(" ")[0]} previously led growth at Google.`, cites: [2] },
        { text: `${s.name} is a startup.`, cites: [] },
      ],
      claims,
      [f.name, s.name],
    );
    expect(kept).toEqual([]);
  });
});

describe("paste founder profile", () => {
  it("keeps schools, companies, skills and a headline, with line numbers; skips contact lines", () => {
    const items = summarisePaste("Meera Iyer\nCo-founder & CTO at Acme\nmeera@acme.dev · +91 98765 43210\nPreviously at Swiggy and Flipkart\nIIT Bombay, B.Tech\nWorks with Go and Kubernetes");
    const v = items.map((i) => `${i.label}:${i.value}@${i.line}`);
    expect(v).toEqual(expect.arrayContaining(["Headline:Co-founder & CTO at Acme@2", "Company:Swiggy@4", "Company:Flipkart@4", "School:IIT Bombay@5", "Skill:Kubernetes@6"]));
    expect(items.some((i) => i.line === 3)).toBe(false);
    expect(items.some((i) => i.label === ("Name" as never))).toBe(false);
  });
});

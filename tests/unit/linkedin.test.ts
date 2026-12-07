import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { fromLinkedInCsv, fromLinkedInPdf, fromLinkedInZip, mergeFacts, parseCsv } from "@/lib/cv/linkedin";
import { extractWithRules } from "@/lib/cv/extract-rules";
import { DEMO_CV } from "@/lib/demo";

const POSITIONS = 'Company Name,Title,Description,Location,Started On,Finished On\nSwiggy,SDE Intern,"Built Go services, with Kafka",Bengaluru,May 2025,Jul 2025\n"Acme, Inc.",Backend Engineer,"Worked on ""billing""\nand Postgres",,Jan 2024,\n';
const EDU = "School Name,Start Date,End Date,Notes,Degree Name,Activities\nIndian Institute of Technology Delhi,2022,2026,,B.Tech,\nDelhi Public School,2010,2022,,,\n";
const SKILLS = "Name\nGo\nKubernetes\nTechnical Writing\n";

describe("LinkedIn import", () => {
  it("parses quoted CSV with commas, doubled quotes and newlines, keeping line numbers", () => {
    const rows = parseCsv(POSITIONS);
    expect(rows[2].cells[0]).toBe("Acme, Inc.");
    expect(rows[2].cells[2]).toBe('Worked on "billing"\nand Postgres');
    expect(rows.map((r) => r.line)).toEqual([1, 2, 3]);
  });
  it("reads Positions, Education and Skills with file and line provenance", () => {
    const pos = fromLinkedInCsv("Positions.csv", POSITIONS);
    expect(pos.map((f) => `${f.kind}:${f.value}`)).toEqual(expect.arrayContaining(["company:Swiggy", "role:SDE Intern", "skill:Go", "skill:Kafka", "company:Acme, Inc."]));
    expect(pos[0].origin).toMatchObject({ type: "file", file: "Positions.csv", line: 2 });
    const edu = fromLinkedInCsv("Education.csv", EDU);
    expect(edu.map((f) => f.value)).toEqual(["IIT Delhi", "Delhi Public School"]);
    expect(fromLinkedInCsv("Skills.csv", SKILLS).map((f) => f.value)).toEqual(["Go", "Kubernetes", "Technical Writing"]);
    expect(fromLinkedInCsv("Connections.csv", "First Name,Last Name\nA,B\n")).toEqual([]);
  });
  it("reads the three CSVs out of the data-export ZIP and ignores everything else", () => {
    const zip = zipSync({ "Positions.csv": strToU8(POSITIONS), "Education.csv": strToU8(EDU), "Skills.csv": strToU8(SKILLS), "messages.csv": strToU8("FROM,TO\nx,y\n") });
    const facts = fromLinkedInZip("Basic_LinkedInDataExport.zip", zip);
    expect(facts.some((f) => f.value === "Technical Writing")).toBe(true);
    expect(facts.every((f) => f.origin.type === "file" && f.origin.file.startsWith("Basic_LinkedInDataExport.zip › "))).toBe(true);
  });
  it("reads Top Skills from the profile PDF text", () => {
    const facts = fromLinkedInPdf("Profile.pdf", "Contact\nTop Skills\nGo\nDistributed Systems\nLanguages\nEnglish\nExperience\nSwiggy\nSDE Intern\n");
    expect(facts.filter((f) => f.kind === "skill").map((f) => f.value)).toEqual(expect.arrayContaining(["Go", "Distributed Systems"]));
    expect(facts.find((f) => f.value === "Distributed Systems")?.origin).toMatchObject({ type: "file", file: "Profile.pdf", line: 4 });
  });
  it("merges without duplicates: same school by canonical name, same skill or company", () => {
    const cv = extractWithRules(DEMO_CV, "demo").facts;
    const incoming = [...fromLinkedInCsv("Education.csv", EDU), ...fromLinkedInCsv("Skills.csv", SKILLS), ...fromLinkedInCsv("Positions.csv", POSITIONS)];
    const added = mergeFacts(cv, incoming);
    const vals = added.map((f) => `${f.kind}:${f.value}`);
    expect(vals).not.toContain("education:IIT Delhi");
    expect(vals).not.toContain("skill:Go");
    expect(vals).not.toContain("company:Swiggy");
    expect(vals).toContain("skill:Technical Writing");
    expect(new Set(added.map((f) => f.id)).size).toBe(added.length);
    expect(mergeFacts([...cv, ...added], incoming)).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import { findIntros, parseContacts } from "@/lib/intros";
import type { Founder, Startup, UserFact } from "@/lib/types";

const src = "https://www.ycombinator.com/companies/x";
const founder = (id: string, name: string, edu: string[], cos: string[]): Founder =>
  ({ id, name, role: "Founder", bio: "", technical: true, education: edu.map((value) => ({ value, source_url: src })), companies: cos.map((value) => ({ value, source_url: src })), links: { linkedin: null, twitter: null }, email: {} as never, source_url: src, retrieved_at: "" }) as Founder;
const startup = (id: string, name: string, founders: Founder[]): Startup => ({ id, name, founders }) as unknown as Startup;
const fact = (kind: UserFact["kind"], value: string): UserFact => ({ id: `${kind}:${value}`, kind, value, origin: { type: "form", field: kind }, by: "user" });

const target = founder("t", "Meera Iyer", ["IIT Bombay"], ["Flipkart"]);
const cofounder = founder("c", "Rahul Sen", ["IIT Delhi"], []);
const acme = startup("acme", "Acme", [target, cofounder]);
const other = startup("zeta", "Zeta", [founder("z", "Kabir Rao", ["Indian Institute of Technology Delhi"], ["Flipkart"])]);
const loner = startup("solo", "Solo", [founder("s", "Asha N", ["NIT Trichy"], ["Zomato"])]);
const me = { name: "Ananya Rao", looking: "a backend internship", facts: [fact("education", "IIT Delhi"), fact("company", "Swiggy")] };

describe("warm intros", () => {
  it("finds co-founder, other-founder and contact paths, each with sources and an honest note", () => {
    const contacts = parseContacts("name,company,school\nPriya Nair,Flipkart,\nDev Shah,Acme,\nNo Match,Ola,BITS Pilani\n", "contacts.csv");
    const paths = findIntros({ me, target, startup: acme, startups: [acme, other, loner], contacts });
    const ids = paths.map((p) => p.id);
    expect(ids[0]).toBe("contact:contacts.csv:3"); // Dev works at Acme
    expect(ids).toEqual(expect.arrayContaining(["cofounder:c:IIT Delhi", "founder:z", "contact:contacts.csv:2"]));
    expect(ids.some((i) => i.includes("Ola") || i.includes(":4"))).toBe(false);
    const viaZeta = paths.find((p) => p.id === "founder:z")!;
    expect(viaZeta.note).toMatch(/not a known connection/);
    expect(viaZeta.request).toMatch(/both worked at Flipkart/);
    expect(viaZeta.hops.every((h) => h.source)).toBe(true);
  });
  it("says nothing when there's no path, rather than inventing one", () => {
    expect(findIntros({ me, target: loner.founders[0], startup: loner, startups: [loner, other], contacts: [] })).toEqual([]);
  });
  it("reads a LinkedIn Connections.csv shape", () => {
    const c = parseContacts("Notes:\nFirst Name,Last Name,URL,Email Address,Company,Position,Connected On\nPriya,Nair,https://x,,Flipkart,SDE,01 Jan 2026\n", "Connections.csv");
    expect(c).toEqual([expect.objectContaining({ name: "Priya Nair", company: "Flipkart", note: "SDE", origin: "Connections.csv, line 3" })]);
  });
});

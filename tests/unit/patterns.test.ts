import { describe, expect, it } from "vitest";
import { candidates, inferPattern, maskAddress, nameParts, providerFromMx, statusFrom } from "@/lib/emailfinder/patterns";

describe("email patterns", () => {
  it("splits names and drops accents and titles", () => {
    expect(nameParts("Dr. Ánanya  Rao")).toEqual({ first: "ananya", last: "rao" });
    expect(nameParts("Madonna")).toEqual({ first: "madonna", last: "" });
  });

  it("generates the usual candidates in prior order", () => {
    const c = candidates("Ananya Rao", "acme.in").map((x) => x.address);
    expect(c.slice(0, 4)).toEqual(["ananya@acme.in", "ananya.rao@acme.in", "ananyarao@acme.in", "a.rao@acme.in"]);
    expect(candidates("Madonna", "acme.in").map((x) => x.address)).toEqual(["madonna@acme.in"]);
  });

  it("infers the pattern from a known address", () => {
    expect(inferPattern("vikram.s@acme.in", "Vikram Shah")).toBeNull();
    expect(inferPattern("vshah@acme.in", "Vikram Shah")).toBe("flast");
    expect(inferPattern("vikram@acme.in", "Vikram Shah")).toBe("first");
  });

  it("detects mail providers from MX hosts", () => {
    expect(providerFromMx(["aspmx.l.google.com"])).toBe("Google Workspace");
    expect(providerFromMx(["mx.zoho.in"])).toBe("Zoho Mail");
    expect(providerFromMx(["acme-in.mail.protection.outlook.com"])).toBe("Microsoft 365");
  });

  it("masks inferred addresses", () => {
    expect(maskAddress("ananya@acme.in")).toBe("a•••••@acme.in");
  });
});

describe("email status rule", () => {
  const base = { syntaxOk: true, hasMx: true } as const;
  it("public beats everything", () => {
    expect(statusFrom({ ...base, publicAddress: "a@b.in" }).status).toBe("public");
  });
  it("never says verified without an SMTP acceptance on a non-catch-all domain", () => {
    expect(statusFrom({ ...base, patternFromKnown: "first", smtp: "not_run" }).status).toBe("likely");
    expect(statusFrom({ ...base, smtp: "accepted", catchAll: null }).status).not.toBe("verified");
    expect(statusFrom({ ...base, smtp: "accepted", catchAll: true }).status).not.toBe("verified");
    expect(statusFrom({ ...base, smtp: "accepted", catchAll: false }).status).toBe("verified");
  });
  it("a guess with no evidence is unknown; no MX is invalid", () => {
    expect(statusFrom({ ...base }).status).toBe("unknown");
    expect(statusFrom({ syntaxOk: true, hasMx: false }).status).toBe("invalid");
    expect(statusFrom({ ...base, smtp: "rejected" }).status).toBe("invalid");
  });
});

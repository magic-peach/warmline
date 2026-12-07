// Email pattern and status logic for the founder email pipeline (scripts/emails/run.mjs).
// Self-contained so Node can run it directly and the unit tests cover the same code.

export type PatternKey = "first" | "first.last" | "firstlast" | "f.last" | "flast" | "first_last" | "last" | "firstl";

/** Rough order of how common each pattern is at small startups. A prior, not a measurement. */
export const PATTERN_ORDER: PatternKey[] = ["first", "first.last", "firstlast", "f.last", "flast", "first_last", "last", "firstl"];

export function nameParts(full: string): { first: string; last: string } {
  const clean = full
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\b(dr|mr|ms|mrs)\.?\s+/i, "")
    .replace(/[^A-Za-z\s-]/g, " ")
    .trim()
    .toLowerCase();
  const parts = clean.split(/\s+/).filter(Boolean);
  return { first: parts[0] ?? "", last: parts.length > 1 ? parts[parts.length - 1] : "" };
}

export function localPart(pattern: PatternKey, first: string, last: string): string | null {
  if (!first) return null;
  const f = first.replace(/-/g, "");
  const l = last.replace(/-/g, "");
  switch (pattern) {
    case "first":
      return f;
    case "first.last":
      return l ? `${f}.${l}` : null;
    case "firstlast":
      return l ? `${f}${l}` : null;
    case "f.last":
      return l ? `${f[0]}.${l}` : null;
    case "flast":
      return l ? `${f[0]}${l}` : null;
    case "first_last":
      return l ? `${f}_${l}` : null;
    case "last":
      return l || null;
    case "firstl":
      return l ? `${f}${l[0]}` : null;
  }
}

export function candidates(fullName: string, domain: string): { pattern: PatternKey; address: string }[] {
  const { first, last } = nameParts(fullName);
  const out: { pattern: PatternKey; address: string }[] = [];
  for (const p of PATTERN_ORDER) {
    const lp = localPart(p, first, last);
    if (lp && !out.some((o) => o.address === `${lp}@${domain}`)) out.push({ pattern: p, address: `${lp}@${domain}` });
  }
  return out;
}

/** Which pattern produced a known address for a known person, if any. */
export function inferPattern(address: string, fullName: string): PatternKey | null {
  const [lp] = address.toLowerCase().split("@");
  const { first, last } = nameParts(fullName);
  for (const p of PATTERN_ORDER) if (localPart(p, first, last) === lp) return p;
  return null;
}

export const ROLE_LOCALS = ["hello", "hi", "contact", "info", "team", "founders", "founder", "careers", "jobs", "hiring", "support", "help", "sales", "press", "admin", "hr", "partnerships", "business"];
export const isRoleAddress = (address: string) => ROLE_LOCALS.includes(address.split("@")[0].toLowerCase());

export const SYNTAX = /^[a-z0-9](?:[a-z0-9._%+-]{0,62}[a-z0-9])?@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

export function providerFromMx(hosts: string[]): string {
  const h = hosts.join(" ").toLowerCase();
  if (/google\.com|googlemail\.com/.test(h)) return "Google Workspace";
  if (/zoho\./.test(h)) return "Zoho Mail";
  if (/outlook\.com|protection\.outlook/.test(h)) return "Microsoft 365";
  if (/secureserver\.net/.test(h)) return "GoDaddy";
  if (/titan\.email/.test(h)) return "Titan";
  if (/mxroute|improvmx|forwardemail|zoho/.test(h)) return "forwarding service";
  if (/amazonaws|awsapps/.test(h)) return "Amazon WorkMail/SES";
  return hosts[0] ? `other (${hosts[0]})` : "none";
}

export type Evidence = {
  publicAddress?: string | null; // the founder's own address, published somewhere public
  patternFromKnown?: PatternKey | null; // pattern seen on a real address at this domain
  syntaxOk: boolean;
  hasMx: boolean;
  smtp?: "accepted" | "rejected" | "not_run";
  catchAll?: boolean | null; // null = unknown
  /** A third-party list gives an address; ok = syntax, MX and the company's domain all check out. */
  listed?: { ok: boolean; consistent: boolean | null } | null;
};

export type Status = "public" | "verified" | "likely" | "listed" | "unknown" | "invalid";

/**
 * The status rule. "verified" needs an SMTP acceptance on a domain shown not to be
 * catch-all; nothing weaker may be called verified.
 */
export function statusFrom(e: Evidence): { status: Status; confidence: number } {
  if (e.publicAddress) return { status: "public", confidence: 0.95 };
  if (!e.syntaxOk || !e.hasMx) return { status: "invalid", confidence: 0.05 };
  if (e.smtp === "rejected") return { status: "invalid", confidence: 0.1 };
  if (e.smtp === "accepted" && e.catchAll === false) return { status: "verified", confidence: 0.9 };
  if (e.patternFromKnown) return { status: "likely", confidence: e.catchAll === true ? 0.55 : 0.7 };
  // A community list's claim: better than a blind guess, never "verified".
  if (e.listed?.ok) return { status: "listed", confidence: e.listed.consistent === false ? 0.35 : 0.5 };
  return { status: "unknown", confidence: 0.25 };
}

/** What the public dataset shows for an inferred address: first letter only. */
export function maskAddress(address: string): string {
  const [lp, domain] = address.split("@");
  return `${lp[0]}${"•".repeat(Math.min(6, Math.max(3, lp.length - 1)))}@${domain}`;
}

// Deterministic CV fact extraction: the tier that always works (no model, no GPU).
// Every fact points at the CV line it came from, so the user can check and fix it.
import { COMPANIES, SECTORS, findCompanies, findInstitutes, findSkills } from "../knowledge";
import type { FactKind, UserFact } from "../types";

export type CvLine = { n: number; text: string };

export const CITIES = [
  "Bengaluru", "Bangalore", "Mumbai", "Delhi", "New Delhi", "Gurugram", "Gurgaon", "Noida",
  "Pune", "Hyderabad", "Chennai", "Kolkata", "Ahmedabad", "Jaipur", "Kochi", "Chandigarh",
  "Indore", "Surat", "Coimbatore", "Remote",
];

const SECTION =
  /^(education|academics?|experience|work experience|professional experience|employment|internships?|skills|technical skills|tech stack|projects|personal projects|interests|hobbies|achievements|awards|summary|about( me)?|profile|objective|what i'?m looking for|looking for)\s*:?$/i;

type Section = "header" | "education" | "experience" | "skills" | "projects" | "interests" | "summary" | "other";

function sectionOf(heading: string): Section {
  const h = heading.toLowerCase();
  if (/educat|academ/.test(h)) return "education";
  if (/experience|employment|internship/.test(h)) return "experience";
  if (/skill|stack/.test(h)) return "skills";
  if (/project/.test(h)) return "projects";
  if (/interest|hobb|looking/.test(h)) return "interests";
  if (/summary|about|profile|objective/.test(h)) return "summary";
  return "other";
}

export function toLines(text: string): CvLine[] {
  return text
    .split(/\r?\n/)
    .map((t, i) => ({ n: i + 1, text: t.replace(/\s+/g, " ").trim() }))
    .filter((l) => l.text.length > 0);
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Company after a role word: "SDE Intern at Acme Labs", "Backend Engineer, Acme". */
const ROLE_AT =
  /\b(?:intern|engineer|developer|sde|analyst|researcher|associate|consultant|founder|co-founder|lead|manager|scientist)\b[^,|@\n]{0,30}?(?:\bat\b|@|,|\||–|—| - )\s*([A-Z][\w&.'-]+(?:\s+(?:[A-Z][\w&.'-]+|AI|Labs|Inc\.?|Technologies|Tech))*)/i;
const NOT_COMPANY = /^(the|a|an|and|for|with|in|on|from|to|summer|winter|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|present|remote|india|bengaluru|bangalore|mumbai|delhi|pune|hyderabad|chennai)$/i;

export type RulesResult = {
  facts: UserFact[];
  name: string | null;
  email: string | null;
  headline: string | null;
};

export function extractWithRules(text: string, originType: "cv" | "demo" = "cv"): RulesResult {
  const lines = toLines(text);
  const facts: UserFact[] = [];
  const add = (kind: FactKind, value: string, line: CvLine) => {
    const v = value.trim().replace(/[.,;:]+$/, "");
    if (!v || v.length > 80) return;
    const id = `${kind}:${slug(v)}`;
    if (facts.some((f) => f.id === id)) return;
    facts.push({ id, kind, value: v, origin: { type: originType, line: line.n, text: line.text }, by: "rules" });
  };

  let section: Section = "header";
  let name: string | null = null;
  let email: string | null = null;
  let headline: string | null = null;
  let projectCount = 0;

  lines.forEach((line, idx) => {
    const t = line.text;
    if (t.length < 40 && SECTION.test(t)) {
      section = sectionOf(t.replace(/:$/, ""));
      return;
    }
    const mail = t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/);
    if (mail && !email) email = mail[0];
    if (idx === 0 && /^[A-Z][a-z]+(?:\s+[A-Z][a-z.]+){1,3}$/.test(t)) {
      name = t;
      return;
    }
    if (section === "header" && !headline && idx > 0 && idx < 4 && !mail && t.length < 140 && !/\d{5,}|linkedin|github|http/i.test(t))
      headline = t;

    for (const inst of findInstitutes(t)) add("education", inst, line);
    if (section === "header" || section === "summary" || idx < 6)
      for (const c of CITIES) if (new RegExp(`\\b${c}\\b`, "i").test(t)) add("location", c === "Bangalore" ? "Bengaluru" : c === "Gurgaon" ? "Gurugram" : c, line);

    if (section === "experience" || section === "summary" || section === "header") {
      for (const c of findCompanies(t)) add("company", c, line);
      if (section === "experience") {
        const m = t.match(ROLE_AT);
        const cand = m?.[1]?.trim();
        if (cand && !NOT_COMPANY.test(cand.split(/\s+/)[0]) && !COMPANIES.includes(cand) && cand.length >= 3)
          add("company", cand, line);
        const role = t.match(/\b((?:software|backend|frontend|full[- ]?stack|ml|data|founding|platform)?\s*(?:engineer(?:ing)? intern|sde intern|engineer|developer|intern|researcher))\b/i);
        if (role && facts.filter((f) => f.kind === "role").length < 3) add("role", role[1].replace(/\s+/g, " "), line);
      }
    }

    for (const s of findSkills(t)) add("skill", s, line);

    if (section === "projects" && projectCount < 4 && /^[-•*]?\s*[A-Z]/.test(t) && t.length < 110) {
      const title = t.replace(/^[-•*]\s*/, "").split(/\s[–—-]\s|:\s/)[0];
      if (title.length >= 4 && title.length <= 60) {
        add("project", title, line);
        projectCount += 1;
      }
    }

    if (section === "interests") {
      for (const part of t.replace(/^[-•*]\s*/, "").split(/,|;|\/| and /)) {
        const p = part.trim();
        // "developer tools" is the sector "Developer tools": use the sector's name.
        const sector = Object.keys(SECTORS).find((k) => k.toLowerCase() === p.toLowerCase());
        if (p.length >= 2 && p.length <= 40) add("interest", sector ?? p, line);
      }
    }
    // Sector words anywhere ("interested in developer tools") count as interests.
    for (const [sector, words] of Object.entries(SECTORS)) {
      const re = new RegExp(`\\b(${[sector, ...words].map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\b`, "i");
      if ((section === "interests" || section === "summary" || /interest|passion|curious|excited|keen|looking/i.test(t)) && re.test(t))
        add("interest", sector, line);
    }
  });

  return { facts, name, email, headline };
}

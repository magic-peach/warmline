// Import the user's own LinkedIn data: the profile "Save to PDF" export, or the account data
// export (a ZIP with Positions.csv, Education.csv, Skills.csv, or those CSVs on their own).
// Facts merge into the existing list, deduplicated, each keeping the file and line it came from.
import { unzipSync, strFromU8 } from "fflate";
import { findInstitutes, findSkills } from "../knowledge";
import type { FactKind, UserFact } from "../types";
import { extractWithRules } from "./extract-rules";

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const key = (kind: FactKind, value: string) => `${kind}:${slug(findInstitutes(value)[0] ?? value)}`;

function fact(kind: FactKind, value: string, file: string, line: number, text: string): UserFact {
  return { id: `${kind}:${slug(value)}`, kind, value: value.trim(), origin: { type: "file", file, line, text: text.slice(0, 200) }, by: "rules" };
}

/** RFC 4180-ish CSV: quoted fields, doubled quotes, newlines inside quotes. Returns rows with their starting line. */
export function parseCsv(text: string): { line: number; cells: string[] }[] {
  const rows: { line: number; cells: string[] }[] = [];
  let cells: string[] = [];
  let cur = "";
  let q = false;
  let line = 1;
  let rowLine = 1;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (c === '"') q = false;
      else {
        if (c === "\n") line++;
        cur += c;
      }
    } else if (c === '"') q = true;
    else if (c === ",") {
      cells.push(cur);
      cur = "";
    }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      cells.push(cur);
      if (cells.some((x) => x.trim())) rows.push({ line: rowLine, cells });
      cells = [];
      cur = "";
      line++;
      rowLine = line;
    } else cur += c;
  }
  cells.push(cur);
  if (cells.some((x) => x.trim())) rows.push({ line: rowLine, cells });
  return rows;
}

/** Positions.csv, Education.csv or Skills.csv from LinkedIn's data export. Unknown files give nothing. */
export function fromLinkedInCsv(fileName: string, text: string): UserFact[] {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  // LinkedIn sometimes puts a "Notes:" preamble above the header row.
  const hi = rows.findIndex((r) => r.cells.some((c) => /^(Company Name|School Name|Name)$/.test(c.trim())));
  if (hi < 0) return [];
  const head = rows[hi].cells.map((c) => c.trim());
  const col = (name: string) => head.indexOf(name);
  const base = fileName.split("/").pop() ?? fileName;
  const out: UserFact[] = [];
  for (const r of rows.slice(hi + 1)) {
    const get = (name: string) => (col(name) >= 0 ? (r.cells[col(name)] ?? "").trim() : "");
    const raw = r.cells.join(", ");
    if (/^positions/i.test(base)) {
      if (get("Company Name")) out.push(fact("company", get("Company Name"), base, r.line, raw));
      if (get("Title")) out.push(fact("role", get("Title"), base, r.line, raw));
      for (const s of findSkills(get("Description"))) out.push(fact("skill", s, base, r.line, raw));
    } else if (/^education/i.test(base)) {
      const school = get("School Name");
      if (school) out.push(fact("education", findInstitutes(school)[0] ?? school, base, r.line, raw));
    } else if (/^skills/i.test(base)) {
      if (get("Name")) out.push(fact("skill", get("Name"), base, r.line, raw));
    }
  }
  return out;
}

export function fromLinkedInZip(fileName: string, bytes: Uint8Array): UserFact[] {
  const files = unzipSync(bytes, { filter: (f) => /(^|\/)(Positions|Education|Skills)\.csv$/i.test(f.name) });
  return Object.entries(files).flatMap(([name, data]) => fromLinkedInCsv(name, strFromU8(data)).map((f) => ({ ...f, origin: { ...f.origin, file: `${fileName} › ${name.split("/").pop()}` } as UserFact["origin"] })));
}

/**
 * LinkedIn's "Save to PDF" profile. The CV rules do most of it; LinkedIn also lists
 * "Top Skills" as one per line, which are taken as skills even if the CV rules don't know them.
 */
export function fromLinkedInPdf(fileName: string, text: string): UserFact[] {
  const lines = text.split(/\r?\n/);
  const facts = extractWithRules(text, "cv").facts.map((f) =>
    f.origin.type === "cv" ? { ...f, origin: { type: "file" as const, file: fileName, line: f.origin.line, text: f.origin.text } } : f,
  );
  const top = lines.findIndex((l) => /^\s*Top Skills\s*$/i.test(l));
  if (top >= 0)
    for (let i = top + 1; i < Math.min(lines.length, top + 8); i++) {
      const v = lines[i].trim();
      if (!v || /^(Languages|Certifications|Honors-Awards|Publications|Summary|Experience|Education)$/i.test(v) || v.length > 40) break;
      facts.push(fact("skill", v, fileName, i + 1, v));
    }
  return facts;
}

/** Facts not already in the list (same kind and value, schools compared by canonical name). */
export function mergeFacts(existing: UserFact[], incoming: UserFact[]): UserFact[] {
  const have = new Set(existing.map((f) => key(f.kind, f.value)));
  const ids = new Set(existing.map((f) => f.id));
  const out: UserFact[] = [];
  for (const f of incoming) {
    const k = key(f.kind, f.value);
    if (have.has(k)) continue;
    have.add(k);
    let id = f.id;
    for (let n = 2; ids.has(id); n++) id = `${f.id}-${n}`;
    ids.add(id);
    out.push({ ...f, id });
  }
  return out;
}

export async function importLinkedIn(file: File): Promise<UserFact[]> {
  const name = file.name;
  if (/\.zip$/i.test(name)) return fromLinkedInZip(name, new Uint8Array(await file.arrayBuffer()));
  if (/\.csv$/i.test(name)) return fromLinkedInCsv(name, await file.text());
  if (/\.pdf$/i.test(name) || file.type === "application/pdf") return fromLinkedInPdf(name, await (await import("./pdf")).pdfToText(file));
  throw new Error("Choose the LinkedIn profile PDF, the data-export ZIP, or Positions.csv / Education.csv / Skills.csv.");
}

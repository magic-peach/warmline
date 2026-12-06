"use client";
// Model-based CV extraction (Ollama or WebLLM), checked against the CV itself.
// The model must cite a line number for every fact; a fact whose value is not on that
// line (allowing for the canonical school/company names) is dropped. Rules fill the gaps.
import { z } from "zod";
import { complete, parseJsonLoose, type Tier } from "../ai";
import { findCompanies, findInstitutes, findSkills } from "../knowledge";
import type { FactKind, UserFact } from "../types";
import { extractWithRules, toLines, type RulesResult } from "./extract-rules";

const Kinds = ["education", "company", "skill", "interest", "location", "role", "project"] as const;
const Out = z.object({
  facts: z
    .array(z.object({ kind: z.enum(Kinds), value: z.string().min(1).max(80), line: z.number().int().positive() }))
    .max(60),
});

const SYSTEM = `You extract facts from a CV. Reply with JSON only: {"facts":[{"kind":..., "value":..., "line":...}]}.
kind is one of: education (school or university), company (an employer), skill (a tool, language or technique), interest (a field the person wants to work in), location (a city), role (a job title they held), project (a named project they built).
value is copied from the CV, shortest clear form (e.g. "IIT Bombay", "Razorpay", "PostgreSQL").
line is the number of the CV line the value appears on. Never add anything that is not written in the CV.`;

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** True when `value` is really on `line` (directly, or as a canonical name found there). */
export function valueOnLine(kind: FactKind, value: string, line: string): boolean {
  const l = line.toLowerCase();
  const v = value.toLowerCase();
  if (l.includes(v)) return true;
  if (kind === "education") return findInstitutes(line).some((x) => x.toLowerCase() === v);
  if (kind === "company") return findCompanies(line).some((x) => x.toLowerCase() === v);
  if (kind === "skill") return findSkills(line).some((x) => x.toLowerCase() === v);
  return false;
}

export async function extractWithModel(
  text: string,
  originType: "cv" | "demo",
): Promise<{ result: RulesResult; by: Tier; dropped: number }> {
  const rules = extractWithRules(text, originType);
  const lines = toLines(text);
  const numbered = lines.map((l) => `${l.n}: ${l.text}`).join("\n").slice(0, 16000);
  const reply = await complete({ system: SYSTEM, prompt: `CV:\n${numbered}`, json: true, temperature: 0 });
  if (!reply) return { result: rules, by: "rules", dropped: 0 };
  const parsed = Out.safeParse(parseJsonLoose(reply.text));
  if (!parsed.success) return { result: rules, by: "rules", dropped: 0 };

  const byLine = new Map(lines.map((l) => [l.n, l.text]));
  const facts: UserFact[] = [...rules.facts];
  let dropped = 0;
  for (const f of parsed.data.facts) {
    const lineText = byLine.get(f.line);
    if (!lineText || !valueOnLine(f.kind, f.value, lineText)) {
      dropped += 1;
      continue;
    }
    const id = `${f.kind}:${slug(f.value)}`;
    if (facts.some((x) => x.id === id || (x.kind === f.kind && x.value.toLowerCase() === f.value.toLowerCase()))) continue;
    facts.push({ id, kind: f.kind, value: f.value.trim(), origin: { type: originType, line: f.line, text: lineText }, by: reply.by === "webllm" ? "webllm" : "ollama" });
  }
  return { result: { ...rules, facts }, by: reply.by, dropped };
}

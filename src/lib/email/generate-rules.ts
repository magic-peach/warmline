// Template-based drafting: the tier that always works. Sentences are assembled from the
// strongest shared-fact reasons, and each one cites the facts it uses.
import type { Ranked, Reason } from "../match/score";
import type { Draft, DraftSentence, Profile, Tone, UserFact } from "../types";
import { firstName, type FactBook } from "./factbook";

const lowerFirst = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);
const trimDot = (s: string) => s.replace(/[.\s]+$/, "");

/** "Acme (observability for LLM apps)", or just "Acme" when the one-liner isn't usable. */
const named = (name: string, oneLiner: string) => {
  const p = pitch(name, oneLiner);
  return p ? `${name} (${p})` : name;
};

/**
 * A startup's one-liner, cleaned for use mid-sentence: drops a leading "Name - ", cut-off
 * text ("…"), stray spaces; keeps acronyms and brand capitals. Empty if nothing usable is left.
 */
export function pitch(name: string, oneLiner: string): string {
  let s = oneLiner.replace(/\s+/g, " ").trim();
  s = s.replace(new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*[-–—:]\\s*`, "i"), "");
  if (/(…|\.\.\.)$/.test(s)) {
    const cut = s.replace(/(…|\.\.\.)$/, "");
    const stop = Math.max(cut.lastIndexOf(","), cut.lastIndexOf(";"));
    s = stop > 15 ? cut.slice(0, stop) : "";
  }
  s = trimDot(s);
  if (!s || s.toLowerCase().startsWith(name.toLowerCase())) return s ? s : "";
  const first = s.split(" ")[0];
  // Lowercase an ordinary first word ("Affordable"), never "AI", "AppX" or "India".
  return /^[A-Z][a-z]+$/.test(first) && !/^(India|Indian|Bharat)/.test(first) ? lowerFirst(s) : s;
}

function factId(_book: FactBook, uf: UserFact): string {
  return `you:${uf.id}`;
}

function theirId(book: FactBook, value: string, prefix: string): string | null {
  for (const [id, f] of book) if (id.startsWith(prefix) && f.value === value) return id;
  return null;
}

/** Stable small hash so each founder gets its own (but repeatable) choice of wording. */
export function pick<T>(key: string, options: T[], variant = 0): T {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return options[(h + variant) % options.length];
}

const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9+#.]{2,}/g) ?? []);
const STOP = new Set(["the", "and", "for", "with", "using", "your", "our", "that", "from", "into", "over", "built", "small", "an", "of", "to", "in", "on", "by", "is", "a"]);
/** Words that tie a CV project to a sector even when the startup uses other words. */
const SECTOR_HINTS: Record<string, string[]> = {
  ai: ["ai", "llm", "llms", "rag", "ml", "agent", "agents", "gpt", "model", "models", "genai"],
  dev: ["cli", "sdk", "api", "developer", "developers", "open-source", "operator", "kubernetes", "devops", "debugging", "tooling"],
  infra: ["kubernetes", "operator", "kafka", "infrastructure", "observability", "metrics", "prometheus", "cloud", "database"],
  fin: ["upi", "payments", "ledger", "fintech", "statements", "banking", "reconciles"],
};

/** "Askdocs - a RAG assistant over college notes using LLMs" -> "a RAG assistant over college notes using LLMs" (words kept from the CV line). */
export function projectBlurb(p: UserFact): string {
  if (p.origin.type === "form") return "";
  const line = p.origin.text;
  const rest = line.slice(line.indexOf(p.value) + p.value.length).replace(/^\s*[-–—:|,]\s*/, "").trim();
  if (!rest || rest === line) return "";
  const ws = rest.replace(/[.;]+$/, "").split(/\s+/);
  if (ws.length <= 14) return ws.join(" ");
  const cut = ws.slice(0, 14).join(" ");
  return cut.replace(/\s+(using|with|in|and|for|over|on)$/i, "");
}

/** The user's project that overlaps most with what the startup does, or null. */
export function bestProject(facts: UserFact[], item: Ranked): { fact: UserFact; blurb: string; overlap: number } | null {
  const s = item.startup;
  const them = words(`${s.one_liner} ${s.description} ${s.sector_tags.join(" ")} ${s.tech_hints.map((t) => t.value).join(" ")}`);
  const themSectors = Object.entries(SECTOR_HINTS).filter(([, ws]) => ws.some((w) => them.has(w))).map(([k]) => k);
  let best: { fact: UserFact; blurb: string; overlap: number } | null = null;
  for (const f of facts.filter((x) => x.kind === "project")) {
    const blurb = projectBlurb(f);
    const mine = words(`${f.value} ${blurb}`);
    let overlap = [...mine].filter((w) => !STOP.has(w) && them.has(w)).length * 2;
    for (const k of themSectors) if (SECTOR_HINTS[k].some((w) => mine.has(w))) overlap += 3;
    if (!best || overlap > best.overlap) best = { fact: f, blurb, overlap };
  }
  return best;
}

/** The shared-fact opening. College and company together make one sentence. */
function opening(item: Ranked, book: FactBook, key: string, variant: number): DraftSentence | null {
  const s = item.startup;
  const col = item.reasons.find((r) => r.signal === "same_college");
  const co = item.reasons.find((r) => r.signal === "same_company");
  const colId = col ? theirId(book, col.theirFacts[0].value, "them:edu:") : null;
  const coId = co ? theirId(book, co.theirFacts[0].value, "them:co:") : null;
  const you = [...(col?.userFacts ?? []), ...(co?.userFacts ?? [])].map((u) => factId(book, u));
  if (col && co) {
    return {
      text: pick(key, [
        `We have two things in common: we both studied at ${col.userFacts[0].value}, and I worked at ${co.theirFacts[0].value} too.`,
        `I saw on your ${s.batch ? "YC profile" : "company's site"} that you studied at ${col.theirFacts[0].value} and worked at ${co.theirFacts[0].value}; so did I.`,
      ], variant),
      factIds: [...you, ...(colId ? [colId] : []), ...(coId ? [coId] : [])],
    };
  }
  if (col) {
    const mine = col.userFacts[0].value;
    return {
      text: pick(key, [
        `Like you, I studied at ${mine}, so ${s.name} caught my eye${s.batch ? " on YC" : ""}.`,
        s.batch ? `I'm a fellow ${mine} student, and your YC profile is how I found ${s.name}.` : `I'm a fellow ${mine} student, which made ${s.name} stand out to me.`,
        `Your ${s.batch ? "YC profile" : "company's site"} says you studied at ${col.theirFacts[0].value}, which is my college too.`,
      ], variant),
      factIds: [...you, ...(colId ? [colId] : []), "them:startup"],
    };
  }
  if (co) {
    return {
      text: pick(key, [`We have ${co.theirFacts[0].value} in common: I worked there too.`, `I noticed you were at ${co.theirFacts[0].value}; I worked there as well.`], variant),
      factIds: [...you, ...(coId ? [coId] : [])],
    };
  }
  return null;
}

/** One sentence that ties the user's closest project to what the startup builds. */
function bridge(item: Ranked, facts: UserFact[], book: FactBook, key: string, variant: number): DraftSentence | null {
  const bp = bestProject(facts, item);
  // Needs a real tie (a shared word or sector), not just any project.
  if (!bp || bp.overlap < 3 || !bp.blurb) return null;
  const s = item.startup;
  const area = item.reasons.find((r) => r.signal === "sector")?.theirFacts[0]?.value.split(", ")[0];
  const tagId = area ? theirId(book, area, "them:tag:") : null;
  const ids = [`you:${bp.fact.id}`, "them:startup", "them:oneliner", ...(tagId ? [tagId] : [])];
  const p = bp.fact.value;
  const options = [
    `My closest project to ${s.name}'s work is ${p}, ${bp.blurb}.`,
    area ? `I built ${p}, ${bp.blurb}, which is close to the ${area} work ${s.name} does.` : null,
    area ? `${area} is what I like building most; one of my projects, ${p}, is ${bp.blurb}.` : null,
  ].filter((x): x is string => Boolean(x));
  return { text: pick(key, options, variant), factIds: ids };
}

/** One sentence per remaining reason, worded for the tone; variant picks an alternative wording. */
function hookFor(r: Reason, item: Ranked, book: FactBook, tone: Tone, variant: number, facts: UserFact[]): DraftSentence | null {
  const s = item.startup;
  const you = r.userFacts.map((u) => factId(book, u));
  switch (r.signal) {
    case "shared_stack": {
      const ids = r.theirFacts.map((t) => theirId(book, t.value, "them:tech:")).filter((x): x is string => Boolean(x));
      const names = r.theirFacts.map((t) => t.value).join(", ");
      // Name a project that used the tool if there is one, so the claim is concrete and true.
      const proj = facts.find((f) => f.kind === "project" && f.origin.type !== "form" && r.theirFacts.some((t) => f.origin.type !== "form" && f.origin.text.includes(t.value)));
      if (proj) return { text: `${s.name} builds with ${names}, which is what I used for ${proj.value}.`, factIds: [...you, ...ids, `you:${proj.id}`, "them:startup"] };
      return { text: pick(item.founder.id, [`${s.name} builds with ${names}, which is on my CV too.`, `I work in ${names}, the same tools ${s.name} builds with.`], variant), factIds: [...you, ...ids, "them:startup"] };
    }
    case "sector": {
      const area = r.theirFacts[0].value.split(", ")[0];
      const tagId = theirId(book, area, "them:tag:");
      const opts =
        tone === "formal"
          ? [`I am looking to work in ${area}, and ${named(s.name, s.one_liner)} is the kind of team I hope to join.`]
          : [
              `${named(s.name, s.one_liner)} is exactly the kind of ${area} work I want to do.`,
              `I want to work in ${area}, and what ${named(s.name, s.one_liner)} is building is the kind of problem I'd love to take on.`,
            ];
      return { text: pick(item.founder.id, opts, variant), factIds: [...you, "them:startup", "them:oneliner", ...(tagId ? [tagId] : [])] };
    }
    case "location":
      return { text: `I'm based in ${s.city} too.`, factIds: [...you, "them:city"] };
    default:
      return null;
  }
}

function aboutMe(profile: Profile, facts: UserFact[], variant: number): DraftSentence | null {
  const project = facts.find((f) => f.kind === "project");
  // Only pair a role with a company named on the same CV line, so the sentence is true.
  const sameLine = (a: UserFact, b: UserFact) => "line" in a.origin && "line" in b.origin && a.origin.line === b.origin.line;
  const roles = facts.filter((f) => f.kind === "role");
  const companies = facts.filter((f) => f.kind === "company");
  const pair = roles.flatMap((r) => companies.filter((c) => sameLine(r, c)).map((c) => [r, c] as const))[0];
  const role = pair?.[0];
  const company = pair?.[1];
  const opts: DraftSentence[] = [];
  if (role && company)
    opts.push({ text: `Most recently I was ${/^[aeiou]/i.test(role.value) ? "an" : "a"} ${role.value} at ${company.value}.`, factIds: [`you:${role.id}`, `you:${company.id}`] });
  if (project) {
    const b = projectBlurb(project);
    opts.push({ text: b ? `Most recently I built ${project.value}, ${b}.` : `Most recently I built ${project.value}.`, factIds: [`you:${project.id}`] });
  }
  if (profile.headline) opts.push({ text: `A bit about me: ${lowerFirst(trimDot(profile.headline))}.`, factIds: ["you:headline"] });
  if (!opts.length) return null;
  return opts[variant % opts.length];
}

function ask(item: Ranked, book: FactBook, tone: Tone): DraftSentence {
  const roleEntry = [...book.entries()].find(([id, f]) => id.startsWith("them:role:") && /engineer|developer|intern|sde/i.test(f.value));
  const role = roleEntry?.[1].value;
  const ids = roleEntry ? [roleEntry[0]] : [];
  const s = item.startup.name;
  if (tone === "direct")
    return { text: role ? `Could we talk for 15 minutes about the ${role} role?` : `Could we talk for 15 minutes about engineering roles at ${s}?`, factIds: [...ids, "them:startup"] };
  if (tone === "formal")
    return { text: role ? `Would you be open to a short call about the ${role} position at ${s}?` : `Would you be open to a short call about engineering opportunities at ${s}?`, factIds: [...ids, "them:startup"] };
  return { text: role ? `Would you be open to a 15-minute chat about the ${role} role?` : `Would you be open to a 15-minute chat about how I could help at ${s}?`, factIds: [...ids, "them:startup"] };
}

export function greeting(founderName: string, tone: Tone): DraftSentence {
  const fn = firstName(founderName);
  return { text: tone === "formal" ? `Dear ${fn},` : `Hi ${fn},`, factIds: ["them:name"] };
}

export function signoff(profile: Profile, tone: Tone): DraftSentence {
  const word = tone === "formal" ? "Best regards," : tone === "direct" ? "Thanks," : "Thanks so much,";
  return { text: `${word} ${profile.name || "[your name]"}`, factIds: profile.name ? ["you:name"] : [] };
}

export function subjectOptions(item: Ranked): string[] {
  const s = item.startup.name;
  const opts: string[] = [];
  for (const r of item.reasons) {
    if (r.signal === "same_college") opts.push(`${r.userFacts[0].value} student, interested in ${s}`);
    if (r.signal === "same_company") opts.push(`Fellow ${r.theirFacts[0].value} alum, curious about ${s}`);
    if (r.signal === "shared_stack") opts.push(`${r.theirFacts[0].value} engineer interested in ${s}`);
  }
  opts.push(`Engineering at ${s}`, `Quick question about ${s}`);
  return [...new Set(opts)].slice(0, 3);
}

export function draftWithRules(item: Ranked, profile: Profile, facts: UserFact[], book: FactBook, tone: Tone, variant = 0): Omit<Draft, "id" | "approved" | "updatedAt"> {
  const key = item.founder.id;
  const sentences: DraftSentence[] = [greeting(item.founder.name, tone)];
  const body: DraftSentence[] = [];
  const open = opening(item, book, key, variant);
  if (open) body.push(open);
  const br = bridge(item, facts, book, key, variant);
  if (br) body.push(br);
  // Fill up to two hook sentences from the remaining reasons (sector, stack, city).
  for (const [i, r] of item.reasons.entries()) {
    if (body.length >= 2) break;
    if (r.signal === "same_college" || r.signal === "same_company") continue;
    if (r.signal === "sector" && br) continue; // the bridge already covers the sector
    const h = hookFor(r, item, book, tone, variant + i, facts);
    if (h) body.push(h);
  }
  if (body.length === 0) {
    const what = pitch(item.startup.name, item.startup.one_liner);
    body.push({ text: what ? `I came across ${item.startup.name}${item.startup.batch ? " on YC" : ""}: ${what}.` : `I came across ${item.startup.name}${item.startup.batch ? " on YC" : ""} and liked what you're building.`, factIds: ["them:startup", "them:oneliner"] });
  }
  if (!br) {
    const me = aboutMe(profile, facts, variant);
    if (me) body.push(me);
  }
  sentences.push(...body.slice(0, 3));
  sentences.push(ask(item, book, tone));
  sentences.push(signoff(profile, tone));
  const subjects = subjectOptions(item);
  const fn = firstName(item.founder.name);
  return {
    founderId: item.founder.id,
    startupId: item.startup.id,
    subject: subjects[0],
    subjectOptions: subjects,
    sentences,
    tone,
    followUps: [
      {
        day: 4,
        subject: `Re: ${subjects[0]}`,
        body: `Hi ${fn}, following up on my note from earlier this week. If a call is hard to fit in, I'm happy to answer a couple of questions over email instead. Thanks, ${profile.name || "[your name]"}`,
      },
      {
        day: 9,
        subject: `Re: ${subjects[0]}`,
        body: `Hi ${fn}, last note from me on this. If now isn't the right time for ${item.startup.name}, no problem at all. Good luck with what you're building. ${profile.name || "[your name]"}`,
      },
    ],
    generatedBy: "rules",
  };
}

/** A different wording for one sentence, keeping its facts. */
export function rewordSentence(index: number, item: Ranked, profile: Profile, facts: UserFact[], book: FactBook, tone: Tone, attempt: number): DraftSentence | null {
  const alt = draftWithRules(item, profile, facts, book, tone, attempt + 1);
  return alt.sentences[index] ?? null;
}

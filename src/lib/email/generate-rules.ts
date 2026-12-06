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

function factId(book: FactBook, uf: UserFact): string {
  return `you:${uf.id}`;
}

function theirId(book: FactBook, value: string, prefix: string): string | null {
  for (const [id, f] of book) if (id.startsWith(prefix) && f.value === value) return id;
  return null;
}

/** One sentence per reason, worded for the tone; variant picks an alternative wording. */
function hookFor(r: Reason, item: Ranked, book: FactBook, tone: Tone, variant: number): DraftSentence | null {
  const s = item.startup;
  const fn = firstName(item.founder.name);
  const you = r.userFacts.map((u) => factId(book, u));
  switch (r.signal) {
    case "same_college": {
      const t = r.theirFacts[0];
      const id = theirId(book, t.value, "them:edu:");
      const opts = [
        `Like you, I studied at ${r.userFacts[0].value}, so ${s.name} caught my eye.`,
        `I saw on your YC profile that you studied at ${t.value}; I'm from ${r.userFacts[0].value} too.`,
        `As a fellow ${r.userFacts[0].value} student, I was glad to find ${s.name} on YC.`,
      ];
      return { text: opts[variant % opts.length], factIds: [...you, ...(id ? [id] : []), "them:startup"] };
    }
    case "same_company": {
      const t = r.theirFacts[0];
      const id = theirId(book, t.value, "them:co:");
      const opts = [
        `We have ${t.value} in common: I worked there too.`,
        `I noticed you were at ${t.value}; I worked there as well.`,
      ];
      return { text: opts[variant % opts.length], factIds: [...you, ...(id ? [id] : [])] };
    }
    case "shared_stack": {
      const ids = r.theirFacts.map((t) => theirId(book, t.value, "them:tech:")).filter((x): x is string => Boolean(x));
      const names = r.theirFacts.map((t) => t.value).join(", ");
      const opts = [
        `${s.name} uses ${names}, which I work with every day.`,
        `I work in ${names}, the same tools ${s.name} builds with.`,
      ];
      return { text: opts[variant % opts.length], factIds: [...you, ...ids, "them:startup"] };
    }
    case "sector": {
      const opts =
        tone === "formal"
          ? [`I am looking to work in ${r.theirFacts[0].value.split(", ")[0]}, and ${named(s.name, s.one_liner)} is the kind of team I hope to join.`]
          : [
              `${named(s.name, s.one_liner)} is exactly the kind of ${r.theirFacts[0].value.split(", ")[0]} work I want to do.`,
              `I want to work in ${r.theirFacts[0].value.split(", ")[0]}, and what ${named(s.name, s.one_liner)} is building is the kind of problem I'd love to take on.`,
            ];
      const tagId = theirId(book, r.theirFacts[0].value.split(", ")[0], "them:tag:");
      return { text: opts[variant % opts.length], factIds: [...you, "them:startup", "them:oneliner", ...(tagId ? [tagId] : [])] };
    }
    case "location": {
      return { text: `I'm based in ${s.city} too.`, factIds: [...you, "them:city"] };
    }
    default:
      void fn;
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
  if (project) opts.push({ text: `Most recently I built ${project.value}.`, factIds: [`you:${project.id}`] });
  if (role && company)
    opts.push({ text: `I've worked as ${/^[aeiou]/i.test(role.value) ? "an" : "a"} ${role.value.toLowerCase()} at ${company.value}.`, factIds: [`you:${role.id}`, `you:${company.id}`] });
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
  const sentences: DraftSentence[] = [greeting(item.founder.name, tone)];
  const hooks = item.reasons.map((r, i) => hookFor(r, item, book, tone, variant + i)).filter((x): x is DraftSentence => Boolean(x));
  if (hooks.length === 0)
    hooks.push({ text: pitch(item.startup.name, item.startup.one_liner) ? `I came across ${item.startup.name} on YC: ${pitch(item.startup.name, item.startup.one_liner)}.` : `I came across ${item.startup.name} on YC and liked what you're building.`, factIds: ["them:startup", "them:oneliner"] });
  sentences.push(...hooks.slice(0, 2));
  const me = aboutMe(profile, facts, variant);
  if (me) sentences.push(me);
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

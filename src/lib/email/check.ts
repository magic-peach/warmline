// The truthfulness guard. A sentence is supported when every specific thing it says
// (names, numbers, places, schools, companies, tools) appears in a fact it cites.
// First-person claims ("I built…") need a fact about the user; claims about the startup
// need a fact about them. The checker never rewrites text: it flags, and the user edits.
import { SPAM_PHRASES } from "../knowledge";
import type { DraftSentence } from "../types";
import type { FactBook } from "./factbook";

export const MAX_WORDS = 120;

const ALWAYS_OK = new Set(
  [
    "i", "i'm", "i've", "i'd", "i'll", "hi", "hello", "hey", "dear", "thanks", "thank", "best", "regards",
    "cheers", "warmly", "sincerely", "would", "could", "happy", "looking", "if", "no", "yes", "and", "but",
    "also", "since", "while", "your", "you", "we", "our", "my", "the", "a", "an", "it", "this", "that",
    "monday", "tuesday", "wednesday", "thursday", "friday", "next", "week", "p.s", "ps", "quick", "question",
    "following", "just", "re", "still", "either", "way", "whenever", "totally", "understand", "fair",
    "in", "on", "at", "for", "as", "like", "with", "after", "before", "when", "what", "how", "why",
    "sorry", "great", "good", "glad", "keen", "excited", "curious", "one", "two", "three", "15", "20",
    "minutes", "minute", "call", "chat", "coffee", "remote", "india", "engineering", "engineer",
    // Generic role and startup vocabulary: capitalised in emails, but not claims about anyone.
    "founder", "founders", "co-founder", "cofounder", "ceo", "cto", "team", "teams", "startup", "startups",
    "intern", "internship", "role", "roles", "position", "product", "products", "backend", "frontend",
    "full-stack", "software", "developer", "developers", "sde", "opportunity", "opportunities", "founding",
    "hiring", "work", "building", "projects", "project", "love", "hope", "best,", "kind", "warm", "regards,",
  ].map((w) => w.toLowerCase()),
);

const FIRST_PERSON_CLAIM =
  /\b(I|I've|I have|I'm|I am)\s+(?:also\s+|recently\s+|just\s+)?(built|build|building|worked|working|interned|studied|study|studying|led|shipped|won|published|created|founded|graduated|contributed|wrote|maintain|maintained|ran|run|developed|designed|deployed|scaled)\b(?!['’]t)/i;
const THEM_CLAIM =
  /\b(you|your team|you've|you're)\s+(?:just\s+|recently\s+)?(raised|grew|launched|built|are hiring|hired|scaled|shipped|announced|won|closed)\b(?!['’]t)/i;

export type SentenceCheck = {
  index: number;
  ok: boolean;
  unsupported: string[];
  problems: string[];
  /** Facts the sentence didn't cite but that back one of its words. */
  autoCited: string[];
};

export type DraftCheck = {
  words: number;
  sentences: SentenceCheck[];
  spam: string[];
  personalised: boolean;
  hasAsk: boolean;
  overLimit: boolean;
  score: number; // 0..100
  issues: string[];
};

/** Tokens that make a specific claim: capitalised words (not sentence-initial), acronyms, numbers. */
export function claimTokens(text: string): string[] {
  // Words right after ":", ";", a dash, "(" or a quote start a clause, so their capital isn't a claim.
  const clauseStarts = new Set<number>();
  for (const m of text.matchAll(/(?:^|[:;—–(“"]\s*|\s[-–]\s+)([A-Za-z])/g)) clauseStarts.add(m.index! + m[0].length - 1);
  const words = [...text.matchAll(/[A-Za-z0-9][A-Za-z0-9.+#'’&-]*/g)];
  const out: string[] = [];
  words.forEach((m, i) => {
    const w = m[0];
    const startsClause = clauseStarts.has(m.index!);
    // "DrDroid's" is a claim about DrDroid.
    const clean = w.replace(/[.'’]+$/, "").replace(/’/g, "'").replace(/'s$/i, "");
    if (!clean) return;
    const isNumber = /\d/.test(clean);
    const isAcronym = /^[A-Z]{2,}[A-Za-z]*$/.test(clean);
    // The first word is a claim too ("Rahul suggested I write") unless it's an ordinary opener.
    const opener = (i === 0 || startsClause) && (SENTENCE_STARTERS.has(clean.toLowerCase()) || /^[A-Z][a-z]+(ing|ly|ed)$/.test(clean));
    const isCapital = /^[A-Z]/.test(clean) && !opener && !(i === 0 && ALWAYS_OK.has(clean.toLowerCase()));
    if (isNumber || isAcronym || isCapital) out.push(clean);
  });
  return out;
}

const SENTENCE_STARTERS = new Set(
  ("i i'm i've i'd i'll we we're your you you're my our the this that these those they they're their its it's he she his her would could can may might do does did are is was were " +
    "as like since while thanks thank hi hello hey dear most one it it's if when what how why after before happy glad congrats congratulations " +
    "following just also having being given recently lately currently any quick last hope looking mid there here so but and or " +
    "both because though although either neither each every all some many much more great good really very not no yes please let " +
    "would've i'm, closest my, interested keen excited curious especially particularly finally first second next then still once over")
    .split(/\s+/),
);

const lc = (s: string) => s.toLowerCase().replace(/’/g, "'");

export function checkSentence(s: DraftSentence, index: number, book: FactBook, names: string[]): SentenceCheck {
  const cited = s.factIds.map((id) => book.get(id)).filter((f): f is NonNullable<typeof f> => Boolean(f));
  const problems: string[] = [];
  const missing = s.factIds.filter((id) => !book.has(id));
  if (missing.length) problems.push(`cites facts that don't exist: ${missing.join(", ")}`);

  const text = (f: { value: string; evidence?: string }) => lc(`${f.value} ${f.evidence ?? ""}`);
  const haystack = cited.map(text).join(" | ");
  const nameOk = names.map(lc);
  // A token the sentence didn't cite a fact for is still fine if some fact in the book has
  // it (models often forget to cite): that fact is added as support. Anything else is flagged.
  const autoCited: string[] = [];
  const unsupported = claimTokens(s.text).filter((t) => {
    const w = lc(t);
    if (ALWAYS_OK.has(w) || /^\d{1,2}-minute$/.test(w)) return false;
    if (nameOk.some((n) => n === w || n.split(/\s+/).includes(w))) return false;
    // Restating a cited fact in another form counts: "LLMs" for "LLM", "Kubernetes-based" for "Kubernetes".
    const stem = w.replace(/-(based|powered|driven|native|first)$/, "").replace(/(?<=[a-z]{3})(es|s)$/, "");
    if (haystack.includes(w) || haystack.includes(stem)) return false;
    const word = new RegExp(`(^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`);
    // Only short canonical values (a school, a company, a tag, a skill), never whole CV lines,
    // so a word like "series" in "time-series workloads" can't vouch for "Series B".
    // Numbers (years, counts, money) may only come from the side the sentence talks about:
    // "I ... mid-2026" from your own facts, never from their YC batch year.
    const side = /\b(I|I'm|I've|my|me)\b/.test(s.text) ? "you" : /\b(you|your)\b/i.test(s.text) ? "them" : null;
    const other = /\d/.test(w)
      ? side
        ? [...book.values()].find((f) => f.side === side && word.test(lc(f.value)))
        : undefined
      : [...book.values()].find((f) => f.value.split(/\s+/).length <= 4 && word.test(lc(f.value)));
    if (other) {
      if (!autoCited.includes(other.id)) autoCited.push(other.id);
      return false;
    }
    return true;
  });
  if (unsupported.length) problems.push(`no fact says: ${unsupported.join(", ")}`);
  const support = [...cited, ...autoCited.map((id) => book.get(id)!)];

  if (FIRST_PERSON_CLAIM.test(s.text) && !support.some((f) => f.side === "you"))
    problems.push("says something about you without citing a fact from your CV or profile");
  if (THEM_CLAIM.test(s.text) && !support.some((f) => f.side === "them"))
    problems.push("says something about them without citing a public fact");

  // "I built X for you": only allowed when the user ticked "I built this" and added a link,
  // which puts a you:built:* fact in the book. Citing a CV project isn't enough.
  if (builtForThem(s.text, names) && !support.some((f) => f.id.startsWith("you:built:")))
    problems.push("says you built something for them; tick 'I built this' and add a link first");

  return { index, ok: problems.length === 0, unsupported, problems, autoCited };
}

const BUILD_VERB = /\b(built|build|made|created|prototyped|put together|hacked together|shipped|wrote|coded|mocked up)\b/i;
export function builtForThem(text: string, names: string[]): boolean {
  if (!BUILD_VERB.test(text)) return false;
  const after = text.slice(text.search(BUILD_VERB));
  const them = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  const re = new RegExp(`\\b(for (you|your)|of your|around your|against your|on top of|using your|with your|to your${them ? `|for (${them})|(${them})['’]s` : ""})\\b`, "i");
  return re.test(after);
}

export function wordCount(text: string): number {
  return (text.match(/\S+/g) ?? []).length;
}

export function checkDraft(
  sentences: DraftSentence[],
  book: FactBook,
  opts: { founderName: string; startupName: string; userName: string },
): DraftCheck {
  const names = [opts.founderName, opts.startupName, opts.userName].filter(Boolean);
  const body = sentences.map((s) => s.text).join(" ");
  const words = wordCount(body);
  const checks = sentences.map((s, i) => checkSentence(s, i, book, names));
  const lower = lc(body);
  const spam = SPAM_PHRASES.filter((p) => lower.includes(p));
  const first = lc(opts.founderName.split(/\s+/)[0] ?? "");
  const mentionsThem = (first && lower.includes(first)) || lower.includes(lc(opts.startupName));
  const sharedFact = sentences.some((s) => s.factIds.some((id) => id.startsWith("you:") && id !== "you:name") && s.factIds.some((id) => id.startsWith("them:") && id !== "them:name"));
  const personalised = Boolean(mentionsThem && sharedFact);
  const asks = (body.match(/\?/g) ?? []).length;
  const hasAsk = asks >= 1;

  const issues: string[] = [];
  const bad = checks.filter((c) => !c.ok).length;
  if (bad) issues.push(`${bad} sentence${bad > 1 ? "s" : ""} not backed by a fact`);
  if (words > MAX_WORDS) issues.push(`${words} words; keep it under ${MAX_WORDS}`);
  if (spam.length) issues.push(`sounds like spam: ${spam.map((p) => `"${p}"`).join(", ")}`);
  if (!personalised) issues.push("no sentence connects a fact about you with a fact about them");
  if (!hasAsk) issues.push("no clear ask (a question they can answer)");
  if (asks > 2) issues.push("more than one ask");

  let score = 100 - 25 * bad - (words > MAX_WORDS ? 15 : 0) - 10 * spam.length - (personalised ? 0 : 20) - (hasAsk ? 0 : 10) - (asks > 2 ? 5 : 0);
  score = Math.max(0, Math.min(100, score));
  return { words, sentences: checks, spam, personalised, hasAsk, overLimit: words > MAX_WORDS, score, issues };
}

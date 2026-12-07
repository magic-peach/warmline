// Pitch coach: concrete, fact-backed suggestions for one draft. Every tip pairs one fact
// about the user with one fact about the founder or startup, carries a ready sentence that
// cites both, and is shown only if that sentence passes the same checker as any draft.
import { checkSentence } from "./email/check";
import type { BookFact, FactBook } from "./email/factbook";
import { bestProject } from "./email/generate-rules";
import type { Ranked } from "./match/score";
import type { DraftSentence, UserFact } from "./types";

export type Tip = { id: string; title: string; why: string; you: BookFact; them: BookFact; sentence: DraftSentence };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9+#]+/g, " ").trim();
const has = (hay: string, needle: string) => ` ${norm(hay)} `.includes(` ${norm(needle)} `);

function themFacts(book: FactBook, prefix: string): BookFact[] {
  return [...book.values()].filter((f) => f.id.startsWith(prefix));
}

export function coachTips(item: Ranked, facts: UserFact[], book: FactBook, draft: DraftSentence[], names: string[]): Tip[] {
  const s = item.startup;
  const cited = new Set(draft.flatMap((d) => d.factIds));
  const body = draft.map((d) => d.text).join(" ");
  const you = (f: UserFact) => book.get(`you:${f.id}`);
  const out: Tip[] = [];
  const add = (id: string, title: string, why: string, y: BookFact | undefined, t: BookFact | undefined, text: string) => {
    // Skip a fact about you the draft already uses, and never repeat a pairing.
    if (!y || !t || cited.has(y.id) || out.some((o) => o.them.id === t.id || o.you.id === y.id)) return;
    const sentence = { text, factIds: [y.id, t.id, "them:startup"] };
    if (!checkSentence(sentence, 0, book, names).ok) return;
    out.push({ id, title, why, you: y, them: t, sentence });
  };

  // 1. Shared school or company that the draft doesn't use yet.
  for (const r of item.reasons) {
    const u = r.userFacts[0];
    const th = r.theirFacts[0];
    if (!u || !th) continue;
    if (r.signal === "same_college") {
      const t = themFacts(book, "them:edu:").find((f) => f.value === th.value);
      add("college", "Lead with the college you share", "A shared college is the strongest reason a stranger opens an email.", you(u), t, `We both studied at ${u.value}, which is how I came across ${s.name}.`);
    }
    if (r.signal === "same_company") {
      const t = themFacts(book, "them:co:").find((f) => f.value === th.value);
      add("company", `Mention ${th.value}`, "You both worked there; it gives them a quick way to place you.", you(u), t, `I saw you were at ${th.value}; I worked there too.`);
    }
  }

  // 0. Something the user built for them (ticked, with a link): the strongest tip there is.
  for (const b of [...book.values()].filter((f) => f.id.startsWith("you:built:"))) {
    const link = b.url ?? "";
    const hook = b.value.replace(/\s*\(https?:\/\/[^)]+\)$/, "");
    add(`built-${b.id}`, "Show what you built for them", "You marked it built and added a link; this is the most concrete thing you can send.", b, book.get("them:oneliner"), `${hook}; here it is: ${link}`);
  }

  // 1b. A school or company found in a profile the user pasted.
  for (const pf of themFacts(book, "them:paste:")) {
    const kind = /school/.test(pf.label) ? "education" : /company/.test(pf.label) ? "company" : null;
    const mine = kind && facts.find((f) => f.kind === kind && norm(f.value) === norm(pf.value));
    if (mine)
      add(`paste-${pf.id}`, `Mention ${pf.value}`, `It's in the profile you pasted and on your CV.`, you(mine), pf, kind === "education" ? `I noticed you studied at ${pf.value}; so did I.` : `I noticed you worked at ${pf.value}; I did too.`);
  }

  // 2. The project closest to what they build.
  const bp = bestProject(facts, item);
  if (bp && bp.overlap >= 3 && bp.blurb)
    add("project", `Tie ${bp.fact.value} to what ${s.name} builds`, "Shows you've already worked on a problem like theirs.", you(bp.fact), book.get("them:oneliner"), `I built ${bp.fact.value}, ${bp.blurb}, which is close to what ${s.name} works on.`);

  // 3. A skill that matches an open role or a tool they use.
  const skills = facts.filter((f) => f.kind === "skill");
  for (const role of themFacts(book, "them:role:")) {
    const sk = skills.find((f) => has(role.value, f.value) || (f.value === "Go" && /golang/i.test(role.value)));
    if (sk) add(`role-${role.id}`, `Name the ${role.value} role`, `The role asks for ${sk.value}, which is on your CV; naming it makes the ask specific.`, you(sk), role, `I saw the ${role.value} opening, and ${sk.value} is one of my main skills.`);
  }
  for (const tech of themFacts(book, "them:tech:")) {
    const sk = skills.find((f) => norm(f.value) === norm(tech.value));
    if (sk) add(`tech-${tech.id}`, `Say you use ${sk.value} too`, `${s.name} works with ${tech.value}; you list it on your CV.`, you(sk), tech, `I've worked with ${sk.value}, which I noticed ${s.name} uses as well.`);
  }

  // 3b. A skill their own product description names.
  const desc = book.get("them:description");
  const one = book.get("them:oneliner");
  for (const sk of skills) {
    const where = one && has(one.value, sk.value) ? one : desc && has(desc.value, sk.value) ? desc : undefined;
    if (where && sk.value.length > 2) add(`desc-${sk.id}`, `Mention your ${sk.value} experience`, `${s.name}'s own description mentions ${sk.value}, which is on your CV.`, you(sk), where, `I've worked with ${sk.value}, which comes up in how ${s.name} describes its product.`);
  }

  // 3c. What you're looking for, next to a role they've posted.
  const looking = book.get("you:looking");
  const firstRole = themFacts(book, "them:role:")[0];
  if (looking && firstRole && !cited.has("you:looking"))
    add("looking", "Connect what you want to a posted role", "Names a real opening, so it's easy for them to say yes or forward it.", looking, firstRole, `I'm looking for ${looking.value.replace(/[.]$/, "")}, and I saw ${s.name} is hiring for ${firstRole.value}.`);

  // 3d. A second project, if another one also overlaps with what they do.
  const text = norm(`${s.one_liner} ${s.description}`);
  for (const pr of facts.filter((f) => f.kind === "project" && f.id !== bp?.fact.id)) {
    const book_ = you(pr);
    const words = norm(`${pr.origin.type === "form" ? pr.value : pr.origin.text}`).split(" ").filter((w) => w.length > 3);
    const hits = words.filter((w) => ` ${text} `.includes(` ${w} `));
    if (book_ && hits.length >= 2 && one) add(`proj-${pr.id}`, `Add ${pr.value} as a second example`, `It shares words with what ${s.name} does: ${[...new Set(hits)].slice(0, 3).join(", ")}.`, book_, one, `${pr.value} is another project of mine that's close to what ${s.name} works on.`);
  }

  // 4. An interest that matches their sector, and the city.
  for (const tag of themFacts(book, "them:tag:")) {
    const it = facts.find((f) => (f.kind === "interest" || f.kind === "preference") && norm(f.value) === norm(tag.value));
    if (it && !out.some((o) => o.id.startsWith("sector-")))
      add(`sector-${tag.id}`, `Say why ${tag.value} interests you`, `${tag.value} is one of their sectors and one of your listed interests.`, you(it), tag, `${tag.value} is one of the areas I most want to work in, which is part of why ${s.name} stood out.`);
  }
  // 4b. A skill or company the founder's own bio mentions.
  const bio = book.get("them:bio");
  if (bio)
    for (const f of facts.filter((x) => (x.kind === "skill" || x.kind === "company") && x.value.length > 2 && has(bio.value, x.value)))
      add(`bio-${f.id}`, `Pick up on ${f.value} from their bio`, `Their ${s.batch ? "YC bio" : "bio on their company site"} mentions ${f.value}, and so does your CV.`, you(f), bio, f.kind === "company" ? `Your bio mentions ${f.value}, where I worked too.` : `Your bio mentions ${f.value}, which I've worked with as well.`);
  const loc = facts.find((f) => f.kind === "location");
  const city = book.get("them:city");
  if (loc && city && has(loc.value, city.value) && !has(body, city.value))
    add("city", `Mention you're in ${city.value}`, "Being in the same city makes a coffee or an in-person start easy.", you(loc), city, `I'm in ${city.value} too, so meeting in person is easy.`);

  return out.slice(0, 5);
}

/** Inserts a tip's sentence just before the ask (the last sentence with a question mark). */
export function applyTip(draft: DraftSentence[], tip: Tip): DraftSentence[] {
  let at = -1;
  draft.forEach((d, i) => { if (d.text.includes("?")) at = i; });
  if (at < 0) at = Math.max(1, draft.length - 1);
  return [...draft.slice(0, at), tip.sentence, ...draft.slice(at)];
}

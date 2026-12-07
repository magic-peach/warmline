// Warm-intro finder. Only facts already stored (your profile, the startup DB, pasted text,
// your contacts list) are used. A path says what is shared, never that people know each
// other: "both worked at Swiggy" is a fact; "they're friends" would be invented.
import { findInstitutes } from "./knowledge";
import type { Contact, Founder, PastedItem, Startup, UserFact } from "./types";
import { parseCsv } from "./cv/linkedin";

export type Hop = { who: string; via: string; source: string };
export type IntroPath = {
  id: string;
  kind: "direct" | "cofounder" | "founder" | "contact";
  strength: number; // higher is better
  through: string | null; // the person who could introduce you
  hops: Hop[]; // you -> through -> target
  note: string;
  request: string | null; // a draft intro request to `through`
};

const canon = (v: string) => (findInstitutes(v)[0] ?? v).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const same = (a: string, b: string) => Boolean(a && b) && canon(a) === canon(b);

type Ties = { school: { value: string; source: string }[]; company: { value: string; source: string }[] };
function founderTies(f: Founder, pasted: PastedItem[] = []): Ties {
  return {
    school: [...f.education.map((e) => ({ value: e.value, source: e.source_url })), ...pasted.filter((p) => p.label === "School").map((p) => ({ value: p.value, source: `your paste, line ${p.line}` }))],
    company: [...f.companies.map((e) => ({ value: e.value, source: e.source_url })), ...pasted.filter((p) => p.label === "Company").map((p) => ({ value: p.value, source: `your paste, line ${p.line}` }))],
  };
}
function shared(mine: UserFact[], t: Ties): { what: string; value: string; source: string }[] {
  const out: { what: string; value: string; source: string }[] = [];
  for (const u of mine) {
    if (u.kind === "education") for (const s of t.school) if (same(u.value, s.value)) out.push({ what: "studied at", value: s.value, source: s.source });
    if (u.kind === "company") for (const c of t.company) if (same(u.value, c.value)) out.push({ what: "worked at", value: c.value, source: c.source });
  }
  return out;
}
function tiesBetween(a: Ties, b: Ties): { what: string; value: string; source: string }[] {
  const out: { what: string; value: string; source: string }[] = [];
  for (const x of a.school) for (const y of b.school) if (same(x.value, y.value)) out.push({ what: "studied at", value: y.value, source: y.source });
  for (const x of a.company) for (const y of b.company) if (same(x.value, y.value)) out.push({ what: "worked at", value: y.value, source: y.source });
  return out;
}

function requestText(through: string, target: Founder, s: Startup, link: string, me: string, looking: string): string {
  const first = through.split(" ")[0];
  return [
    `Hi ${first},`,
    `I'm hoping to reach ${target.name}, ${target.role} at ${s.name}${looking ? `, about ${looking}` : ""}.`,
    `I noticed ${link}.`,
    `Would you be comfortable introducing us? If you don't know them well, or would rather not, that's completely fine.`,
    `Thanks, ${me || "[your name]"}`,
  ].join("\n");
}

export function findIntros(input: {
  me: { name: string; looking: string; facts: UserFact[] };
  target: Founder;
  startup: Startup;
  startups: Startup[];
  contacts: Contact[];
  pasted?: PastedItem[];
}): IntroPath[] {
  const { me, target, startup, startups, contacts, pasted } = input;
  const mine = me.facts.filter((f) => f.kind === "education" || f.kind === "company");
  const tTies = founderTies(target, pasted);
  const paths: IntroPath[] = [];

  // 1. Direct: you share something with the founder; no intro needed, say it in the email.
  for (const s of shared(mine, tTies))
    paths.push({ id: `direct:${s.value}`, kind: "direct", strength: 3, through: null, hops: [{ who: target.name, via: `you both ${s.what} ${s.value}`, source: s.source }], note: "No intro needed: open with it.", request: null });

  // 2. A co-founder at the same startup who shares something with you.
  for (const cf of startup.founders.filter((f) => f.id !== target.id))
    for (const s of shared(mine, founderTies(cf)))
      paths.push({
        id: `cofounder:${cf.id}:${s.value}`,
        kind: "cofounder",
        strength: 2.5,
        through: cf.name,
        hops: [
          { who: cf.name, via: `you both ${s.what} ${s.value}`, source: s.source },
          { who: target.name, via: `co-founders of ${startup.name}`, source: cf.source_url },
        ],
        note: `${cf.name.split(" ")[0]} co-founded ${startup.name}, so they know ${target.name.split(" ")[0]}. Or simply write to ${cf.name.split(" ")[0]} instead.`,
        request: requestText(cf.name, target, startup, `we both ${s.what} ${s.value}`, me.name, me.looking),
      });

  // 3. Another founder in the database who shares something with you and with the target.
  for (const st of startups.filter((x) => x.id !== startup.id))
    for (const f of st.founders) {
      const ft = founderTies(f);
      const a = shared(mine, ft);
      const b = tiesBetween(ft, tTies);
      if (a.length && b.length)
        paths.push({
          id: `founder:${f.id}`,
          kind: "founder",
          strength: 1 + (b[0].what === "worked at" ? 0.3 : 0),
          through: `${f.name} (${st.name})`,
          hops: [
            { who: `${f.name}, ${f.role} at ${st.name}`, via: `you both ${a[0].what} ${a[0].value}`, source: a[0].source },
            { who: target.name, via: `both ${b[0].what} ${b[0].value}`, source: b[0].source },
          ],
          note: "A possible path, not a known connection: their public bios share this, nothing says they know each other.",
          request: requestText(f.name, target, startup, `you and ${target.name.split(" ")[0]} both ${b[0].what} ${b[0].value}, and we both ${a[0].what} ${a[0].value}`, me.name, me.looking),
        });
    }

  // 4. Someone in your own contacts list.
  for (const c of contacts) {
    const atStartup = c.company && same(c.company, startup.name);
    const ct: Ties = { school: c.school ? [{ value: c.school, source: c.origin }] : [], company: c.company ? [{ value: c.company, source: c.origin }] : [] };
    const b = tiesBetween(ct, tTies);
    if (!atStartup && !b.length) continue;
    paths.push({
      id: `contact:${c.id}`,
      kind: "contact",
      strength: atStartup ? 4 : 2 + (b[0].what === "worked at" ? 0.3 : 0),
      through: c.name,
      hops: [
        { who: c.name, via: "in your contacts", source: c.origin },
        atStartup ? { who: target.name, via: `${c.name.split(" ")[0]} works at ${startup.name}`, source: c.origin } : { who: target.name, via: `both ${b[0].what} ${b[0].value}`, source: b[0].source },
      ],
      note: atStartup ? `${c.name.split(" ")[0]} is at ${startup.name}: the warmest path there is.` : "A possible path: you know them, and they share this with the founder. It doesn't mean they know each other.",
      request: requestText(c.name, target, startup, atStartup ? `you're at ${startup.name}` : `you and ${target.name.split(" ")[0]} both ${b[0].what} ${b[0].value}`, me.name, me.looking),
    });
  }

  return paths.sort((x, y) => y.strength - x.strength).slice(0, 8);
}

/** "name,company,school,note" lines (a header row is optional), or a LinkedIn Connections.csv. */
export function parseContacts(text: string, origin: string): Contact[] {
  const rows = parseCsv(text.replace(/^﻿/, ""));
  const hi = rows.findIndex((r) => r.cells.some((c) => /^(name|first name|company)$/i.test(c.trim())));
  const head = hi >= 0 ? rows[hi].cells.map((c) => c.trim().toLowerCase()) : ["name", "company", "school", "note"];
  const col = (...names: string[]) => head.findIndex((h) => names.includes(h));
  const iName = col("name", "full name");
  const iFirst = col("first name");
  const iLast = col("last name");
  const iCo = col("company", "organization");
  const iSchool = col("school", "college", "university");
  const iNote = col("note", "notes", "position", "community");
  return rows.slice(hi + 1).flatMap((r) => {
    const g = (i: number) => (i >= 0 ? (r.cells[i] ?? "").trim() : "");
    const name = g(iName) || [g(iFirst), g(iLast)].filter(Boolean).join(" ");
    if (!name) return [];
    return [{ id: `${origin}:${r.line}`, name, company: g(iCo), school: g(iSchool), note: g(iNote), origin: `${origin}, line ${r.line}` }];
  });
}

// The facts one email may use: the user's facts plus this founder's and startup's public
// record. Every sentence of a draft cites ids from this book; the checker uses it to
// decide what is supported.
import { originLabel } from "../types";
import type { BuiltIdea, Founder, PastedItem, Profile, Startup, UserFact } from "../types";

export type BookFact = {
  id: string;
  side: "you" | "them";
  label: string;
  value: string;
  /** Where it came from: "CV line 4", "your profile", or a source URL. */
  origin: string;
  url?: string;
  evidence?: string;
};

export type FactBook = Map<string, BookFact>;

export function buildFactBook(profile: Profile, facts: UserFact[], founder: Founder, startup: Startup, extra: { pasted?: PastedItem[]; built?: BuiltIdea[] } = {}): FactBook {
  const pasted = extra.pasted ?? [];
  const book: FactBook = new Map();
  const put = (f: BookFact) => book.set(f.id, f);
  const ycPage = founder.source_url;

  if (profile.name) put({ id: "you:name", side: "you", label: "Your name", value: profile.name, origin: "your profile" });
  if (profile.headline) put({ id: "you:headline", side: "you", label: "Your headline", value: profile.headline, origin: "your profile" });
  if (profile.preferences.lookingFor)
    put({ id: "you:looking", side: "you", label: "What you're looking for", value: profile.preferences.lookingFor, origin: "your profile" });
  for (const f of facts) {
    const origin = f.origin.type === "form" ? `your profile (${f.origin.field})` : originLabel(f.origin);
    put({
      id: `you:${f.id}`,
      side: "you",
      label: f.kind,
      value: f.value,
      origin,
      evidence: f.origin.type === "form" ? undefined : f.origin.text,
    });
  }

  put({ id: "them:name", side: "them", label: "Founder", value: `${founder.name}, ${founder.role} at ${startup.name}`, origin: ycPage, url: ycPage });
  put({ id: "them:startup", side: "them", label: "Startup", value: startup.name, origin: ycPage, url: ycPage });
  put({ id: "them:oneliner", side: "them", label: "What they build", value: startup.one_liner, origin: ycPage, url: ycPage, evidence: startup.one_liner });
  if (startup.description)
    put({ id: "them:description", side: "them", label: "Description", value: startup.description, origin: ycPage, url: ycPage });
  if (founder.bio) put({ id: "them:bio", side: "them", label: "Founder bio", value: founder.bio, origin: ycPage, url: ycPage, evidence: founder.bio });
  if (startup.city) put({ id: "them:city", side: "them", label: "City", value: startup.city, origin: ycPage, url: ycPage });
  if (startup.batch) put({ id: "them:batch", side: "them", label: "YC batch", value: `YC ${startup.batch}`, origin: ycPage, url: ycPage });
  startup.sector_tags.forEach((t, i) => put({ id: `them:tag:${i}`, side: "them", label: "Sector", value: t, origin: ycPage, url: ycPage }));
  founder.education.forEach((e, i) => put({ id: `them:edu:${i}`, side: "them", label: "Founder education", value: e.value, origin: e.source_url, url: e.source_url, evidence: e.evidence }));
  founder.companies.forEach((e, i) => put({ id: `them:co:${i}`, side: "them", label: "Founder past company", value: e.value, origin: e.source_url, url: e.source_url, evidence: e.evidence }));
  startup.tech_hints.forEach((e, i) => put({ id: `them:tech:${i}`, side: "them", label: "Tech they use", value: e.value, origin: e.source_url, url: e.source_url, evidence: e.evidence }));
  startup.hiring.roles.slice(0, 6).forEach((r, i) =>
    put({ id: `them:role:${i}`, side: "them", label: "Open role", value: r.title, origin: r.url ?? startup.hiring.jobs_url ?? ycPage, url: r.url ?? startup.hiring.jobs_url ?? ycPage }),
  );
  // Facts from a profile the user pasted (browser only): labelled as such, never as public record.
  pasted.forEach((p, i) =>
    put({ id: `them:paste:${i}`, side: "them", label: `From the profile you pasted (${p.label.toLowerCase()})`, value: p.value, origin: `your paste, line ${p.line}`, evidence: p.text }),
  );
  // Things the user ticked "I built this" for, with a link: the only way an email may say so.
  for (const b of (extra.built ?? []).filter((x) => x.startupId === startup.id && x.link))
    put({ id: `you:built:${b.id}`, side: "you", label: "You built this for them", value: `${b.title} (${b.link})`, origin: "you ticked 'I built this'", url: b.link });
  return book;
}

export function firstName(full: string): string {
  return full.trim().split(/\s+/)[0] ?? full;
}

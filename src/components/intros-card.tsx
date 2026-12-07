"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useRef, useState } from "react";
import { db } from "@/lib/db";
import { findIntros, parseContacts } from "@/lib/intros";
import type { Founder, Profile, Startup, UserFact } from "@/lib/types";
import { SourceLink } from "./ui";

const Src = ({ s }: { s: string }) => (s.startsWith("http") ? <SourceLink url={s} /> : <span>{s}</span>);

export function IntrosCard(props: { s: Startup; f: Founder; startups: Startup[]; facts: UserFact[]; profile: Profile }) {
  const { s, f, startups, facts, profile } = props;
  const contacts = useLiveQuery(() => db.contacts.toArray(), [], []);
  const pasted = useLiveQuery(() => db.pasted.where("founderId").equals(f.id).first(), [f.id]);
  const [text, setText] = useState("");
  const [copied, setCopied] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const paths = useMemo(
    () => findIntros({ me: { name: profile.name, looking: profile.preferences.lookingFor, facts }, target: f, startup: s, startups, contacts: contacts ?? [], pasted: pasted?.items }),
    [profile, facts, f, s, startups, contacts, pasted],
  );
  const addContacts = async (raw: string, origin: string) => {
    const list = parseContacts(raw, origin);
    await db.contacts.bulkPut(list);
    setText("");
  };

  return (
    <section aria-labelledby="intros-h" className="rounded-xl border border-rule bg-sheet p-5">
      <h2 id="intros-h" className="text-base font-semibold">
        Warm intros to {f.name.split(" ")[0]}
      </h2>
      <p className="mt-1 text-sm text-ink-2">Paths through a school or company you share, using only your profile, the startup database, what you pasted and your contacts. A shared school isn't a friendship; each path says what's actually known.</p>
      {paths.length === 0 ? (
        <p className="mt-3 text-sm text-ink-3">No path found from what's stored. Write directly; a specific, fact-backed note works without an intro.</p>
      ) : (
        <ol className="mt-3 space-y-3">
          {paths.map((p) => (
            <li key={p.id} className="rounded border border-rule p-3 text-sm">
              <p className="text-ink">
                You
                {p.hops.map((h, i) => (
                  <span key={i}>
                    {" "}
                    <span className="text-ink-3">→ {h.via} →</span> {h.who}
                  </span>
                ))}
              </p>
              <p className="mt-1 text-xs text-ink-3">
                Sources:{" "}
                {p.hops.map((h, i) => (
                  <span key={i}>
                    {i ? "; " : ""}
                    <Src s={h.source} />
                  </span>
                ))}
              </p>
              <p className="mt-1 text-xs text-ink-2">{p.note}</p>
              {p.request ? (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs text-ink-2 underline underline-offset-2">Draft an intro request to {p.through}</summary>
                  <pre className="mt-2 whitespace-pre-wrap rounded bg-paper p-2 font-serif text-[0.9rem] text-ink">{p.request}</pre>
                  <button
                    type="button"
                    className="mt-1 text-xs underline"
                    onClick={async () => {
                      await navigator.clipboard.writeText(p.request!);
                      setCopied(p.id);
                    }}
                  >
                    {copied === p.id ? "Copied" : "Copy"}
                  </button>
                  <span className="ml-2 text-xs text-ink-3">You send it yourself; Warmline doesn't.</span>
                </details>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      <details className="mt-4 text-sm">
        <summary className="cursor-pointer text-ink-2">Your contacts ({contacts?.length ?? 0}), stored only in this browser</summary>
        <p className="mt-2 text-xs text-ink-3">Paste lines as “name, company, school”, or choose your LinkedIn Connections.csv. Only name, company, school and position are kept.</p>
        <textarea name="contacts" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Priya Nair, Flipkart, IIT Bombay…" className="mt-2 w-full rounded border border-rule bg-paper p-2 text-sm" aria-label="Contacts to add" />
        <div className="mt-1 flex flex-wrap gap-3 text-xs">
          <button type="button" disabled={!text.trim()} className="underline disabled:opacity-40" onClick={() => addContacts(text, `pasted ${new Date().toLocaleDateString("en-IN")}`)}>
            Add
          </button>
          <button type="button" className="underline" onClick={() => file.current?.click()}>
            Choose a CSV
          </button>
          <input ref={file} type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => e.target.files?.[0] && addContacts(await e.target.files[0].text(), e.target.files[0].name)} />
          {contacts?.length ? (
            <button type="button" className="text-flag underline" onClick={() => db.contacts.clear()}>
              Delete all contacts
            </button>
          ) : null}
        </div>
      </details>
    </section>
  );
}

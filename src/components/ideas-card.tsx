"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { db } from "@/lib/db";
import { ideasFor } from "@/lib/ideas";
import type { Startup, UserFact } from "@/lib/types";
import { SourceLink } from "./ui";

/** Suggestions only. Ticking "I built this" with a link is what lets an email say so. */
export function IdeasCard({ s, facts }: { s: Startup; facts: UserFact[] }) {
  const ideas = useMemo(() => ideasFor(s, facts), [s, facts]);
  const built = useLiveQuery(() => db.built.where("startupId").equals(s.id).toArray(), [s.id]);
  const [links, setLinks] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);

  return (
    <section aria-labelledby="ideas-h" className="rounded-xl border border-rule bg-sheet p-5">
      <h2 id="ideas-h" className="text-base font-semibold">
        Build something for them
      </h2>
      <p className="mt-1 text-sm text-ink-2">
        Suggestions, each 1–2 days of work, from {s.name}'s public product and your skills. Showing beats telling, but an email can only mention it once you tick <i>I built this</i> and add a link.
      </p>
      <ol className="mt-3 space-y-3">
        {ideas.map((i) => {
          const done = built?.find((b) => b.id === `${s.id}:${i.id}`);
          const link = links[i.id] ?? "";
          const linkOk = /^https?:\/\/\S+\.\S+/.test(link);
          return (
            <li key={i.id} className="rounded border border-rule p-3">
              <p className="font-medium text-ink">{i.title}</p>
              <p className="mt-1 text-xs text-ink-3">
                Based on:{" "}
                {i.grounding.map((g, k) => (
                  <span key={k}>
                    {k ? "; " : ""}
                    {g.text.length > 90 ? `${g.text.slice(0, 90)}…` : g.text} [<SourceLink url={g.url} />]
                  </span>
                ))}
              </p>
              <button type="button" className="mt-2 text-xs text-ink-2 underline underline-offset-2" aria-expanded={open === i.id} onClick={() => setOpen(open === i.id ? null : i.id)}>
                {open === i.id ? "Hide plan" : "Plan and README outline"}
              </button>
              {open === i.id ? (
                <div className="mt-2 grid gap-3 text-sm sm:grid-cols-2">
                  <div>
                    <p className="text-xs text-ink-3">Scope (1–2 days)</p>
                    <ol className="ml-4 list-decimal text-ink-2">
                      {i.scope.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ol>
                  </div>
                  <div>
                    <p className="text-xs text-ink-3">README outline</p>
                    <ul className="ml-4 list-disc text-ink-2">
                      {i.readme.map((x) => (
                        <li key={x}>{x}</li>
                      ))}
                    </ul>
                  </div>
                  <p className="text-xs text-ink-3 sm:col-span-2">Email hook, once built: “{i.hook}.”</p>
                </div>
              ) : null}
              {done ? (
                <p className="mt-2 text-sm text-good">
                  Built: <SourceLink url={done.link} />.{" "}
                  <button type="button" className="text-xs text-ink-3 underline" onClick={() => db.built.delete(done.id)}>
                    Undo
                  </button>
                </p>
              ) : (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <label className="flex-1">
                    <span className="sr-only">Link to what you built</span>
                    <input name="built-link" type="url" inputMode="url" autoComplete="off" spellCheck={false} value={link} onChange={(e) => setLinks({ ...links, [i.id]: e.target.value })} placeholder="https://github.com/you/repo…" className="w-full min-w-48 rounded border border-rule bg-paper px-2 py-1 text-sm" />
                  </label>
                  <button
                    type="button"
                    disabled={!linkOk}
                    title={linkOk ? undefined : "Add a link first"}
                    className="rounded-full border border-ink px-3 py-1 text-sm text-ink hover:bg-ink hover:text-paper disabled:opacity-40"
                    onClick={() => db.built.put({ id: `${s.id}:${i.id}`, startupId: s.id, title: i.hook, link: link.trim(), at: Date.now() })}
                  >
                    I built this
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}

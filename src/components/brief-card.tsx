"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useMemo, useState } from "react";
import { aiStore } from "@/lib/ai";
import { type Brief, briefClaims, briefWithModel, briefWithRules, summarisePaste } from "@/lib/brief";
import { useNow } from "@/lib/clock";
import { useStore } from "@/lib/data";
import { freshness } from "@/lib/hiring";
import { db } from "@/lib/db";
import type { Founder, Startup } from "@/lib/types";
import { SourceLink, fmtDate } from "./ui";

/** Summary on top, numbered sources below. Every summary sentence links to the claims it rests on. */
export function BriefCard({ s, f, baseline }: { s: Startup; f: Founder; baseline?: string }) {
  const ai = useStore(aiStore);
  const now = useNow();
  const claims = useMemo(() => briefClaims(s, f), [s, f]);
  const rules = useMemo(() => briefWithRules(s, f, claims), [s, f, claims]);
  const [model, setModel] = useState<{ key: string; brief: Brief | null; busy: boolean } | null>(null);
  const brief = model?.key === f.id && model.brief ? model.brief : rules;

  return (
    <section aria-labelledby="research-h" className="rounded-xl border border-rule bg-sheet p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="research-h" className="text-base font-semibold">
          Brief on {f.name.split(" ")[0]} and {s.name}
        </h2>
        {ai.tier !== "rules" ? (
          <button
            type="button"
            disabled={model?.busy}
            className="text-xs text-ink-2 underline underline-offset-2 hover:text-ink disabled:opacity-50"
            onClick={async () => {
              setModel({ key: f.id, brief: null, busy: true });
              const b = await briefWithModel(s, f, claims);
              setModel({ key: f.id, brief: b, busy: false });
            }}
          >
            {model?.busy ? "Summarising…" : `Summarise with ${ai.tier === "ollama" ? "Ollama" : "the in-browser model"}`}
          </button>
        ) : null}
      </div>
      <p className="text-[0.98rem] leading-relaxed text-ink">
        {brief.sentences.map((x, i) => (
          <span key={i}>
            {x.text}
            <sup className="ml-0.5 text-[0.7rem] text-ink-3">
              {x.cites.map((n, j) => (
                <a key={n} href={`#claim-${n}`} className="hover:text-ink">
                  {j ? "," : ""}
                  {n}
                </a>
              ))}
            </sup>{" "}
          </span>
        ))}
      </p>
      <p className="mt-1 text-xs text-ink-3">
        {brief.by === "rules"
          ? "Written from the sources below by rules."
          : `Written by ${brief.by === "ollama" ? "Ollama" : "the in-browser model"}; only sentences whose every name and number appears in the sources they cite are kept.`}
        {model?.key === f.id && !model.busy && !model.brief ? " The model's summary didn't pass the check, so this is the rules version." : ""}
      </p>
      <h3 className="mt-4 mb-2 text-sm font-medium text-ink-2">Sources</h3>
      <ol className="space-y-2">
        {claims.map((n) => (
          <li key={n.n} id={`claim-${n.n}`} className="grid grid-cols-[1.5rem_1fr] text-sm leading-relaxed target:bg-accent-soft">
            <span className="text-ink-3 tabular-nums">{n.n}</span>
            <span>
              {n.text}{" "}
              <span className="text-xs text-ink-3">
                [<SourceLink url={n.url} />
                {n.when ? `, ${fmtDate(n.when)}` : ""}]
              </span>
            </span>
          </li>
        ))}
      </ol>
      {s.hiring.roles.length ? (
        <>
          <h3 className="mt-4 mb-2 text-sm font-medium text-ink-2">Open roles</h3>
          <ul className="space-y-1 text-sm">
            {s.hiring.roles.slice(0, 8).map((r) => {
              const fr = now ? freshness(r, baseline, now) : null;
              return (
                <li key={r.title}>
                  {r.url ? <SourceLink url={r.url}>{r.title}</SourceLink> : r.title}
                  {fr?.label ? <span className={`ml-2 text-xs ${fr.label === "new" ? "rounded-full bg-accent-soft px-1.5 text-accent-text" : "text-ink-3"}`}>{fr.label}</span> : null}
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-xs text-ink-3">Hiring last checked {fmtDate(s.hiring.checked_at)}. Roles can close at any time.</p>
        </>
      ) : null}
      <p className="mt-4 text-xs text-ink-3">Public, ToS-allowed pages only: the YC company page (for YC companies) and the company&apos;s own site. Nothing from LinkedIn or X is fetched.</p>
      {s.discovered_via ? (
        <p className="mt-1 text-xs text-ink-3">
          {s.name} was found through a {s.discovered_via}, then checked on {s.batch ? "its YC page" : "its own site, which names the founders"}. The list itself isn&apos;t used as a source.
        </p>
      ) : null}
    </section>
  );
}

/** Paste text from a founder's LinkedIn or X profile. Only schools, companies and skills are kept, in this browser. */
export function PasteCard({ f }: { f: Founder }) {
  const saved = useLiveQuery(() => db.pasted.where("founderId").equals(f.id).toArray(), [f.id]);
  const [text, setText] = useState("");
  const [source, setSource] = useState("LinkedIn");
  const preview = useMemo(() => summarisePaste(text), [text]);
  const current = saved?.[0];

  return (
    <section aria-labelledby="paste-h" className="rounded-xl border border-rule bg-sheet p-5">
      <h2 id="paste-h" className="text-base font-semibold">
        Paste {f.name.split(" ")[0]}'s profile
      </h2>
      <p className="mt-1 text-sm text-ink-2">
        Copy the text of their public LinkedIn or X profile yourself and paste it here. Warmline keeps only the schools, companies and skills it finds, with the line each came from, and only in this browser. The pasted text isn't saved, and lines with an email or phone number are skipped.
      </p>
      {current ? (
        <div className="mt-3">
          <ul className="space-y-1 text-sm">
            {current.items.map((it, i) => (
              <li key={i}>
                <span className="text-ink-3">{it.label}: </span>
                <span className="text-ink">{it.value}</span> <span className="text-xs text-ink-3">({current.source} paste, line {it.line})</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-3">Saved {fmtDate(new Date(current.at).toISOString())}. The pitch coach and intro finder can use these.</p>
          <button type="button" className="mt-2 text-sm text-flag underline underline-offset-2" onClick={() => db.pasted.where("founderId").equals(f.id).delete()}>
            Delete what was kept
          </button>
        </div>
      ) : (
        <div className="mt-3 space-y-2">
          <label className="block text-sm">
            <span className="text-ink-2">From</span>{" "}
            <select value={source} onChange={(e) => setSource(e.target.value)} className="ml-1 rounded border border-rule bg-paper px-2 py-1 text-sm">
              <option>LinkedIn</option>
              <option>X</option>
              <option>Personal site</option>
              <option>Other</option>
            </select>
          </label>
          <label className="block">
            <span className="sr-only">Pasted profile text</span>
            <textarea name="pasted-profile" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} rows={5} placeholder="Paste their About, Experience and Education here…" className="w-full rounded border border-rule bg-paper p-2 text-sm" />
          </label>
          {text ? (
            <p className="text-xs text-ink-2">
              Will keep: {preview.length ? preview.map((p) => `${p.label.toLowerCase()} ${p.value}`).join(", ") : "nothing recognisable yet"}.
            </p>
          ) : null}
          <button
            type="button"
            disabled={!preview.length}
            className="rounded-full border border-ink px-3 py-1 text-sm text-ink hover:bg-ink hover:text-paper disabled:opacity-40"
            onClick={async () => {
              await db.pasted.put({ id: f.id, founderId: f.id, source, at: Date.now(), items: preview });
              setText("");
            }}
          >
            Keep these {preview.length || ""} facts
          </button>
        </div>
      )}
    </section>
  );
}

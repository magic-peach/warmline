"use client";
import { useNow } from "@/lib/clock";
import { freshBadge } from "@/lib/hiring";
import { originLabel } from "@/lib/types";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { createDraft } from "@/lib/drafts";
import { db } from "@/lib/db";
import { embedStore, semanticScores } from "@/lib/embed";
import { useDismissed, useFacts, useProfile, useStartups, useStore } from "@/lib/data";
import { type Ranked, type Signal, SIGNAL_LABELS, WEIGHTS, rank, userText } from "@/lib/match/score";
import { Button, ButtonLink, Chip, Empty, EmailStatusChip, PageHead, Provenance, Skeleton, SourceLink, fmtDate, initials } from "./ui";

const TAG_FILTERS: { tag: string; label: string }[] = [
  { tag: "ai-native", label: "AI" },
  { tag: "saas", label: "B2B SaaS" },
  { tag: "dev-tools", label: "Dev tools" },
  { tag: "infra", label: "Infra" },
  { tag: "small-team", label: "Team of 30 or fewer" },
  { tag: "remote-friendly", label: "Remote-friendly" },
];

export function People() {
  const data = useStartups();
  const now = useNow();
  const facts = useFacts();
  const profile = useProfile();
  const dismissed = useDismissed();
  const embed = useStore(embedStore);
  const router = useRouter();
  const [semantic, setSemantic] = useState<Map<string, number> | null>(null);
  const [q, setQ] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [hiringOnly, setHiringOnly] = useState(false);
  const [techOnly, setTechOnly] = useState(false);
  const [limit, setLimit] = useState(25);
  const [busy, setBusy] = useState<string | null>(null);

  const text = facts && profile ? userText(facts, profile.preferences) : "";
  useEffect(() => {
    if (!text) return;
    let live = true;
    semanticScores(text).then((m) => live && setSemantic(m));
    return () => {
      live = false;
    };
  }, [text]);

  const ranked = useMemo(() => {
    if (!data || !facts || !profile || !dismissed) return null;
    return rank({ facts, prefs: profile.preferences, startups: data.startups, semantic: semantic ?? undefined, dismissed, baseline: data.hiring_baseline, now: now || undefined });
  }, [data, facts, profile, dismissed, semantic, now]);

  const shown = useMemo(() => {
    if (!ranked) return [];
    const needle = q.trim().toLowerCase();
    return ranked.filter((r) => {
      if (hiringOnly && r.startup.hiring.signal !== "engineering_roles") return false;
      if (techOnly && !r.founder.technical) return false;
      if (tags.length && !tags.every((t) => r.startup.rationale_tags.includes(t))) return false;
      if (needle && !`${r.founder.name} ${r.startup.name} ${r.startup.one_liner} ${r.startup.city} ${r.founder.bio}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [ranked, q, tags, hiringOnly, techOnly]);

  if (!ranked)
    return (
      <div>
        <PageHead step="Step 2 of 4" title="People worth writing to" />
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-28" />
          ))}
        </div>
      </div>
    );

  if (facts!.length === 0)
    return (
      <div>
        <PageHead step="Step 2 of 4" title="People worth writing to" />
        <Empty title="Add your background first" action={<ButtonLink href="/" variant="primary">Add your background</ButtonLink>}>
          Ranking needs a few facts about you: your school, past companies, skills and what you want to work on. Or load the demo profile to see how it works.
        </Empty>
      </div>
    );

  const write = async (r: Ranked) => {
    setBusy(r.founder.id);
    const existing = await db.drafts.get(r.founder.id);
    if (!existing) await createDraft(r, profile!, facts!);
    router.push(`/review?f=${encodeURIComponent(r.founder.id)}`);
  };

  const writeTop = async (n: number) => {
    setBusy("batch");
    const have = new Set((await db.drafts.toArray()).map((d) => d.id));
    const picks = shown.filter((r) => !have.has(r.founder.id)).slice(0, n);
    for (const [i, r] of picks.entries()) {
      setBusy(`batch:${i + 1}/${picks.length}`);
      await createDraft(r, profile!, facts!);
    }
    router.push(picks[0] ? `/review?f=${encodeURIComponent(picks[0].founder.id)}` : "/review");
  };

  return (
    <div>
      <PageHead
        step="Step 2 of 4"
        title="People worth writing to"
        actions={
          <Button onClick={() => writeTop(5)} disabled={busy !== null || shown.length === 0}>
            {busy?.startsWith("batch") ? `Writing draft ${busy.split(":")[1] ?? ""}…` : "Draft the top 5"}
          </Button>
        }
      >
        Founders of {data!.counts.startups} early-stage Indian startups, ranked for you. Each reason names a fact on your side and a public fact on theirs; open it to see both.
      </PageHead>

      <div className="mb-6 flex flex-wrap items-center gap-2" role="group" aria-label="Filters">
        <label className="sr-only" htmlFor="people-q">
          Search
        </label>
        <input
          id="people-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search names, startups, cities"
          className="w-full rounded-md border border-rule bg-sheet px-3 py-2 text-sm placeholder:text-ink-3 sm:w-64"
        />
        {TAG_FILTERS.map((f) => (
          <button
            key={f.tag}
            type="button"
            aria-pressed={tags.includes(f.tag)}
            onClick={() => setTags((t) => (t.includes(f.tag) ? t.filter((x) => x !== f.tag) : [...t, f.tag]))}
            className={`rounded-full border px-3 py-1 text-sm ${tags.includes(f.tag) ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:border-ink-3"}`}
          >
            {f.label}
          </button>
        ))}
        <button type="button" aria-pressed={hiringOnly} onClick={() => setHiringOnly((v) => !v)} className={`rounded-full border px-3 py-1 text-sm ${hiringOnly ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:border-ink-3"}`}>
          Hiring engineers now
        </button>
        <button type="button" aria-pressed={techOnly} onClick={() => setTechOnly((v) => !v)} className={`rounded-full border px-3 py-1 text-sm ${techOnly ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:border-ink-3"}`}>
          Technical founders
        </button>
      </div>

      <p className="mb-3 text-xs text-ink-3" aria-live="polite">
        {shown.length} of {ranked.length} people · similarity:{" "}
        {embed.status === "ready" ? "semantic (MiniLM, in your browser)" : embed.status === "loading" ? "word overlap, while the 23 MB matching model loads" : embed.status === "error" ? "word overlap (matching model failed to load)" : "word overlap"}
        {dismissed!.size ? (
          <>
            {" "}
            · {dismissed!.size} startup{dismissed!.size > 1 ? "s" : ""} hidden{" "}
            <button type="button" className="underline hover:text-ink" onClick={() => db.dismissed.clear()}>
              show again
            </button>
          </>
        ) : null}
      </p>

      {shown.length === 0 ? (
        <Empty title="Nobody matches these filters">Clear a filter or two.</Empty>
      ) : (
        <ol aria-label="Ranked founders" className="divide-y divide-rule rounded-lg border border-rule bg-sheet">
          {shown.slice(0, limit).map((r, i) => (
            <PersonRow baseline={data?.hiring_baseline} now={now} key={r.founder.id} r={r} n={i + 1} busy={busy === r.founder.id} onWrite={() => write(r)} />
          ))}
        </ol>
      )}
      {shown.length > limit ? (
        <div className="mt-4 text-center">
          <Button onClick={() => setLimit((l) => l + 25)}>Show 25 more</Button>
        </div>
      ) : null}
    </div>
  );
}

function ScoreBreakdown({ r }: { r: Ranked }) {
  const rows = (Object.keys(WEIGHTS) as Signal[]).map((k) => ({ k, pts: r.parts[k], max: WEIGHTS[k] * 100 }));
  return (
    <span className="group relative inline-block">
      <button type="button" className="font-serif text-2xl tabular-nums text-ink" aria-describedby={`sb-${r.founder.id}`}>
        {Math.round(r.score)}
      </button>
      <span
        id={`sb-${r.founder.id}`}
        role="tooltip"
        className="pointer-events-none absolute right-0 top-full z-30 mt-1 hidden w-64 rounded-md border border-rule bg-sheet p-3 text-left text-xs text-ink-2 shadow-lg group-focus-within:block group-hover:block"
      >
        <span className="mb-2 block font-medium text-ink">How this score adds up</span>
        {rows.map((x) => (
          <span key={x.k} className="flex items-center justify-between gap-2 py-0.5">
            <span>{SIGNAL_LABELS[x.k]}</span>
            <span className="tabular-nums">
              {x.pts.toFixed(1)} <span className="text-ink-3">/ {x.max}</span>
            </span>
          </span>
        ))}
        {r.penalty ? (
          <span className="flex justify-between border-t border-rule pt-1 text-flag">
            <span>Like startups you hid</span>
            <span>−{r.penalty}</span>
          </span>
        ) : null}
      </span>
    </span>
  );
}

function PersonRow({ r, n, busy, onWrite, baseline, now }: { r: Ranked; n: number; busy: boolean; onWrite: () => void; baseline?: string; now: number }) {
  const s = r.startup;
  const f = r.founder;
  return (
    <li className="grid gap-4 px-5 py-5 sm:grid-cols-[2rem_1fr_auto]">
      <span className="hidden pt-1 text-sm tabular-nums text-ink-3 sm:block">{n}</span>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="grid h-8 w-8 shrink-0 place-items-center self-center rounded-full bg-sheet-2 text-xs font-semibold text-ink-2" aria-hidden>
            {initials(f.name)}
          </span>
          <Link href={`/people/${encodeURIComponent(f.id)}`} className="text-base font-semibold text-ink hover:underline">
            {f.name}
          </Link>
          <span className="text-sm text-ink-2">
            {f.role} at <span className="text-ink">{s.name}</span>
            {s.city ? `, ${s.city}` : ""}
          </span>
          {freshBadge(s, baseline, now) ? <Chip tone="accent" title={`Hiring last checked ${fmtDate(s.hiring.checked_at)}`}>{freshBadge(s, baseline, now)}</Chip> : null}
          {s.hiring.signal === "engineering_roles" ? <Chip tone="good">Hiring engineers</Chip> : s.hiring.signal === "none" ? <Chip title={`No hiring signal found on ${fmtDate(s.hiring.checked_at)}`}>Watchlist</Chip> : null}
          <EmailStatusChip status={f.email.status} />
        </div>
        <p className="mt-1.5 text-sm text-ink-2">{s.one_liner}</p>
        {r.reasons.length ? (
          <ul className="mt-3 space-y-1.5">
            {r.reasons.map((x) => (
              <li key={x.signal} className="font-serif text-[0.95rem] leading-snug text-ink">
                <Provenance label={x.text}>
                  <span className="block text-ink-3">Your side</span>
                  {x.userFacts.length ? (
                    x.userFacts.map((u) => (
                      <span key={u.id} className="block">
                        {u.value}:{" "}
                        {u.origin.type === "form" ? "added by you" : `${originLabel(u.origin)}, “${u.origin.text}”`}
                      </span>
                    ))
                  ) : (
                    <span className="block">Your preferences</span>
                  )}
                  <span className="mt-2 block text-ink-3">Their side</span>
                  {x.theirFacts.map((t, i) => (
                    <span key={i} className="block">
                      {t.evidence ? `“${t.evidence}” ` : `${t.value} `}
                      {t.source_url ? <SourceLink url={t.source_url} /> : null}
                    </span>
                  ))}
                </Provenance>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-ink-3">No shared facts, ranked on similarity and hiring only.</p>
        )}
      </div>
      <div className="flex flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
        <ScoreBreakdown r={r} />
        <div className="flex flex-wrap justify-end gap-1.5">
          <ButtonLink href={`/people/${encodeURIComponent(f.id)}`} variant="quiet">
            Profile
          </ButtonLink>
          <Button variant="primary" onClick={onWrite} disabled={busy}>
            {busy ? "Writing…" : "Write email"}
          </Button>
        </div>
        <button type="button" onClick={() => db.dismissed.put({ id: s.id, at: Date.now() })} className="text-xs text-ink-3 hover:text-ink">
          Not interested in {s.name}
        </button>
      </div>
    </li>
  );
}

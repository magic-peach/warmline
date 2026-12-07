"use client";
import { useNow } from "@/lib/clock";
import { freshBadge } from "@/lib/hiring";
import { type EmailStatus, originLabel } from "@/lib/types";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, createContext, use, useEffect, useMemo, useState } from "react";
import { createDraft } from "@/lib/drafts";
import { db } from "@/lib/db";
import { embedStore, semanticScores } from "@/lib/embed";
import { useDismissed, useFacts, useProfile, useStartups, useStore } from "@/lib/data";
import { type Ranked, type Reason, type Signal, SIGNAL_LABELS, WEIGHTS, rank, userText } from "@/lib/match/score";
import { Button, ButtonLink, Chip, Empty, EmailStatusChip, PageHead, Provenance, Skeleton, SourceLink, emailLabel, fmtDate, initials } from "./ui";

const STAGES: { v: string; label: string; test: (r: Ranked) => boolean }[] = [
  { v: "recent", label: "Recent YC batch", test: (r) => r.startup.rationale_tags.includes("recent-batch") },
  { v: "small", label: "Team of 30 or fewer", test: (r) => r.startup.rationale_tags.includes("small-team") },
];
const FILTER_KEYS = ["q", "sector", "stage", "city", "hiring", "yc", "email", "tech"] as const;
type FilterKey = (typeof FILTER_KEYS)[number];

/** Filters and view live in the URL, so a filtered list can be shared or reloaded. */
function useFilters() {
  const params = useSearchParams();
  const router = useRouter();
  const get = (k: FilterKey | "view") => params.get(k) ?? "";
  const set = (k: FilterKey | "view", v: string) => {
    const next = new URLSearchParams(params.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    const s = next.toString();
    router.replace(s ? `/matches?${s}` : "/matches", { scroll: false });
  };
  const clear = () => router.replace(params.get("view") ? `/matches?view=${params.get("view")}` : "/matches", { scroll: false });
  const active = FILTER_KEYS.filter((k) => params.get(k)).length;
  return { get, set, clear, active };
}

export function People() {
  const data = useStartups();
  const now = useNow();
  const facts = useFacts();
  const profile = useProfile();
  const dismissed = useDismissed();
  const embed = useStore(embedStore);
  const router = useRouter();
  const filters = useFilters();
  const [semantic, setSemantic] = useState<Map<string, number> | null>(null);
  const [limit, setLimit] = useState(24);
  const [busy, setBusy] = useState<string | null>(null);
  const view = filters.get("view") === "gallery" ? "gallery" : "list";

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

  const options = useMemo(() => {
    const count = (vals: string[]) => {
      const m = new Map<string, number>();
      vals.forEach((v) => m.set(v, (m.get(v) ?? 0) + 1));
      return [...m.entries()].sort((a, b) => b[1] - a[1]);
    };
    const s = data?.startups ?? [];
    return {
      sector: count(s.flatMap((x) => x.sector_tags).filter((x) => x !== "India")).slice(0, 12),
      city: count(s.map((x) => x.city).filter((x): x is string => Boolean(x))),
      email: count(s.flatMap((x) => x.founders.map((f) => f.email.status))) as [EmailStatus, number][],
    };
  }, [data]);

  const q = filters.get("q");
  const sector = filters.get("sector");
  const stageKey = filters.get("stage");
  const city = filters.get("city");
  const yc = filters.get("yc");
  const email = filters.get("email");
  const hiring = filters.get("hiring");
  const tech = filters.get("tech");
  const shown = useMemo(() => {
    if (!ranked) return [];
    const needle = q.trim().toLowerCase();
    const stage = STAGES.find((x) => x.v === stageKey);
    return ranked.filter((r) => {
      if (hiring && r.startup.hiring.signal !== "engineering_roles") return false;
      if (tech && !r.founder.technical) return false;
      if (sector && !r.startup.sector_tags.includes(sector)) return false;
      if (stage && !stage.test(r)) return false;
      if (city && r.startup.city !== city) return false;
      if (yc === "yc" && !r.startup.batch) return false;
      if (yc === "not-yc" && r.startup.batch) return false;
      if (email && r.founder.email.status !== email) return false;
      if (needle && !`${r.founder.name} ${r.startup.name} ${r.startup.one_liner} ${r.startup.city} ${r.founder.bio}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [ranked, q, sector, stageKey, city, yc, email, hiring, tech]);

  if (!ranked)
    return (
      <div>
        <PageHead title="Matches" />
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
        <PageHead title="Matches" />
        <Empty title="Add your background first" action={<ButtonLink href="/" variant="primary">Add your background</ButtonLink>}>
          Ranking needs a few facts about you: your school, past companies, skills and what you want to work on. Or load the demo profile to see how it works.
        </Empty>
      </div>
    );

  const write = async (r: Ranked) => {
    setBusy(r.founder.id);
    const existing = await db.drafts.get(r.founder.id);
    if (!existing) await createDraft(r, profile!, facts!);
    router.push(`/compose?f=${encodeURIComponent(r.founder.id)}`);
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

  const select = "rounded-xl border border-rule bg-sheet px-2.5 py-1.5 text-sm text-ink";
  const toggle = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm transition-colors ${on ? "border-ink bg-ink text-paper" : "border-rule bg-sheet text-ink-2 hover:border-ink-3 hover:text-ink"}`;

  return (
    <div>
      <PageHead
        title="Matches"
        actions={
          <>
            <div role="group" aria-label="View" className="inline-flex rounded-xl border border-rule bg-sheet p-0.5 text-sm">
              {(["list", "gallery"] as const).map((v) => (
                <button key={v} type="button" aria-pressed={view === v} onClick={() => filters.set("view", v === "list" ? "" : v)} className={`rounded-md px-3 py-1.5 capitalize transition-colors ${view === v ? "bg-ink text-paper" : "text-ink-2 hover:text-ink"}`}>
                  {v}
                </button>
              ))}
            </div>
            <Button onClick={() => writeTop(5)} disabled={busy !== null || shown.length === 0}>
              {busy?.startsWith("batch") ? `Writing draft ${busy.split(":")[1] ?? ""}…` : "Draft the top 5"}
            </Button>
          </>
        }
      >
        Founders of {data!.counts.startups} early-stage Indian startups, ranked for you. Each match shows the thread between a fact on your side and a public fact on theirs.
      </PageHead>

      <label className="sr-only" htmlFor="people-q">Search</label>
      <input id="people-q" name="q" type="search" autoComplete="off" spellCheck={false} defaultValue={q} onChange={(e) => filters.set("q", e.target.value)} placeholder="Search names, startups, cities…" className="mb-2 w-full rounded-lg border border-rule bg-sheet px-3 py-1.5 text-sm placeholder:text-ink-3 sm:w-72" />
      {/* One scrolling row on phones, wrapped on wider screens. */}
      <div className="-mx-5 mb-4 flex items-center gap-2 overflow-x-auto overscroll-x-contain px-5 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&>*]:shrink-0" role="group" aria-label="Filters">
        <label className="sr-only" htmlFor="f-sector">Sector</label>
        <select id="f-sector" value={filters.get("sector")} onChange={(e) => filters.set("sector", e.target.value)} className={select}>
          <option value="">Any sector</option>
          {options.sector.map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
        </select>
        <label className="sr-only" htmlFor="f-stage">Stage</label>
        <select id="f-stage" value={filters.get("stage")} onChange={(e) => filters.set("stage", e.target.value)} className={select}>
          <option value="">Any stage</option>
          {STAGES.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
        </select>
        <label className="sr-only" htmlFor="f-city">City</label>
        <select id="f-city" value={filters.get("city")} onChange={(e) => filters.set("city", e.target.value)} className={select}>
          <option value="">Any city</option>
          {options.city.map(([v, n]) => <option key={v} value={v}>{v} ({n})</option>)}
        </select>
        <label className="sr-only" htmlFor="f-yc">YC or not</label>
        <select id="f-yc" value={filters.get("yc")} onChange={(e) => filters.set("yc", e.target.value)} className={select}>
          <option value="">YC and not YC</option>
          <option value="yc">YC only</option>
          <option value="not-yc">Not YC only</option>
        </select>
        <label className="sr-only" htmlFor="f-email">Email status</label>
        <select id="f-email" value={filters.get("email")} onChange={(e) => filters.set("email", e.target.value)} className={select}>
          <option value="">Any email status</option>
          {options.email.map(([v, n]) => <option key={v} value={v}>{emailLabel(v)} ({n})</option>)}
        </select>
        <button type="button" aria-pressed={Boolean(filters.get("hiring"))} onClick={() => filters.set("hiring", filters.get("hiring") ? "" : "1")} className={toggle(Boolean(filters.get("hiring")))}>
          Hiring engineers now
        </button>
        <button type="button" aria-pressed={Boolean(filters.get("tech"))} onClick={() => filters.set("tech", filters.get("tech") ? "" : "1")} className={toggle(Boolean(filters.get("tech")))}>
          Technical founders
        </button>
        {filters.active ? (
          <button type="button" onClick={filters.clear} className="px-2 text-sm text-ink-2 underline underline-offset-2 hover:text-ink">
            Clear filters
          </button>
        ) : null}
      </div>

      <p className="mb-4 text-xs text-ink-3" aria-live="polite">
        {shown.length} of {ranked.length} people. Similarity:{" "}
        {embed.status === "ready" ? "semantic (MiniLM, in your browser)" : embed.status === "loading" ? "word overlap, while the 23\u00a0MB matching model loads" : embed.status === "error" ? "word overlap (matching model failed to load)" : "word overlap"}.
        {dismissed!.size ? (
          <>
            {" "}
            {dismissed!.size} startup{dismissed!.size > 1 ? "s" : ""} hidden.{" "}
            <button type="button" className="underline hover:text-ink" onClick={() => db.dismissed.clear()}>
              Show them again
            </button>
          </>
        ) : null}
      </p>

      {shown.length === 0 ? (
        <Empty title="Nobody matches these filters" action={<Button onClick={filters.clear}>Clear filters</Button>}>
          Try a wider sector or city, or turn off Hiring engineers now.
        </Empty>
      ) : view === "list" ? (
        <ol aria-label="Ranked founders" className="divide-y divide-rule rounded-xl border border-rule bg-sheet">
          {shown.slice(0, limit).map((r) => (
            <Match.Root key={r.founder.id} r={r} baseline={data?.hiring_baseline} now={now} busy={busy === r.founder.id} onWrite={() => write(r)}>
              <Match.Row />
            </Match.Root>
          ))}
        </ol>
      ) : (
        <ol aria-label="Ranked founders" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.slice(0, limit).map((r) => (
            <Match.Root key={r.founder.id} r={r} baseline={data?.hiring_baseline} now={now} busy={busy === r.founder.id} onWrite={() => write(r)}>
              <Match.Tile />
            </Match.Root>
          ))}
        </ol>
      )}
      {shown.length > limit ? (
        <div className="mt-6 text-center">
          <Button onClick={() => setLimit((l) => l + 24)}>Show 24 more</Button>
        </div>
      ) : null}
    </div>
  );
}

function ScoreBreakdown({ r }: { r: Ranked }) {
  const rows = (Object.keys(WEIGHTS) as Signal[]).map((k) => ({ k, pts: r.parts[k], max: WEIGHTS[k] * 100 }));
  return (
    <span className="group relative inline-block">
      <button type="button" className="rounded-md text-2xl font-semibold tabular-nums tracking-tight text-ink" aria-describedby={`sb-${r.founder.id}`} aria-label={`Match score ${Math.round(r.score)} of 100. Breakdown follows.`}>
        {Math.round(r.score)}
      </button>
      <span
        id={`sb-${r.founder.id}`}
        role="tooltip"
        className="pointer-events-none absolute right-0 top-full z-30 mt-1 hidden w-64 rounded-xl border border-rule bg-sheet p-3 text-left text-xs text-ink-2 shadow-lg group-focus-within:block group-hover:block"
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

/** The evidence thread: your fact, a marigold line, their fact. The one bold element. */
export function EvidenceThread({ reason }: { reason: Reason }) {
  const mine = reason.userFacts[0];
  const theirs = reason.theirFacts[0];
  return (
    <div className="thread text-sm">
      <span className="min-w-0">
        <span className="block text-xs text-ink-3">You</span>
        <span className="block truncate text-ink" title={mine?.value}>{mine?.value ?? "Your preferences"}</span>
        <span className="block truncate text-xs text-ink-3">{mine ? (mine.origin.type === "form" ? "added by you" : originLabel(mine.origin)) : "from your settings"}</span>
      </span>
      <span className="thread-line" aria-hidden />
      <span className="min-w-0">
        <span className="block text-xs text-ink-3">Them</span>
        <span className="block truncate text-ink" title={theirs?.evidence ?? theirs?.value}>{theirs?.value ?? "public record"}</span>
        <span className="block truncate text-xs text-ink-3">{theirs?.source_url ? <SourceLink url={theirs.source_url} /> : "no link"}</span>
      </span>
    </div>
  );
}

function Why({ reason }: { reason: Reason }) {
  return (
    <Provenance label={reason.text}>
      <span className="block text-ink-3">Your side</span>
      {reason.userFacts.length ? (
        reason.userFacts.map((u) => (
          <span key={u.id} className="block">
            {u.value}: {u.origin.type === "form" ? "added by you" : `${originLabel(u.origin)}, “${u.origin.text}”`}
          </span>
        ))
      ) : (
        <span className="block">Your preferences</span>
      )}
      <span className="mt-2 block text-ink-3">Their side</span>
      {reason.theirFacts.map((t, i) => (
        <span key={i} className="block">
          {t.evidence ? `“${t.evidence}” ` : `${t.value} `}
          {t.source_url ? <SourceLink url={t.source_url} /> : null}
        </span>
      ))}
    </Provenance>
  );
}

type MatchState = { r: Ranked; baseline?: string; now: number; busy: boolean; onWrite: () => void };
const MatchContext = createContext<MatchState | null>(null);
function useMatch() {
  const v = use(MatchContext);
  if (!v) throw new Error("Match pieces must sit inside <Match.Root>");
  return v;
}

function MatchRoot({ children, ...state }: MatchState & { children: ReactNode }) {
  return <MatchContext value={state}>{children}</MatchContext>;
}

function MatchName() {
  const { r } = useMatch();
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-sheet-2 text-xs font-semibold text-ink-2" aria-hidden>
        {initials(r.founder.name)}
      </span>
      <div className="min-w-0">
        <Link href={`/people/${encodeURIComponent(r.founder.id)}`} className="block truncate text-base font-semibold text-ink hover:underline">
          {r.founder.name}
        </Link>
        <p className="truncate text-sm text-ink-2">
          {r.founder.role} at <span className="text-ink">{r.startup.name}</span>
          {r.startup.city ? `, ${r.startup.city}` : ""}
        </p>
      </div>
    </div>
  );
}

function MatchChips() {
  const { r, baseline, now } = useMatch();
  const s = r.startup;
  const fresh = freshBadge(s, baseline, now);
  return (
    <div className="flex flex-wrap gap-1.5">
      {fresh ? <Chip tone="good" title={`Hiring last checked ${fmtDate(s.hiring.checked_at)}`}>{fresh}</Chip> : null}
      {s.hiring.signal === "engineering_roles" ? <Chip tone="good">Hiring engineers</Chip> : s.hiring.signal === "none" ? <Chip title={`No hiring signal found on ${fmtDate(s.hiring.checked_at)}`}>Watchlist</Chip> : null}
      {s.batch ? null : <Chip title={s.discovered_via ? `Found via ${s.discovered_via}, confirmed on its own site` : undefined}>Not YC</Chip>}
      <EmailStatusChip status={r.founder.email.status} />
    </div>
  );
}

function MatchReasons({ max = 3 }: { max?: number }) {
  const { r } = useMatch();
  if (!r.reasons.length) return <p className="text-sm text-ink-3">No shared facts yet. Ranked on similarity and hiring only.</p>;
  const [top, ...rest] = r.reasons;
  return (
    <div className="space-y-3">
      <div>
        <p className="mb-2 text-[0.95rem] leading-snug text-ink"><Why reason={top} /></p>
        <EvidenceThread reason={top} />
      </div>
      {rest.length ? (
        <ul className="space-y-1">
          {rest.slice(0, max - 1).map((x) => (
            <li key={x.signal} className="text-sm leading-snug text-ink-2">
              <Why reason={x} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function MatchActions() {
  const { r, busy, onWrite } = useMatch();
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <ButtonLink href={`/people/${encodeURIComponent(r.founder.id)}`} variant="quiet">
        Profile
      </ButtonLink>
      <Button variant="primary" onClick={onWrite} disabled={busy}>
        {busy ? "Writing…" : "Write email"}
      </Button>
    </div>
  );
}

function MatchHide() {
  const { r } = useMatch();
  return (
    <button type="button" onClick={() => db.dismissed.put({ id: r.startup.id, at: Date.now() })} className="text-xs text-ink-3 underline-offset-2 hover:text-ink hover:underline">
      Hide {r.startup.name}
    </button>
  );
}

/** List variant: a calm row, reasons in the middle, score and actions at the end. */
function MatchRow() {
  const { r } = useMatch();
  return (
    <li className="grid gap-4 px-5 py-6 md:grid-cols-[minmax(0,1fr)_auto] md:gap-8">
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <MatchName />
          <MatchChips />
        </div>
        <p className="text-sm text-pretty text-ink-2">{r.startup.one_liner}</p>
        <MatchReasons />
      </div>
      <div className="flex flex-row items-center justify-between gap-3 md:flex-col md:items-end">
        <ScoreBreakdown r={r} />
        <MatchActions />
        <MatchHide />
      </div>
    </li>
  );
}

/** Gallery variant: a bordered tile, the evidence thread is the picture. */
function MatchTile() {
  const { r } = useMatch();
  return (
    <li className="flex min-w-0 flex-col gap-4 rounded-xl border border-rule bg-sheet p-5">
      <div className="flex items-start justify-between gap-3">
        <MatchName />
        <ScoreBreakdown r={r} />
      </div>
      <p className="line-clamp-2 text-sm text-pretty text-ink-2">{r.startup.one_liner}</p>
      <MatchReasons max={1} />
      <div className="mt-auto space-y-3 border-t border-rule pt-4">
        <MatchChips />
        <div className="flex items-center justify-between gap-2">
          <MatchHide />
          <MatchActions />
        </div>
      </div>
    </li>
  );
}

const Match = { Root: MatchRoot, Row: MatchRow, Tile: MatchTile };

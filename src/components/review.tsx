"use client";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { type ReactNode, createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { aiStore } from "@/lib/ai";
import { db } from "@/lib/db";
import { draftText, generateDraft, rankedFor, regenerateSentence } from "@/lib/drafts";
import { findFounder, useFacts, useProfile, useStartups, useStore } from "@/lib/data";
import { type DraftCheck, MAX_WORDS, checkDraft } from "@/lib/email/check";
import { type FactBook, buildFactBook } from "@/lib/email/factbook";
import type { Draft as DraftRecord, Founder, Outreach, Profile, Startup, Tone, UserFact } from "@/lib/types";
import { CoachPanel } from "./coach-panel";
import { DeliverabilityPanel } from "./deliverability-panel";
import { ReplyPanel } from "./reply-panel";
import { useNow } from "@/lib/clock";
import { makePlan, nextDue, nextSendTime, sendWindow } from "@/lib/plan";
import { Button, ButtonLink, Chip, Empty, EmailStatusChip, PageHead, Skeleton, SourceLink } from "./ui";

const DAY = 86_400_000;
type SendResult = { deliveredTo: string; transport: string; notice: string; previewUrl?: string; mailpitUrl?: string; at: number };

function scoreTone(n: number): "good" | "warn" | "flag" {
  return n >= 85 ? "good" : n >= 60 ? "warn" : "flag";
}

type Item = { draft: DraftRecord; founder: Founder; startup: Startup; book: FactBook; check: DraftCheck };

/** Drafts with their fact books and checks: the state both draft screens share. */
export function useDraftItems() {
  const data = useStartups();
  const facts = useFacts();
  const profile = useProfile();
  const drafts = useLiveQuery(() => db.drafts.orderBy("updatedAt").reverse().toArray(), [], undefined);
  const pasted = useLiveQuery(() => db.pasted.toArray(), [], []);
  const built = useLiveQuery(() => db.built.toArray(), [], []);
  const outreach = useLiveQuery(() => db.outreach.toArray(), [], undefined);
  const items = useMemo(() => {
    if (!data || !drafts || !facts || !profile) return null;
    return drafts
      .map((d) => {
        const hit = findFounder(data, d.founderId);
        if (!hit) return null;
        const book = buildFactBook(profile, facts, hit.founder, hit.startup, { pasted: pasted?.find((p) => p.founderId === d.founderId)?.items, built });
        const check = checkDraft(d.sentences, book, { founderName: hit.founder.name, startupName: hit.startup.name, userName: profile.name });
        return { draft: d, ...hit, book, check };
      })
      .filter((x): x is Item => Boolean(x));
  }, [data, drafts, facts, profile, pasted, built]);
  return { items, outreach, profile, facts };
}

function useSelection(items: Item[] | null, base: string) {
  const params = useSearchParams();
  const router = useRouter();
  const selectedId = params.get("f");
  const current = items?.find((i) => i.draft.id === selectedId) ?? items?.[0] ?? null;
  const go = useCallback((id: string) => router.replace(`${base}?f=${encodeURIComponent(id)}`, { scroll: false }), [router, base]);
  const index = items && current ? items.findIndex((x) => x.draft.id === current.draft.id) : -1;
  return { current, go, index };
}

function NoDrafts({ title }: { title: string }) {
  return (
    <div>
      <PageHead title={title} />
      <Empty title="No drafts yet" action={<ButtonLink href="/matches" variant="primary">See your matches</ButtonLink>}>
        Pick someone in your matches and choose Write email. Each draft opens here, checked sentence by sentence.
      </Empty>
    </div>
  );
}

/** Compose: one draft, with every tool around it (coach, deliverability, follow-ups). */
export function Compose() {
  const { items, outreach, profile, facts } = useDraftItems();
  const { current, go, index } = useSelection(items, "/compose");
  if (!items || !outreach) return <div><PageHead title="Compose" /><Skeleton className="h-[32rem]" /></div>;
  if (items.length === 0 || !current) return <NoDrafts title="Compose" />;
  return (
    <div>
      <PageHead
        title="Compose"
        actions={
          items.length > 1 ? (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <ButtonLink href={`/review?f=${encodeURIComponent(current.draft.id)}`} variant="quiet">Review queue</ButtonLink>
              <label htmlFor="pick-draft" className="sr-only">Draft</label>
              <select id="pick-draft" value={current.draft.id} onChange={(e) => go(e.target.value)} className="max-w-[16rem] rounded-xl border border-rule bg-sheet px-3 py-2 text-sm text-ink">
                {items.map((x) => (
                  <option key={x.draft.id} value={x.draft.id}>
                    {x.founder.name}, {x.startup.name}
                  </option>
                ))}
              </select>
              <span className="text-xs tabular-nums text-ink-3">{index + 1} of {items.length}</span>
            </div>
          ) : null
        }
      >
        Every sentence must rest on a fact you can open. Anything that doesn&apos;t is marked, so you can fix it or cut it before the test send.
      </PageHead>
      <Draft.Root key={current.draft.id} item={current} profile={profile!} facts={facts!} outreach={outreach.find((o) => o.id === current.draft.id)}>
        <Draft.Letter />
        <Draft.Controls />
        <Draft.SendResult />
        <Draft.Coach />
        <Draft.Deliverability />
        <Draft.FollowUps />
        <Draft.Reply />
      </Draft.Root>
    </div>
  );
}

/** Review queue: every draft in a list, J/K to move, E/A/S on the open one. */
export function ReviewQueue() {
  const { items, outreach, profile, facts } = useDraftItems();
  const { current, go } = useSelection(items, "/review");

  // J/K move through drafts. E, A and S are handled by the open draft.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (!items || !current) return;
      const i = items.findIndex((x) => x.draft.id === current.draft.id);
      if (e.key === "j" && i < items.length - 1) go(items[i + 1].draft.id);
      if (e.key === "k" && i > 0) go(items[i - 1].draft.id);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [items, current, go]);

  if (!items || !outreach) return <div><PageHead title="Review queue" /><Skeleton className="h-[32rem]" /></div>;
  if (items.length === 0) return <NoDrafts title="Review queue" />;

  const avg = Math.round(items.reduce((n, x) => n + x.check.score, 0) / items.length);
  const flagged = items.filter((x) => x.check.score < 85).length;

  return (
    <div>
      <PageHead title="Review queue" actions={current ? <ButtonLink href={`/compose?f=${encodeURIComponent(current.draft.id)}`}>Open in Compose</ButtonLink> : null}>
        Go through your drafts one after another. <kbd className="rounded border border-rule px-1">J</kbd>/<kbd className="rounded border border-rule px-1">K</kbd> next and previous, <kbd className="rounded border border-rule px-1">E</kbd> edit,{" "}
        <kbd className="rounded border border-rule px-1">A</kbd> approve, <kbd className="rounded border border-rule px-1">S</kbd> send test.
      </PageHead>
      <div className="grid gap-6 lg:grid-cols-[17rem_1fr]">
        <aside aria-label="Drafts" className="lg:sticky lg:top-8 lg:self-start">
          <div className="mb-2 flex items-baseline justify-between text-xs text-ink-3">
            <span>
              {items.length} draft{items.length > 1 ? "s" : ""}, average quality {avg}
            </span>
            {flagged ? <span className="text-flag">{flagged} need work</span> : null}
          </div>
          <ol className="max-h-[70vh] divide-y divide-rule overflow-auto overscroll-contain rounded-xl border border-rule bg-sheet">
            {items.map((x) => {
              const o = outreach.find((y) => y.id === x.draft.id);
              const active = x.draft.id === current?.draft.id;
              return (
                <li key={x.draft.id}>
                  <button
                    type="button"
                    onClick={() => go(x.draft.id)}
                    aria-current={active ? "true" : undefined}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm ${active ? "bg-sheet-2 shadow-[inset_2px_0_0_var(--ink)]" : "hover:bg-sheet-2"}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-ink">{x.founder.name}</span>
                      <span className="block truncate text-xs text-ink-3">
                        {x.startup.name}
                        {o?.lastSend ? ", test sent" : x.draft.approved ? ", approved" : ""}
                      </span>
                    </span>
                    <Chip tone={scoreTone(x.check.score)} title="Quality score: facts, length, spam words, personalisation, one clear ask">
                      {x.check.score}
                    </Chip>
                  </button>
                </li>
              );
            })}
          </ol>
        </aside>
        {current ? (
          <Draft.Root key={current.draft.id} item={current} profile={profile!} facts={facts!} outreach={outreach.find((o) => o.id === current.draft.id)}>
            <Draft.Letter />
            <Draft.Controls />
            <Draft.SendResult />
          </Draft.Root>
        ) : null}
      </div>
    </div>
  );
}

type DraftState = Item & {
  profile: Profile;
  facts: UserFact[];
  outreach?: Outreach;
  ranked: ReturnType<typeof rankedFor>;
  names: string[];
  save: (patch: Partial<DraftRecord>) => Promise<unknown>;
  editing: number | null;
  setEditing: React.Dispatch<React.SetStateAction<number | null>>;
  text: string;
  setText: (s: string) => void;
  working: string | null;
  setWorking: React.Dispatch<React.SetStateAction<string | null>>;
  openFact: number | null;
  setOpenFact: React.Dispatch<React.SetStateAction<number | null>>;
  sendState: { status: "idle" | "sending" | "error"; error?: string };
  send: () => Promise<void>;
  sendBtn: React.RefObject<HTMLButtonElement | null>;
  sent: SendResult | null;
  lastSend: (Partial<SendResult> & { at: number; transport: string; notice: string; previewUrl?: string; mailpitUrl?: string }) | null;
  blocked: boolean;
  attempt: number;
  setAttempt: React.Dispatch<React.SetStateAction<number>>;
  bySentence: Map<number, DraftCheck["sentences"][number]>;
  now: number | null;
  win: ReturnType<typeof sendWindow>;
};
const DraftContext = createContext<DraftState | null>(null);
function useDraft(): DraftState {
  const v = use(DraftContext);
  if (!v) throw new Error("Draft pieces must sit inside <Draft.Root>");
  return v;
}

/** Holds one draft's state; the pieces below read it from context. */
function DraftRoot(props: { item: Item; profile: Profile; facts: UserFact[]; outreach?: Outreach; children: ReactNode }) {
  const { item, profile, facts, outreach } = props;
  const { draft, founder, startup, check } = item;
  const [editing, setEditing] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [working, setWorking] = useState<string | null>(null);
  const [sendState, setSendState] = useState<{ status: "idle" | "sending" | "error"; error?: string }>({ status: "idle" });
  const [sent, setSent] = useState<SendResult | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [openFact, setOpenFact] = useState<number | null>(null);
  const sendBtn = useRef<HTMLButtonElement>(null);
  const ranked = useMemo(() => rankedFor(founder, startup, facts, profile), [founder, startup, facts, profile]);

  const save = (patch: Partial<DraftRecord>) => db.drafts.put({ ...draft, ...patch, approved: patch.approved ?? false, updatedAt: Date.now() });
  const bySentence = new Map(check.sentences.map((s) => [s.index, s]));
  const now = useNow();
  const win = useMemo(() => sendWindow(startup), [startup]);
  const names = useMemo(() => [founder.name, startup.name, profile.name].filter(Boolean), [founder.name, startup.name, profile.name]);

  const send = useCallback(async () => {
    if (!profile.email) {
      setSendState({ status: "error", error: "Add your own email on the background page first. Test sends go only to you." });
      return;
    }
    setSendState({ status: "sending" });
    const res = await fetch("/api/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        subject: draft.subject,
        text: draftText(draft),
        userEmail: profile.email,
        userName: profile.name,
        founderName: founder.name,
        intendedTo: founder.email.display ?? undefined,
      }),
    }).catch((e) => ({ ok: false, json: async () => ({ error: String(e) }) }) as Response);
    const body = await res.json();
    if (!res.ok) return setSendState({ status: "error", error: body.error ?? "Send failed" });
    const at = Date.now();
    setSent({ ...body, at });
    setSendState({ status: "idle" });
    const cur = (await db.outreach.get(founder.id)) ?? { id: founder.id, founderId: founder.id, startupId: startup.id, stage: "drafted", events: [], notes: "", followUpDue: null };
    // The follow-up plan starts at the first send; later test sends keep it.
    const plan = cur.plan ?? makePlan(draft.followUps, at, sendWindow(startup));
    await db.outreach.put({
      ...cur,
      plan,
      stage: cur.stage === "drafted" ? "sent" : cur.stage,
      events: [...cur.events, { at, stage: "sent", note: `Test send to ${body.deliveredTo} via ${body.transport}` }],
      followUpDue: nextDue(plan) ?? at + 4 * DAY,
      lastSend: { at, deliveredTo: body.deliveredTo, transport: body.transport, previewUrl: body.previewUrl, messageId: body.messageId },
    });
  }, [draft, founder, startup, profile]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "e") {
        e.preventDefault();
        const first = check.sentences.find((s) => !s.ok)?.index ?? 1;
        setEditing(first);
        setText(draft.sentences[first]?.text ?? "");
      }
      if (e.key === "a") save({ approved: !draft.approved });
      if (e.key === "s") {
        e.preventDefault();
        sendBtn.current?.click();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft, check]);

  const lastSend = sent ?? (outreach?.lastSend ? { ...outreach.lastSend, notice: `Test mode: delivered to ${outreach.lastSend.deliveredTo}, not to ${founder.name}.` } : null);
  const blocked = check.sentences.some((s) => !s.ok);

  const value: DraftState = { ...item, profile, facts, outreach, ranked, names, save, editing, setEditing, text, setText, working, setWorking, openFact, setOpenFact, sendState, send, sendBtn, sent, lastSend, blocked, attempt, setAttempt, now, win, bySentence };
  return (
    <DraftContext value={value}>
      <article aria-label={`Draft to ${founder.name}`} className="min-w-0">
        {props.children}
      </article>
    </DraftContext>
  );
}

function DraftLetter() {
  const { draft, founder, startup, book, profile, facts, ranked, save, editing, setEditing, text, setText, working, setWorking, openFact, setOpenFact, sent, lastSend, attempt, setAttempt , bySentence } = useDraft();
  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span className="text-ink-2">To</span>
        <Link href={`/people/${encodeURIComponent(founder.id)}`} className="font-medium text-ink hover:underline">
          {founder.name}
        </Link>
        <span className="text-ink-2">at {startup.name}</span>
        <EmailStatusChip status={founder.email.status} confidence={founder.email.confidence} />
        <span className="text-xs text-ink-3">{founder.email.display ?? "no address on record"}</span>
      </div>

      <div className="letter relative overflow-hidden rounded-xl border border-rule px-5 py-6 sm:px-10">
        {lastSend ? <Postmark key={lastSend.at} at={lastSend.at} transport={lastSend.transport} fresh={Boolean(sent)} /> : null}
        <label className="block font-sans text-xs text-ink-3" htmlFor="subject">
          Subject
        </label>
        <div className="mt-1 flex flex-wrap items-center gap-2 sm:pr-28">
          <input
            id="subject"
            value={draft.subject}
            onChange={(e) => save({ subject: e.target.value })}
            className="min-w-0 flex-1 border-b border-rule bg-transparent py-1 font-serif text-lg text-ink outline-none focus-visible:border-ink focus-visible:border-b-2"
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 font-sans">
          {draft.subjectOptions
            .filter((s) => s !== draft.subject)
            .map((s) => (
              <button key={s} type="button" onClick={() => save({ subject: s })} className="rounded border border-rule px-2 py-0.5 text-xs text-ink-2 hover:border-ink-3 hover:text-ink">
                {s}
              </button>
            ))}
        </div>

        <div className="mt-6 max-w-[68ch] space-y-3 text-[1.05rem] leading-[1.75] text-ink">
          {draft.sentences.map((s, i) => {
            const c = bySentence.get(i);
            const bad = c && !c.ok;
            const isEdge = i === 0 || i === draft.sentences.length - 1;
            if (editing === i)
              return (
                <form
                  key={i}
                  className="font-sans"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const next = [...draft.sentences];
                    next[i] = { ...s, text: text.trim() };
                    save({ sentences: next });
                    setEditing(null);
                  }}
                >
                  <label className="sr-only" htmlFor={`s-${i}`}>
                    Edit sentence {i + 1}
                  </label>
                  <textarea
                    id={`s-${i}`}
                    autoFocus
                    value={text}
                    rows={3}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setEditing(null);
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        e.currentTarget.form?.requestSubmit();
                      }
                    }}
                    className="w-full rounded-md border border-rule bg-paper p-2 font-serif text-base"
                  />
                  <div className="mt-1 flex gap-2">
                    <Button type="submit" variant="secondary" className="py-1">
                      Save sentence
                    </Button>
                    <Button type="button" variant="quiet" className="py-1" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </div>
                </form>
              );
            return (
              <div key={i} className={`group relative ${isEdge ? "" : "-mx-2 rounded px-2"} ${openFact === i ? "bg-sheet-2" : ""}`}>
                <p className={bad ? "unsupported" : ""}>
                  <button type="button" onClick={() => setOpenFact(openFact === i ? null : i)} className="text-left" aria-expanded={openFact === i} title="Show the facts behind this sentence">
                    {s.text}
                  </button>
                </p>
                {bad ? (
                  <p className="mt-1 font-sans text-xs text-flag" role="alert">
                    Unsupported, edit or remove: {c!.problems.join("; ")}
                  </p>
                ) : null}
                {openFact === i ? (
                  <div className="mt-2 mb-1 rounded-md border border-rule bg-sheet p-3 font-sans text-xs leading-relaxed text-ink-2">
                    {s.factIds.length + (c?.autoCited.length ?? 0) === 0 ? (
                      <p>No facts cited. Greetings and sign-offs don't need any.</p>
                    ) : (
                      [...s.factIds, ...(c?.autoCited ?? []).filter((id) => !s.factIds.includes(id))].map((id) => {
                        const f = book.get(id);
                        return (
                          <p key={id} className="py-0.5">
                            <span className="text-ink-3">
                              {f ? (f.side === "you" ? "You" : founder.name.split(" ")[0]) : "Missing"}
                              {!s.factIds.includes(id) ? " (not cited, but backs a word here)" : ""}:{" "}
                            </span>
                            {f ? (
                              <>
                                <span className="text-ink">{f.evidence ? `“${f.evidence}”` : f.value}</span> ({f.url ? <SourceLink url={f.url}>{f.origin}</SourceLink> : f.origin})
                              </>
                            ) : (
                              `fact “${id}” doesn't exist`
                            )}
                          </p>
                        );
                      })
                    )}
                  </div>
                ) : null}
                {!isEdge ? (
                  <span className="absolute right-0 -top-7 z-10 hidden gap-0.5 rounded-md border border-rule bg-sheet p-0.5 font-sans shadow-sm group-focus-within:flex group-hover:flex">
                    <button
                      type="button"
                      className="rounded px-1.5 py-0.5 text-xs text-ink-3 hover:bg-sheet-2 hover:text-ink"
                      onClick={() => {
                        setEditing(i);
                        setText(s.text);
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="rounded px-1.5 py-0.5 text-xs text-ink-3 hover:bg-sheet-2 hover:text-ink disabled:opacity-50"
                      disabled={working !== null}
                      onClick={async () => {
                        setWorking(`s${i}`);
                        const alt = await regenerateSentence(draft, i, ranked, profile, facts, attempt);
                        setAttempt((a) => a + 1);
                        if (alt) {
                          const next = [...draft.sentences];
                          next[i] = alt;
                          await save({ sentences: next });
                        }
                        setWorking(null);
                      }}
                    >
                      {working === `s${i}` ? "…" : "Reword"}
                    </button>
                    <button
                      type="button"
                      className="rounded px-1.5 py-0.5 text-xs text-ink-3 hover:bg-flag-soft hover:text-flag"
                      onClick={() => save({ sentences: draft.sentences.filter((_, j) => j !== i) })}
                    >
                      Remove
                    </button>
                  </span>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

function DraftControls() {
  const { draft, founder, check, profile, facts, ranked, save, working, setWorking, sendState, send, sendBtn, blocked, now, win } = useDraft();
  const ai = useStore(aiStore);
  return (
    <>
      <div className="mt-4 grid gap-4 md:grid-cols-[1fr_auto]">
        <Checks check={check} generatedBy={draft.generatedBy} />
        <div className="flex flex-col gap-2 md:items-end">
          <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Tone">
            {(["warm", "direct", "formal"] as Tone[]).map((t) => (
              <button
                key={t}
                type="button"
                aria-pressed={draft.tone === t}
                disabled={working !== null}
                onClick={async () => {
                  setWorking("tone");
                  const d = await generateDraft(ranked, profile, facts, t);
                  await save({ ...d, id: draft.id });
                  setWorking(null);
                }}
                className={`rounded-full border px-3 py-1 text-sm capitalize ${draft.tone === t ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:border-ink-3"}`}
              >
                {t}
              </button>
            ))}
          </div>
          <p className="text-xs text-ink-3">{working === "tone" ? `Rewriting with ${ai.tier === "rules" ? "templates" : ai.tier}…` : "Changing tone rewrites the whole draft."}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <Button onClick={() => save({ approved: !draft.approved })} aria-pressed={draft.approved}>
              {draft.approved ? "Approved" : "Approve"}
            </Button>
            <Button ref={sendBtn} variant="primary" onClick={send} disabled={sendState.status === "sending" || blocked} title={blocked ? "Fix or remove the unsupported sentences first" : undefined}>
              {sendState.status === "sending" ? "Sending to you…" : "Send test to me"}
            </Button>
          </div>
          <p className="max-w-xs text-right text-xs text-ink-3" aria-live="polite">
            {sendState.status === "error" ? <span className="text-flag">{sendState.error}</span> : blocked ? "Fix the marked sentences to enable sending." : `Goes to ${profile.email || "your address"}, never to ${founder.name.split(" ")[0]}.`}
          </p>
          {now ? (
            <p className="max-w-xs text-right text-xs text-ink-3" title={win.why}>
              Best time for the real send: {win.label}. Next: {new Date(nextSendTime(win, now)).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: win.timezone })}.
            </p>
          ) : null}
        </div>
      </div>
    </>
  );
}

function DraftCoach() {
  const { draft, book, facts, ranked, names, save } = useDraft();
  return (
    <>
      <CoachPanel item={ranked} facts={facts} book={book} sentences={draft.sentences} names={names} onApply={(sentences) => save({ sentences })} />
    </>
  );
}

function DraftDeliverability() {
  const { draft, check, save } = useDraft();
  return (
    <>
      <DeliverabilityPanel subject={draft.subject} sentences={draft.sentences} check={check} onChange={(sentences) => save({ sentences })} />
    </>
  );
}

function DraftSendResult() {
  const { lastSend } = useDraft();
  return (
    <>
      {lastSend ? (
        <div role="status" className="mt-4 rounded-xl border border-rule bg-sheet p-4 text-sm text-ink">
          <p className="font-medium">{lastSend.notice}</p>
          <p className="mt-1 text-ink-2">
            Via {lastSend.transport === "ethereal" ? "Ethereal, a throwaway inbox that never delivers onward" : lastSend.transport === "mailpit" ? "Mailpit on this machine" : "your SMTP account, to your own address only"}.{" "}
            {"previewUrl" in lastSend && lastSend.previewUrl ? (
              <a href={lastSend.previewUrl} target="_blank" rel="noreferrer noopener" className="underline">
                Open the message
              </a>
            ) : null}
            {"previewUrl" in lastSend && lastSend.previewUrl ? (
              ". "
            ) : null}
            {"mailpitUrl" in lastSend && lastSend.mailpitUrl ? (
              <a href={lastSend.mailpitUrl} target="_blank" rel="noreferrer noopener" className="underline">
                Open Mailpit
              </a>
            ) : null}{" "}
            Logged in the tracker, follow-up due in 4 days.
          </p>
        </div>
      ) : null}
    </>
  );
}

function DraftFollowUps() {
  const { draft, outreach } = useDraft();
  return (
    <>
      <section aria-labelledby="fu-h" className="mt-8">
        <h2 id="fu-h" className="mb-3 text-base font-semibold">
          Follow-ups, if there's no reply
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          {draft.followUps.map((f, i) => (
            <div key={f.day} className="rounded-xl border border-rule bg-sheet p-4">
              <p className="text-xs text-ink-3">
                Day {f.day}
                {outreach?.plan?.steps[i] ? `, due ${new Date(outreach.plan.steps[i].due).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: outreach.plan.timezone })}` : ", planned from the first send"}
                {outreach?.plan?.stoppedAt ? ` (stopped: ${outreach.plan.stopReason})` : ""}
              </p>
              <p className="mt-1 font-serif text-[0.95rem] leading-relaxed text-ink">{f.body}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function DraftReply() {
  const { founder, startup, book, profile, outreach } = useDraft();
  return (
    <>
      <ReplyPanel founder={founder} startup={startup} book={book} userName={profile.name} outreach={outreach} />
    </>
  );
}

/** The draft as a compound component: each screen composes the pieces it needs. */
export const Draft = {
  Root: DraftRoot,
  Letter: DraftLetter,
  Controls: DraftControls,
  SendResult: DraftSendResult,
  Coach: DraftCoach,
  Deliverability: DraftDeliverability,
  FollowUps: DraftFollowUps,
  Reply: DraftReply,
};

function Checks({ check, generatedBy }: { check: DraftCheck; generatedBy: DraftRecord["generatedBy"] }) {
  const unsupported = check.sentences.filter((s) => !s.ok).length;
  const rows: { ok: boolean; text: string }[] = [
    { ok: unsupported === 0, text: unsupported ? `${unsupported} sentence${unsupported > 1 ? "s" : ""} not backed by facts` : "Every sentence is backed by a fact" },
    { ok: !check.overLimit, text: `${check.words} of ${MAX_WORDS} words` },
    { ok: check.spam.length === 0, text: check.spam.length ? `Spammy phrases: ${check.spam.join(", ")}` : "No spammy phrases" },
    { ok: check.personalised, text: check.personalised ? "Personal to them" : "Nothing specific to them yet" },
    { ok: check.hasAsk, text: check.hasAsk ? "One clear ask" : "No clear ask" },
  ];
  return (
    <div className="rounded-xl border border-rule bg-sheet p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm font-semibold">Checks</p>
        <Chip tone={scoreTone(check.score)}>Quality {check.score}</Chip>
      </div>
      <ul className="grid gap-1 text-sm sm:grid-cols-2">
        {rows.map((r) => (
          <li key={r.text} className={r.ok ? "text-ink-2" : "text-flag"}>
            <span aria-hidden className="mr-1.5">
              {r.ok ? "✓" : "!"}
            </span>
            {r.text}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs text-ink-3">Written by {generatedBy === "rules" ? "templates" : generatedBy === "ollama" ? "qwen2.5:7b on Ollama" : "the in-browser model"}, checked by rules either way.</p>
    </div>
  );
}

function Postmark({ at, transport, fresh }: { at: number; transport: string; fresh: boolean }) {
  const d = new Date(at);
  return (
    <div
      aria-hidden
      className={`postmark pointer-events-none absolute right-5 top-5 grid h-24 w-24 place-items-center text-center font-sans ${fresh ? "postmark-in" : ""}`}
    >
      <div className="leading-tight">
        <div className="text-[0.6rem] font-semibold tracking-wide">TEST MODE</div>
        <div className="my-0.5 border-y border-current py-0.5 font-serif text-sm">{d.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}</div>
        <div className="text-[0.6rem]">{transport === "ethereal" ? "ETHEREAL" : transport === "mailpit" ? "MAILPIT" : "TO YOU"}</div>
      </div>
    </div>
  );
}

"use client";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useNow } from "@/lib/clock";
import { nextDue, stopPlan, toIcs } from "@/lib/plan";
import { db } from "@/lib/db";
import { findFounder, useStartups } from "@/lib/data";
import type { Outreach, Stage } from "@/lib/types";
import { Button, ButtonLink, Empty, PageHead, Skeleton, fmtDate } from "./ui";

const DAY = 86_400_000;

export const STAGES: { id: Stage; label: string }[] = [
  { id: "drafted", label: "Drafted" },
  { id: "sent", label: "Sent (test)" },
  { id: "replied", label: "Replied" },
  { id: "call", label: "Call scheduled" },
  { id: "interviewing", label: "Interviewing" },
  { id: "closed", label: "Closed" },
];
const label = (s: Stage) => STAGES.find((x) => x.id === s)!.label;

type Row = Outreach & { name: string; startup: string };

function download(name: string, body: string, type: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([body], { type }));
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}
const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function isOverdue(o: Pick<Outreach, "followUpDue" | "stage">, now = Date.now()) {
  return o.followUpDue !== null && o.followUpDue < now && (o.stage === "sent" || o.stage === "drafted");
}

async function moveTo(o: Outreach, stage: Stage) {
  const at = Date.now();
  // Waiting on a reply after a send: remind in 4 days, then 5 more after the first nudge.
  const followUpDue = stage === "sent" ? at + 4 * DAY : stage === "replied" || stage === "call" || stage === "interviewing" || stage === "closed" ? null : o.followUpDue;
  const done = stage === "replied" || stage === "call" || stage === "interviewing" || stage === "closed";
  const plan = done ? stopPlan(o.plan, `moved to ${label(stage)}`, at) : o.plan;
  await db.outreach.put({ ...o, stage, plan, followUpDue: done ? null : (nextDue(plan) ?? followUpDue), events: [...o.events, { at, stage }] });
}

/** Reminders for planned follow-ups that aren't done or stopped. */
function exportIcs(rows: Row[], only?: string) {
  const events = rows
    .filter((r) => r.plan && !r.plan.stoppedAt && (!only || r.id === only))
    .flatMap((r) =>
      r.plan!.steps
        .filter((s) => !s.done)
        .map((s) => ({ uid: `${r.id}-day${s.day}`, at: s.due, title: `Follow up with ${r.name}, ${r.startup} (day ${s.day})`, body: `Send window: ${r.plan!.window}.\n\nDraft:\n${s.body}\n\nWarmline doesn't send this; you do.` })),
    );
  download(`warmline-follow-ups${only ? `-${only}` : ""}.ics`, toIcs(events, Date.now()), "text/calendar");
}

async function markStep(r: Outreach, day: number) {
  if (!r.plan) return;
  const plan = { ...r.plan, steps: r.plan.steps.map((s) => (s.day === day ? { ...s, done: !s.done } : s)) };
  await db.outreach.put({ ...r, plan, followUpDue: nextDue(plan) });
}

export function Tracker() {
  const data = useStartups();
  const all = useLiveQuery(() => db.outreach.toArray(), [], undefined);
  const [view, setView] = useState<"board" | "table">("board");

  const loaded = useMemo(() => {
    if (!all || !data) return null;
    const rows: Row[] = all.map((o) => {
      const hit = findFounder(data, o.founderId);
      return { ...o, name: hit?.founder.name ?? o.founderId, startup: hit?.startup.name ?? o.startupId };
    });
    return { rows };
  }, [all, data]);
  const now = useNow();

  if (!loaded)
    return (
      <div>
        <PageHead step="Step 4 of 4" title="Track outreach" />
        <Skeleton className="h-80" />
      </div>
    );

  const { rows } = loaded;
  if (rows.length === 0)
    return (
      <div>
        <PageHead step="Step 4 of 4" title="Track outreach" />
        <Empty title="Nothing to track yet" action={<ButtonLink href="/people" variant="primary">Find people</ButtonLink>}>
          Each email you draft lands here. Move it along by hand as things happen; Warmline doesn't track opens.
        </Empty>
      </div>
    );

  const count = (s: Stage) => rows.filter((r) => r.stage === s).length;
  const sentEver = rows.filter((r) => r.events.some((e) => e.stage === "sent")).length;
  const replied = rows.filter((r) => ["replied", "call", "interviewing"].includes(r.stage) || r.events.some((e) => e.stage === "replied")).length;
  const overdue = rows.filter((r) => isOverdue(r, now)).length;

  const exportCsv = () => {
    const head = ["founder", "startup", "stage", "follow_up_due", "last_test_send", "notes", "history"];
    const lines = rows.map((r) =>
      [r.name, r.startup, label(r.stage), r.followUpDue ? new Date(r.followUpDue).toISOString() : "", r.lastSend ? new Date(r.lastSend.at).toISOString() : "", r.notes, r.events.map((e) => `${new Date(e.at).toISOString()} ${e.stage}`).join("; ")]
        .map(csvCell)
        .join(","),
    );
    download(`warmline-outreach-${new Date().toISOString().slice(0, 10)}.csv`, [head.join(","), ...lines].join("\n"), "text/csv");
  };

  return (
    <div>
      <PageHead
        step="Step 4 of 4"
        title="Track outreach"
        actions={
          <>
            <Button variant="quiet" onClick={exportCsv}>
              Export CSV
            </Button>
            <Button variant="quiet" onClick={() => download(`warmline-outreach-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(rows, null, 2), "application/json")}>
              Export JSON
            </Button>
            <Button variant="quiet" onClick={() => exportIcs(rows)} title="Calendar reminders for every planned follow-up that's still open. Nothing is sent automatically.">
              Reminders (.ics)
            </Button>
          </>
        }
      >
        Move people along by hand when something happens. There's no open or click tracking: no pixels in your emails.
      </PageHead>

      <dl className="mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-rule bg-rule sm:grid-cols-4">
        {[
          { k: "In progress", v: rows.filter((r) => r.stage !== "closed").length },
          { k: "Test-sent", v: sentEver },
          { k: "Reply rate", v: sentEver ? `${Math.round((replied / sentEver) * 100)}%` : "–" },
          { k: "Follow-ups overdue", v: overdue, flag: overdue > 0 },
        ].map((s) => (
          <div key={s.k} className="bg-sheet px-4 py-3">
            <dt className="text-xs text-ink-3">{s.k}</dt>
            <dd className={`font-serif text-2xl tabular-nums ${s.flag ? "text-accent" : "text-ink"}`}>{s.v}</dd>
          </div>
        ))}
      </dl>

      <div className="mb-4 flex gap-1" role="tablist" aria-label="View">
        {(["board", "table"] as const).map((v) => (
          <button key={v} role="tab" type="button" aria-selected={view === v} onClick={() => setView(v)} className={`rounded-md px-3 py-1.5 text-sm capitalize ${view === v ? "bg-sheet text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}>
            {v}
          </button>
        ))}
      </div>

      {view === "board" ? (
        <div className="grid auto-cols-[minmax(10.5rem,1fr)] grid-flow-col gap-3 overflow-x-auto pb-4">
          {STAGES.map((s) => (
            <section
              key={s.id}
              aria-label={s.label}
              className="min-h-40 rounded-lg bg-sheet-2/60 p-2"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                const id = e.dataTransfer.getData("text/plain");
                const o = rows.find((r) => r.id === id);
                if (o && o.stage !== s.id) moveTo(o, s.id);
              }}
            >
              <h2 className="flex justify-between px-1.5 pb-2 text-sm font-medium text-ink-2">
                {s.label}
                <span className="tabular-nums text-ink-3">{count(s.id)}</span>
              </h2>
              <ul className="space-y-2">
                {rows
                  .filter((r) => r.stage === s.id)
                  .map((r) => (
                    <Card key={r.id} r={r} now={now} />
                  ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-rule">
          <table className="w-full min-w-[44rem] bg-sheet text-sm">
            <thead className="text-left text-xs text-ink-3">
              <tr className="border-b border-rule">
                <th className="px-4 py-2 font-medium">Founder</th>
                <th className="px-4 py-2 font-medium">Stage</th>
                <th className="px-4 py-2 font-medium">Follow-up due</th>
                <th className="px-4 py-2 font-medium">Last change</th>
                <th className="px-4 py-2 font-medium">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-2.5">
                    <Link className="text-ink hover:underline" href={`/people/${encodeURIComponent(r.founderId)}`}>
                      {r.name}
                    </Link>
                    <span className="block text-xs text-ink-3">{r.startup}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <StageSelect r={r} />
                  </td>
                  <td className={`px-4 py-2.5 tabular-nums ${isOverdue(r, now) ? "font-medium text-accent" : "text-ink-2"}`}>{r.followUpDue ? `${fmtDate(r.followUpDue)}${isOverdue(r, now) ? ", overdue" : ""}` : "–"}</td>
                  <td className="px-4 py-2.5 text-ink-2">{fmtDate(r.events.at(-1)?.at)}</td>
                  <td className="px-4 py-2.5">
                    <Notes r={r} />
          {r.plan && !r.plan.stoppedAt ? (
            <ul className="space-y-1 text-xs">
              {r.plan.steps.map((s) => (
                <li key={s.day} className="flex items-center gap-2">
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={s.done} onChange={() => markStep(r, s.day)} />
                    Day {s.day}, {fmtDate(s.due)}
                  </label>
                </li>
              ))}
              <li>
                <button type="button" className="underline" onClick={() => exportIcs([r], r.id)}>
                  Add to calendar (.ics)
                </button>
              </li>
            </ul>
          ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StageSelect({ r }: { r: Outreach }) {
  return (
    <select aria-label={`Stage for ${r.founderId}`} value={r.stage} onChange={(e) => moveTo(r, e.target.value as Stage)} className="rounded border border-rule bg-paper px-1.5 py-1 text-sm">
      {STAGES.map((s) => (
        <option key={s.id} value={s.id}>
          {s.label}
        </option>
      ))}
    </select>
  );
}

function Notes({ r }: { r: Outreach }) {
  const [v, setV] = useState(r.notes);
  return (
    <input
      aria-label="Notes"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== r.notes && db.outreach.put({ ...r, notes: v })}
      placeholder="Add a note"
      className="w-full min-w-40 rounded border border-transparent bg-transparent px-1.5 py-1 hover:border-rule focus:border-rule"
    />
  );
}

function Card({ r, now }: { r: Row; now: number }) {
  const [open, setOpen] = useState(false);
  const late = isOverdue(r, now);
  return (
    <li draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", r.id)} className={`rounded-md border bg-sheet p-3 text-sm shadow-sm ${late ? "border-accent" : "border-rule"}`}>
      <Link href={`/review?f=${encodeURIComponent(r.founderId)}`} className="font-medium text-ink hover:underline">
        {r.name}
      </Link>
      <p className="text-xs text-ink-3">{r.startup}</p>
      {r.followUpDue ? <p className={`mt-1.5 text-xs ${late ? "font-medium text-accent" : "text-ink-2"}`}>{late ? "Follow-up overdue since" : "Follow up"} {fmtDate(r.followUpDue)}</p> : null}
      {r.plan ? (
        <p className="mt-1 text-xs text-ink-3">
          {r.plan.stoppedAt ? `Follow-ups stopped: ${r.plan.stopReason}` : `Follow-ups: ${r.plan.steps.map((s) => `day ${s.day}${s.done ? " ✓" : ""}`).join(", ")}`}
        </p>
      ) : null}
      {r.notes ? <p className="mt-1.5 line-clamp-2 text-xs text-ink-2">{r.notes}</p> : null}
      <div className="mt-2 flex items-center gap-2">
        <StageSelect r={r} />
        <button type="button" className="text-xs text-ink-3 hover:text-ink" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? "Hide" : "Notes"}
        </button>
      </div>
      {open ? (
        <div className="mt-2 space-y-2">
          <Notes r={r} />
          {r.plan && !r.plan.stoppedAt ? (
            <ul className="space-y-1 text-xs">
              {r.plan.steps.map((s) => (
                <li key={s.day} className="flex items-center gap-2">
                  <label className="flex items-center gap-1">
                    <input type="checkbox" checked={s.done} onChange={() => markStep(r, s.day)} />
                    Day {s.day}, {fmtDate(s.due)}
                  </label>
                </li>
              ))}
              <li>
                <button type="button" className="underline" onClick={() => exportIcs([r], r.id)}>
                  Add to calendar (.ics)
                </button>
              </li>
            </ul>
          ) : null}
          <ol className="space-y-0.5 text-xs text-ink-3">
            {r.events.map((e, i) => (
              <li key={i}>
                {fmtDate(e.at)}: {label(e.stage)}
                {e.note ? `, ${e.note}` : ""}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </li>
  );
}

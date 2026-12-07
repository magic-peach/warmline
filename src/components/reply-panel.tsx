"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { aiStore } from "@/lib/ai";
import { useStore } from "@/lib/data";
import { db } from "@/lib/db";
import { checkDraft } from "@/lib/email/check";
import type { FactBook } from "@/lib/email/factbook";
import { stopPlan } from "@/lib/plan";
import { type Classification, INTENT_LABEL, answerFor, classifyReply, nextStep } from "@/lib/replies";
import type { Founder, Outreach, Startup } from "@/lib/types";
import { fmtDate } from "./ui";

/** Paste a founder's reply: classified, explained, logged in the tracker, with an answer draft. Browser only. */
export function ReplyPanel({ founder, startup, book, userName, outreach }: { founder: Founder; startup: Startup; book: FactBook; userName: string; outreach?: Outreach }) {
  const ai = useStore(aiStore);
  const logged = useLiveQuery(() => db.replies.where("founderId").equals(founder.id).sortBy("at"), [founder.id], []);
  const [text, setText] = useState("");
  const [result, setResult] = useState<Classification | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const first = founder.name.split(" ")[0];
  const answer = result ? answerFor(result.intent, first, startup.name) : [];
  const check = result ? checkDraft(answer.map((t) => ({ text: t, factIds: [] })), book, { founderName: founder.name, startupName: startup.name, userName }) : null;
  const answerOk = check ? check.sentences.every((s) => s.ok) : false;

  return (
    <section aria-labelledby="reply-h" className="mt-8 rounded-xl border border-rule bg-sheet p-4">
      <h2 id="reply-h" className="text-base font-semibold">
        Got a reply? Paste it here
      </h2>
      <p className="mt-1 text-xs text-ink-3">
        Classified by {ai.tier === "ollama" ? "Ollama (it must quote the reply; otherwise rules decide)" : "rules"}. The reply stays in this browser. Logging it stops the planned follow-ups.
      </p>
      {logged?.length ? (
        <ul className="mt-3 space-y-1 text-sm">
          {logged.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline gap-2">
              <span className="rounded-full bg-sheet-2 px-2 text-xs text-ink">{INTENT_LABEL[r.intent]}</span>
              <span className="text-ink-2">{fmtDate(r.at)}</span>
              <span className="text-xs text-ink-3">because: {r.why}</span>
              <button type="button" className="text-xs text-ink-3 underline" onClick={() => db.replies.delete(r.id)}>
                Delete
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <label className="mt-3 block">
        <span className="sr-only">Their reply</span>
        <textarea name="reply" autoComplete="off" value={text} onChange={(e) => (setText(e.target.value), setResult(null))} rows={3} placeholder={`Paste ${first}'s reply…`} className="w-full rounded border border-rule bg-paper p-2 text-sm" />
      </label>
      <button
        type="button"
        disabled={!text.trim() || busy}
        className="mt-2 rounded-full border border-ink px-3 py-1 text-sm text-ink hover:bg-ink hover:text-paper disabled:opacity-40"
        onClick={async () => {
          setBusy(true);
          setResult(await classifyReply(text, ai.tier === "ollama"));
          setBusy(false);
        }}
      >
        {busy ? "Reading…" : "Classify"}
      </button>
      {result ? (
        <div className="mt-3 space-y-2 text-sm" aria-live="polite">
          <p>
            <span className="rounded-full bg-sheet-2 px-2 py-0.5 text-ink">{INTENT_LABEL[result.intent]}</span>{" "}
            <span className="text-ink-2">because of {result.why.map((w) => `“${w}”`).join(", ")}</span> <span className="text-xs text-ink-3">({result.by === "rules" ? "rules" : result.by})</span>
          </p>
          <p className="text-ink-2">Next: {nextStep(result, text, 0).step}</p>
          <div className="rounded border border-rule bg-paper p-3">
            <p className="text-xs text-ink-3">Answer draft {answerOk ? "(passes the checks)" : "(has unsupported words; edit before sending)"}</p>
            <p className="mt-1 font-serif text-[0.95rem] leading-relaxed text-ink">
              Hi {first},<br />
              {answer.join(" ")}
              <br />
              {userName || "[your name]"}
            </p>
            <button
              type="button"
              className="mt-1 text-xs underline"
              onClick={async () => {
                await navigator.clipboard.writeText(`Hi ${first},\n\n${answer.join(" ")}\n\n${userName}`);
                setCopied(true);
              }}
            >
              {copied ? "Copied" : "Copy"}
            </button>
            <span className="ml-2 text-xs text-ink-3">You send it yourself.</span>
          </div>
          <button
            type="button"
            className="rounded-full bg-ink px-3 py-1 text-sm text-paper"
            onClick={async () => {
              const at = Date.now();
              const ns = nextStep(result, text, at);
              await db.replies.put({ id: `${founder.id}:${at}`, founderId: founder.id, text, intent: result.intent, why: result.why.join("; "), by: result.by === "webllm" ? "rules" : result.by, at });
              const cur: Outreach = outreach ?? { id: founder.id, founderId: founder.id, startupId: startup.id, stage: "sent", events: [], notes: "" , followUpDue: null };
              await db.outreach.put({
                ...cur,
                stage: ns.stage,
                followUpDue: ns.followUpDue,
                plan: stopPlan(cur.plan, `Reply logged: ${INTENT_LABEL[result.intent].toLowerCase()}`, at),
                events: [...cur.events, { at, stage: ns.stage, note: `Reply: ${INTENT_LABEL[result.intent]}` }],
              });
              setText("");
              setResult(null);
            }}
          >
            Log reply in the tracker
          </button>
        </div>
      ) : null}
    </section>
  );
}

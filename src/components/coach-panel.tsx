"use client";
import { useMemo } from "react";
import { applyTip, coachTips } from "@/lib/coach";
import type { BookFact, FactBook } from "@/lib/email/factbook";
import type { Ranked } from "@/lib/match/score";
import type { DraftSentence, UserFact } from "@/lib/types";
import { SourceLink } from "./ui";

function FactRef({ f }: { f: BookFact }) {
  return (
    <span className="text-ink-2">
      <span className="text-ink">{f.value.length > 70 ? `${f.value.slice(0, 70)}…` : f.value}</span>{" "}
      <span className="text-ink-3">({f.url ? <SourceLink url={f.url} /> : f.origin})</span>
    </span>
  );
}

/** Up to five fact-backed tips; Apply inserts the sentence before the ask and the checker re-runs. */
export function CoachPanel(props: { item: Ranked; facts: UserFact[]; book: FactBook; sentences: DraftSentence[]; names: string[]; onApply: (s: DraftSentence[]) => void }) {
  const { item, facts, book, sentences, names, onApply } = props;
  const tips = useMemo(() => coachTips(item, facts, book, sentences, names), [item, facts, book, sentences, names]);
  return (
    <section aria-labelledby="coach-h" className="mt-8">
      <h2 id="coach-h" className="text-base font-semibold">
        Pitch coach
      </h2>
      <p className="mt-1 max-w-prose text-sm text-ink-2">
        Each tip pairs a fact about you with a fact about {item.startup.name}. Apply adds the sentence before your ask, and the checks run again.
      </p>
      {tips.length === 0 ? (
        <p className="mt-3 text-sm text-ink-3">No more tips: this draft already uses every fact you share with {item.startup.name}. Add facts on the background page to get more.</p>
      ) : (
        <ul className="mt-3 grid gap-3 md:grid-cols-2">
          {tips.map((t) => (
            <li key={t.id} className="flex flex-col rounded-lg border border-rule bg-sheet p-4">
              <p className="font-medium text-ink">{t.title}</p>
              <p className="mt-1 text-sm text-ink-2">{t.why}</p>
              <dl className="mt-2 space-y-1 text-xs">
                <div>
                  <dt className="inline text-ink-3">You: </dt>
                  <dd className="inline">
                    <FactRef f={t.you} />
                  </dd>
                </div>
                <div>
                  <dt className="inline text-ink-3">Them: </dt>
                  <dd className="inline">
                    <FactRef f={t.them} />
                  </dd>
                </div>
              </dl>
              <p className="mt-2 font-serif text-[0.95rem] leading-relaxed text-ink">“{t.sentence.text}”</p>
              <button
                type="button"
                onClick={() => onApply(applyTip(sentences, t))}
                className="mt-3 self-start rounded-full border border-ink px-3 py-1 text-sm text-ink hover:bg-ink hover:text-paper"
              >
                Apply tip
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

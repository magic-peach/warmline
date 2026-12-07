"use client";
import { useSearchParams, useRouter } from "next/navigation";
import { ReplyPanel } from "./reply-panel";
import { useDraftItems } from "./review";
import { Tracker } from "./tracker";

/** Outreach: the tracker (board, table, follow-up plan, .ics) and the reply classifier. */
export function Outreach() {
  return (
    <div>
      <Tracker />
      <Replies />
    </div>
  );
}

function Replies() {
  const { items, outreach, profile } = useDraftItems();
  const params = useSearchParams();
  const router = useRouter();
  if (!items || !outreach || !profile) return null;
  const sent = items.filter((x) => outreach.find((o) => o.id === x.draft.id)?.lastSend);
  if (sent.length === 0) return null;
  const pick = sent.find((x) => x.draft.id === params.get("reply")) ?? sent[0];
  return (
    <section aria-labelledby="replies-h" className="mt-14 border-t border-rule pt-10">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="replies-h" className="text-xl font-semibold tracking-tight text-ink">
            Sort a reply
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-pretty text-ink-2">Paste what someone wrote back. Warmline names the intent, moves the tracker, and drafts an answer from the same facts.</p>
        </div>
        {sent.length > 1 ? (
          <label className="text-sm text-ink-2">
            <span className="sr-only">Reply from</span>
            <select
              value={pick.draft.id}
              onChange={(e) => router.replace(`/outreach?reply=${encodeURIComponent(e.target.value)}`, { scroll: false })}
              className="rounded-xl border border-rule bg-sheet px-3 py-2 text-sm text-ink"
            >
              {sent.map((x) => (
                <option key={x.draft.id} value={x.draft.id}>
                  {x.founder.name}, {x.startup.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <ReplyPanel key={pick.draft.id} founder={pick.founder} startup={pick.startup} book={pick.book} userName={profile.name} outreach={outreach.find((o) => o.id === pick.draft.id)} />
    </section>
  );
}

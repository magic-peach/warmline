"use client";
import { useState } from "react";
import { type DomainLine, deliverability, explainDomain, fixExclamations, lookupDomain } from "@/lib/deliverability";
import type { DraftCheck } from "@/lib/email/check";
import type { DraftSentence } from "@/lib/types";

export function DeliverabilityPanel(props: { subject: string; sentences: DraftSentence[]; check: DraftCheck; userEmail: string; onChange: (s: DraftSentence[]) => void }) {
  const { subject, sentences, check, userEmail, onChange } = props;
  const r = deliverability(subject, sentences, check);
  const [domain, setDomain] = useState(userEmail.split("@")[1] ?? "");
  const [result, setResult] = useState<{ domain: string; lines: DomainLine[] } | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <section aria-labelledby="deliv-h" className="mt-8 grid gap-4 md:grid-cols-2">
      <div className="rounded-lg border border-rule bg-sheet p-4">
        <div className="flex items-baseline justify-between">
          <h2 id="deliv-h" className="text-base font-semibold">
            Deliverability
          </h2>
          <span className={`rounded-full px-2 py-0.5 text-xs ${r.score >= 85 ? "bg-good-soft text-good" : r.score >= 60 ? "bg-warn-soft text-warn" : "bg-flag-soft text-flag"}`}>Score {r.score}</span>
        </div>
        <p className="mt-1 text-xs text-ink-3">What spam filters and busy readers react to. Rules only; separate from the fact check.</p>
        <ul className="mt-3 space-y-2 text-sm">
          {r.items.map((i) => (
            <li key={i.id} className="grid grid-cols-[1.1rem_1fr] gap-1">
              <span aria-hidden className={i.ok ? "text-good" : "text-flag"}>
                {i.ok ? "✓" : "!"}
              </span>
              <span>
                <span className="text-ink">{i.label}</span> <span className="text-ink-3">· {i.detail}</span>
                {i.fix ? <span className="block text-xs text-ink-2">{i.fix}</span> : null}
                {i.id === "bangs" && !i.ok ? (
                  <button type="button" className="mt-1 text-xs underline underline-offset-2" onClick={() => onChange(fixExclamations(sentences))}>
                    Replace them with full stops
                  </button>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <form
        className="rounded-lg border border-rule bg-sheet p-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const d = domain.trim().toLowerCase().replace(/^.*@/, "");
          if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)) return setResult({ domain: d, lines: [{ name: "Provider", ok: false, text: "That doesn't look like a domain, e.g. example.com." }] });
          setBusy(true);
          const recs = explainDomain(d, null).length === 1 && explainDomain(d, null)[0].ok ? null : await lookupDomain(d);
          setResult({ domain: d, lines: explainDomain(d, recs) });
          setBusy(false);
        }}
      >
        <h2 className="text-base font-semibold">Check my sending domain</h2>
        <p className="mt-1 text-xs text-ink-3">Looks up SPF, DKIM (common selectors) and DMARC over DNS-over-HTTPS (Cloudflare). Only the domain name is sent.</p>
        <div className="mt-3 flex gap-2">
          <label className="flex-1">
            <span className="sr-only">Domain you send from</span>
            <input value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yourdomain.com" className="w-full rounded border border-rule bg-paper px-2 py-1 text-sm" />
          </label>
          <button type="submit" disabled={busy} className="rounded-full border border-ink px-3 py-1 text-sm text-ink hover:bg-ink hover:text-paper disabled:opacity-50">
            {busy ? "Checking…" : "Check"}
          </button>
        </div>
        {result ? (
          <ul className="mt-3 space-y-2 text-sm" aria-live="polite">
            {result.lines.map((l) => (
              <li key={l.name}>
                <span className={l.ok === true ? "text-good" : l.ok === false ? "text-flag" : "text-ink-2"}>{l.name === "Provider" ? result.domain : l.name}</span>
                <span className="text-ink-2">: {l.text}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </form>
    </section>
  );
}

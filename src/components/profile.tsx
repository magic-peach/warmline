"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useParams, useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { createDraft, rankedFor } from "@/lib/drafts";
import { db } from "@/lib/db";
import { findFounder, useFacts, useProfile, useStartups } from "@/lib/data";
import { SIGNAL_LABELS, type Signal, WEIGHTS } from "@/lib/match/score";
import type { EmailStep, Founder, Startup } from "@/lib/types";
import { Button, ButtonLink, Chip, Empty, EmailStatusChip, PageHead, Provenance, Skeleton, SourceLink, emailHelp, fmtDate, initials } from "./ui";

const STEP_LABEL: Record<EmailStep["step"], string> = {
  public: "Published by the company",
  pattern: "Address pattern",
  syntax: "Syntax",
  mx: "Mail server (MX)",
  provider: "Mail provider",
  smtp: "SMTP mailbox check",
  catch_all: "Catch-all test",
};
const RESULT_MARK: Record<EmailStep["result"], { mark: string; cls: string; label: string }> = {
  pass: { mark: "✓", cls: "text-good", label: "passed" },
  fail: { mark: "×", cls: "text-flag", label: "failed" },
  skipped: { mark: "–", cls: "text-ink-3", label: "skipped" },
  info: { mark: "i", cls: "text-ink-2", label: "information" },
};

export function EmailAudit({ founder }: { founder: Founder }) {
  const e = founder.email;
  return (
    <section aria-labelledby="audit-h" className="rounded-lg border border-rule bg-sheet p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 id="audit-h" className="text-base font-semibold">
          Email, and how it was checked
        </h2>
        <EmailStatusChip status={e.status} confidence={e.confidence} />
      </div>
      <p className="font-serif text-lg text-ink">{e.status === "not_checked" ? "Not checked yet" : e.display ?? "No address found"}</p>
      <p className="mt-1 text-xs leading-relaxed text-ink-2">{emailHelp(e.status)}</p>
      {e.status !== "public" && e.display ? (
        <p className="mt-1 text-xs leading-relaxed text-ink-3">Guessed addresses are masked here on purpose. Warmline never sends to them; test sends go to you.</p>
      ) : null}
      {e.channel ? (
        <p className="mt-3 text-sm text-ink-2">
          The company publishes <span className="text-ink">{e.channel.address}</span> (<SourceLink url={e.channel.source_url}>where</SourceLink>). A team inbox is often the more polite first contact.
        </p>
      ) : null}
      {e.steps.length ? (
        <ol className="mt-4 space-y-2 border-t border-rule pt-4">
          {e.steps.map((s, i) => (
            <li key={i} className="grid grid-cols-[1.25rem_9.5rem_1fr] gap-2 text-sm">
              <span className={`font-semibold ${RESULT_MARK[s.result].cls}`} aria-label={RESULT_MARK[s.result].label}>
                {RESULT_MARK[s.result].mark}
              </span>
              <span className="text-ink-2">{STEP_LABEL[s.step]}</span>
              <span className="min-w-0 break-words text-ink">
                {s.detail} {s.source_url ? <SourceLink url={s.source_url}>source</SourceLink> : null}
              </span>
            </li>
          ))}
        </ol>
      ) : null}
      {e.checked_at ? <p className="mt-3 text-xs text-ink-3">Checked {fmtDate(e.checked_at)}</p> : null}
    </section>
  );
}

function ResearchCard({ s, f }: { s: Startup; f: Founder }) {
  const notes: { text: string; url: string; when?: string }[] = [];
  notes.push({ text: s.one_liner, url: s.sources[0]?.url ?? f.source_url, when: s.sources[0]?.retrieved_at });
  if (s.batch) notes.push({ text: `Y Combinator ${s.batch}${s.founded_year ? `, founded ${s.founded_year}` : ""}${s.team_size ? `, team of ${s.team_size}` : ""}`, url: f.source_url, when: f.retrieved_at });
  if (s.hiring.roles.length)
    notes.push({
      text: `Hiring: ${s.hiring.roles.slice(0, 3).map((r) => r.title).join("; ")}${s.hiring.roles.length > 3 ? ` and ${s.hiring.roles.length - 3} more` : ""}`,
      url: s.hiring.jobs_url ?? s.hiring.careers_url ?? f.source_url,
      when: s.hiring.checked_at,
    });
  else notes.push({ text: `No open engineering role found when checked`, url: s.hiring.careers_url ?? s.website ?? f.source_url, when: s.hiring.checked_at });
  for (const t of s.tech_hints.slice(0, 3)) notes.push({ text: `Uses ${t.value}${t.evidence ? `: “${t.evidence}”` : ""}`, url: t.source_url });
  for (const e of f.education) notes.push({ text: `${f.name.split(" ")[0]} studied at ${e.value}`, url: e.source_url });
  for (const c of f.companies) notes.push({ text: `${f.name.split(" ")[0]} worked at ${c.value}`, url: c.source_url });

  return (
    <section aria-labelledby="research-h" className="rounded-lg border border-rule bg-sheet p-5">
      <h2 id="research-h" className="mb-3 text-base font-semibold">
        Research notes
      </h2>
      <ol className="space-y-2.5">
        {notes.map((n, i) => (
          <li key={i} className="grid grid-cols-[1.5rem_1fr] text-sm leading-relaxed">
            <span className="text-ink-3 tabular-nums">{i + 1}</span>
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
      <p className="mt-4 text-xs text-ink-3">Every line links to the public page it was read from. Nothing here is inferred.</p>
    </section>
  );
}

export function FounderProfile() {
  const { id } = useParams<{ id: string }>();
  const founderId = decodeURIComponent(id);
  const data = useStartups();
  const facts = useFacts();
  const profile = useProfile();
  const router = useRouter();
  const hasDraft = useLiveQuery(() => db.drafts.get(founderId).then(Boolean), [founderId], false);
  const [busy, setBusy] = useState(false);

  const hit = useMemo(() => (data ? findFounder(data, founderId) : null), [data, founderId]);
  const ranked = useMemo(() => (hit && facts && profile ? rankedFor(hit.founder, hit.startup, facts, profile) : null), [hit, facts, profile]);

  if (!data) return <Skeleton className="h-96" />;
  if (!hit)
    return (
      <Empty title="That founder isn't in the database" action={<ButtonLink href="/people">Back to people</ButtonLink>}>
        The link may be from an older version of the data.
      </Empty>
    );
  const { founder: f, startup: s } = hit;

  return (
    <div>
      <PageHead
        title={f.name}
        actions={
          <>
            <ButtonLink href="/people" variant="quiet">
              All people
            </ButtonLink>
            <Button
              variant="primary"
              disabled={busy || !ranked}
              onClick={async () => {
                setBusy(true);
                if (!hasDraft && ranked && profile && facts) await createDraft(ranked, profile, facts);
                router.push(`/review?f=${encodeURIComponent(f.id)}`);
              }}
            >
              {hasDraft ? "Open draft" : busy ? "Writing…" : "Write email"}
            </Button>
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-sheet-2 text-sm font-semibold text-ink-2" aria-hidden>
            {initials(f.name)}
          </span>
          <span>
            {f.role} at {s.website ? <SourceLink url={s.website}>{s.name}</SourceLink> : s.name}
            {s.city ? `, ${s.city}` : ""}
          </span>
          {f.technical ? <Chip>Technical founder</Chip> : null}
          {f.links.linkedin ? <SourceLink url={f.links.linkedin}>LinkedIn</SourceLink> : null}
          {f.links.twitter ? <SourceLink url={f.links.twitter}>X</SourceLink> : null}
        </div>
      </PageHead>

      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-6">
          <section aria-labelledby="why-h" className="rounded-lg border border-rule bg-sheet p-5">
            <div className="mb-3 flex items-baseline justify-between">
              <h2 id="why-h" className="text-base font-semibold">
                Why they're relevant to you
              </h2>
              {ranked ? <span className="font-serif text-2xl tabular-nums">{Math.round(ranked.score)}</span> : null}
            </div>
            {!ranked ? (
              <Skeleton className="h-24" />
            ) : ranked.reasons.length === 0 ? (
              <p className="text-sm text-ink-2">Nothing specific in common yet. Add more facts on the background page.</p>
            ) : (
              <ul className="space-y-2">
                {ranked.reasons.map((r) => (
                  <li key={r.signal} className="font-serif text-base leading-snug">
                    <Provenance label={r.text}>
                      {r.userFacts.map((u) => (
                        <span key={u.id} className="block">
                          You: {u.value} ({u.origin.type === "form" ? "added by you" : `CV line ${u.origin.line}`})
                        </span>
                      ))}
                      {r.theirFacts.map((t, i) => (
                        <span key={i} className="block">
                          Them: {t.evidence ?? t.value} {t.source_url ? <SourceLink url={t.source_url} /> : null}
                        </span>
                      ))}
                    </Provenance>
                  </li>
                ))}
              </ul>
            )}
            {ranked ? (
              <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-1 border-t border-rule pt-4 text-xs text-ink-2 sm:grid-cols-3">
                {(Object.keys(WEIGHTS) as Signal[]).map((k) => (
                  <div key={k} className="flex justify-between gap-2">
                    <dt>{SIGNAL_LABELS[k]}</dt>
                    <dd className="tabular-nums text-ink">{ranked.parts[k].toFixed(1)}</dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </section>

          <section aria-labelledby="about-h" className="rounded-lg border border-rule bg-sheet p-5">
            <h2 id="about-h" className="mb-2 text-base font-semibold">
              {s.name}
            </h2>
            <p className="text-sm leading-relaxed text-ink-2">{s.description || s.one_liner}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {s.rationale_tags.map((t) => (
                <Chip key={t}>{t.replace(/-/g, " ")}</Chip>
              ))}
            </div>
            {f.bio ? (
              <>
                <h3 className="mt-5 mb-1 text-sm font-semibold">{f.name.split(" ")[0]}'s bio</h3>
                <p className="font-serif text-[0.95rem] leading-relaxed text-ink">
                  {f.bio} <span className="font-sans text-xs text-ink-3">[<SourceLink url={f.source_url} />, {fmtDate(f.retrieved_at)}]</span>
                </p>
              </>
            ) : null}
            {s.founders.length > 1 ? (
              <p className="mt-4 text-sm text-ink-2">
                Co-founders:{" "}
                {s.founders
                  .filter((o) => o.id !== f.id)
                  .map((o, i) => (
                    <span key={o.id}>
                      {i ? ", " : ""}
                      <a className="text-ink underline decoration-rule underline-offset-2" href={`/people/${encodeURIComponent(o.id)}`}>
                        {o.name}
                      </a>
                    </span>
                  ))}
              </p>
            ) : null}
          </section>
        </div>
        <div className="space-y-6">
          <ResearchCard s={s} f={f} />
          <EmailAudit founder={f} />
        </div>
      </div>
    </div>
  );
}

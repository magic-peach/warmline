"use client";
import { useEffect, useMemo, useState } from "react";
import { useStartups } from "@/lib/data";
import type { EmailStatus, Founder, StartupDb } from "@/lib/types";
import { Chip, EmailStatusChip, Skeleton, SourceLink, emailHelp, fmtDate } from "./ui";

type Report = {
  generated_at: string;
  founders_checked: number;
  domains: number;
  pages_read: number;
  pages_blocked_by_robots: number;
  port25: string;
  status_counts: Partial<Record<EmailStatus, number>>;
  founders_with_published_team_address: number;
  providers: Record<string, number>;
};

const ORDER: EmailStatus[] = ["public", "verified", "likely", "listed", "unknown", "invalid", "not_checked"];

export function DataPage() {
  const data = useStartups();
  const [report, setReport] = useState<Report | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    fetch("/data/emails-report.json")
      .then((r) => (r.ok ? r.json() : null))
      .then(setReport)
      .catch(() => setReport(null));
  }, []);

  const counts = useMemo(() => {
    if (!data) return null;
    const by: Record<string, number> = {};
    const tags: Record<string, number> = {};
    const hiring: Record<string, number> = {};
    for (const s of data.startups) {
      for (const t of s.rationale_tags) tags[t] = (tags[t] ?? 0) + 1;
      hiring[s.hiring.signal] = (hiring[s.hiring.signal] ?? 0) + 1;
      for (const f of s.founders) by[f.email.status] = (by[f.email.status] ?? 0) + 1;
    }
    return { by, tags, hiring };
  }, [data]);

  if (!data || !counts) return <Skeleton className="h-96" />;
  const shown = data.startups.filter((s) => `${s.name} ${s.one_liner} ${s.city} ${s.founders.map((f) => f.name).join(" ")}`.toLowerCase().includes(q.toLowerCase()));

  return (
    <div>
      <header className="mb-6">
        <h2 id="data-h" className="text-xl font-semibold tracking-tight text-ink">Data and sources</h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-pretty text-ink-2">
        {data.counts.startups} early-stage Indian software startups and {data.counts.founders} founders, chosen by a written rule and a script, from public pages only. Built {fmtDate(data.generated_at)}.{data.hiring_checked_at ? ` Hiring last checked ${fmtDate(data.hiring_checked_at)} by the daily refresh; the hosted copy shows the data from its last deploy.` : ""}
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-2">
        <section aria-labelledby="sel-h" className="rounded-xl border border-rule bg-sheet p-5">
          <h3 id="sel-h" className="mb-2 text-base font-semibold">
            How startups were chosen
          </h3>
          <p className="text-sm leading-relaxed text-ink-2">{data.criteria}</p>
          <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
            <div>
              <dt className="text-xs text-ink-3">Hiring engineers</dt>
              <dd className="text-xl font-semibold tabular-nums">{counts.hiring.engineering_roles ?? 0}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Hiring, other roles</dt>
              <dd className="text-xl font-semibold tabular-nums">{counts.hiring.hiring ?? 0}</dd>
            </div>
            <div>
              <dt className="text-xs text-ink-3">Watchlist, no signal</dt>
              <dd className="text-xl font-semibold tabular-nums">{counts.hiring.none ?? 0}</dd>
            </div>
          </dl>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {Object.entries(counts.tags)
              .sort((a, b) => b[1] - a[1])
              .map(([t, n]) => (
                <Chip key={t}>
                  {t.replace(/-/g, " ")} {n}
                </Chip>
              ))}
          </div>
        </section>

        <section aria-labelledby="em-h" className="rounded-xl border border-rule bg-sheet p-5">
          <h3 id="em-h" className="mb-2 text-base font-semibold">
            Founder emails
          </h3>
          <table className="w-full text-sm">
            <caption className="sr-only">Founder email status counts</caption>
            <tbody className="divide-y divide-rule">
              {ORDER.filter((s) => counts.by[s]).map((s) => (
                <tr key={s}>
                  <td className="py-1.5 pr-3">
                    <EmailStatusChip status={s} />
                  </td>
                  <td className="py-1.5 pr-3 text-right font-medium tabular-nums">{counts.by[s]}</td>
                  <td className="py-1.5 text-xs text-ink-2">{emailHelp(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {report ? (
            <p className="mt-3 text-xs leading-relaxed text-ink-3">
              Last run {fmtDate(report.generated_at)}: {report.founders_checked} founders at {report.domains} domains, {report.pages_read} public company pages read, {report.pages_blocked_by_robots} skipped for robots.txt.
              Outbound port 25 was {report.port25}, so no mailbox was SMTP-checked and nothing is marked verified. {report.founders_with_published_team_address} founders' companies publish a team inbox
              (hello@, founders@…), shown on their profile.
            </p>
          ) : null}
        </section>
      </div>

      <EmailAuditTable startups={data.startups} />

      <section aria-labelledby="all-h" className="mt-10">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
          <h3 id="all-h" className="text-lg font-semibold">
            Every startup, with its sources
          </h3>
          <input name="filter" type="search" autoComplete="off" spellCheck={false} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter startups" placeholder="Filter by name, city or founder…" className="rounded-md border border-rule bg-sheet px-3 py-1.5 text-sm" />
        </div>
        <div className="overflow-x-auto rounded-lg border border-rule">
          <table className="w-full min-w-[48rem] bg-sheet text-sm">
            <thead className="text-left text-xs text-ink-3">
              <tr className="border-b border-rule">
                <th className="px-4 py-2 font-medium">Startup</th>
                <th className="px-4 py-2 font-medium">City</th>
                <th className="px-4 py-2 font-medium">Batch</th>
                <th className="px-4 py-2 font-medium">Team</th>
                <th className="px-4 py-2 font-medium">Founders</th>
                <th className="px-4 py-2 font-medium">Sources</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-rule">
              {shown.map((s) => (
                <tr key={s.id} className="align-top">
                  <td className="px-4 py-2.5">
                    <span className="text-ink">{s.name}</span>
                    <span className="block max-w-xs text-xs text-ink-3">{s.one_liner}</span>
                  </td>
                  <td className="px-4 py-2.5 text-ink-2">{s.city ?? "–"}</td>
                  <td className="px-4 py-2.5 text-ink-2">{s.batch ?? "Not YC"}</td>
                  <td className="px-4 py-2.5 tabular-nums text-ink-2">{s.team_size ?? "–"}</td>
                  <td className="px-4 py-2.5">
                    {s.founders.map((f) => (
                      <a key={f.id} href={`/people/${encodeURIComponent(f.id)}`} className="block text-ink hover:underline">
                        {f.name}
                      </a>
                    ))}
                  </td>
                  <td className="px-4 py-2.5 text-xs">
                    {s.sources.map((src) => (
                      <span key={src.url} className="block">
                        <SourceLink url={src.url}>{src.what}</SourceLink> <span className="text-ink-3">{fmtDate(src.retrieved_at)}</span>
                      </span>
                    ))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function EmailAuditTable({ startups }: { startups: StartupDb["startups"] }) {
  const [status, setStatus] = useState<EmailStatus | "all">("all");
  const rows = startups.flatMap((s) => s.founders.filter((f) => f.email.status !== "not_checked").map((f) => ({ s, f })));
  const shown = rows.filter((r) => status === "all" || r.f.email.status === status);
  const step = (f: Founder, k: string) => f.email.steps.find((x) => x.step === k);
  return (
    <section aria-labelledby="audit-all-h" className="mt-10">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
        <h3 id="audit-all-h" className="text-lg font-semibold">
          Email finder audit, every founder checked
        </h3>
        <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by status">
          {(["all", "public", "likely", "listed", "unknown", "invalid"] as const).map((s) => (
            <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={`rounded-full border px-3 py-1 text-xs capitalize ${status === s ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:border-ink-3"}`}>
              {s === "unknown" ? "unverified guess" : s}
            </button>
          ))}
        </div>
      </div>
      <div className="overflow-x-auto rounded-lg border border-rule">
        <table className="w-full min-w-[56rem] bg-sheet text-sm">
          <thead className="text-left text-xs text-ink-3">
            <tr className="border-b border-rule">
              <th className="px-4 py-2 font-medium">Founder</th>
              <th className="px-4 py-2 font-medium">Status</th>
              <th className="px-4 py-2 font-medium">Address shown</th>
              <th className="px-4 py-2 font-medium">Evidence</th>
              <th className="px-4 py-2 font-medium">MX and provider</th>
              <th className="px-4 py-2 font-medium">SMTP</th>
              <th className="px-4 py-2 font-medium">Team inbox</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-rule">
            {shown.map(({ s, f }) => {
              const ev = f.email.status === "public" ? step(f, "public") : step(f, "pattern");
              return (
                <tr key={f.id} className="align-top">
                  <td className="px-4 py-2.5">
                    <a href={`/people/${encodeURIComponent(f.id)}`} className="text-ink hover:underline">
                      {f.name}
                    </a>
                    <span className="block text-xs text-ink-3">{s.name}</span>
                  </td>
                  <td className="px-4 py-2.5">
                    <EmailStatusChip status={f.email.status} confidence={f.email.confidence} />
                  </td>
                  <td className="px-4 py-2.5 text-ink-2">{f.email.display ?? "–"}</td>
                  <td className="max-w-xs px-4 py-2.5 text-xs text-ink-2">
                    {ev?.detail ?? "–"} {ev?.source_url ? <SourceLink url={ev.source_url}>source</SourceLink> : null}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-ink-2">
                    {step(f, "mx")?.result === "pass" ? "✓ " : "× "}
                    {step(f, "provider")?.detail ?? step(f, "mx")?.detail}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-ink-3">{step(f, "smtp")?.result === "skipped" ? "not run" : step(f, "smtp")?.result}</td>
                  <td className="px-4 py-2.5 text-xs">{f.email.channel ? (f.email.channel.source_url ? <SourceLink url={f.email.channel.source_url}>{f.email.channel.address}</SourceLink> : <span title={f.email.channel.origin}>{f.email.channel.address} <span className="text-ink-3">(listed)</span></span>) : <span className="text-ink-3">–</span>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

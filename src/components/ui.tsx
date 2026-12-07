"use client";
import Link from "next/link";
import { type ComponentProps, type ReactNode, useEffect, useId, useRef, useState } from "react";
import type { EmailStatus } from "@/lib/types";

type Variant = "primary" | "secondary" | "quiet" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-ink text-paper border border-ink hover:bg-ink-2 hover:border-ink-2",
  secondary: "bg-sheet text-ink border border-rule hover:border-ink-3",
  quiet: "text-ink-2 hover:text-ink hover:bg-sheet-2 border border-transparent",
  danger: "text-flag border border-transparent hover:bg-flag-soft",
};

export function Button({ variant = "secondary", className = "", ...p }: ComponentProps<"button"> & { variant?: Variant }) {
  return (
    <button
      {...p}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-[background-color,border-color,color] disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${className}`}
    />
  );
}

export function ButtonLink({ href, variant = "secondary", className = "", children }: { href: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium ${variants[variant]} ${className}`}>
      {children}
    </Link>
  );
}

export function Chip({ children, tone = "plain", title }: { children: ReactNode; tone?: "plain" | "good" | "warn" | "flag" | "accent"; title?: string }) {
  const t = {
    plain: "bg-sheet-2 text-ink-2",
    good: "bg-good-soft text-good",
    warn: "bg-warn-soft text-warn",
    flag: "bg-flag-soft text-flag",
    accent: "bg-accent-soft text-accent-text",
  }[tone];
  return (
    <span title={title} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium whitespace-nowrap ${t}`}>
      {children}
    </span>
  );
}

const EMAIL_LABEL: Record<EmailStatus, { label: string; tone: "good" | "warn" | "plain" | "flag"; mark: string; help: string }> = {
  public: { label: "Public", tone: "good", mark: "●", help: "Published by the company itself; source linked." },
  verified: { label: "Verified", tone: "good", mark: "●", help: "The mail server accepted it and the domain is not catch-all." },
  likely: { label: "Likely", tone: "warn", mark: "◐", help: "Pattern learned from a real address at this domain, and the domain receives mail. Not SMTP-verified." },
  listed: { label: "Listed (unverified)", tone: "plain", mark: "◌", help: "A community list gives this address. It passed syntax, MX and company-domain checks, but nobody has verified it." },
  unknown: { label: "Masked guess", tone: "plain", mark: "○", help: "Shown masked. Most common pattern for the domain; no address at the domain to learn from, no SMTP check possible." },
  invalid: { label: "Undeliverable", tone: "flag", mark: "×", help: "The domain has no mail server, or the address was rejected." },
  not_checked: { label: "Not checked", tone: "plain", mark: "–", help: "The email pipeline has not run for this founder." },
};

export function EmailStatusChip({ status, confidence }: { status: EmailStatus; confidence?: number }) {
  const e = EMAIL_LABEL[status];
  return (
    <Chip tone={e.tone} title={e.help}>
      <span aria-hidden>{e.mark}</span>
      {e.label}
      {confidence !== undefined && status !== "not_checked" ? <span className="opacity-70">· {Math.round(confidence * 100)}%</span> : null}
    </Chip>
  );
}
export const emailHelp = (s: EmailStatus) => EMAIL_LABEL[s].help;
export const emailLabel = (s: EmailStatus) => EMAIL_LABEL[s].label;

/** A small disclosure that shows where a fact came from. Opens on click or keyboard. */
export function Provenance({ label, children, className = "" }: { label: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  return (
    <span ref={ref} className={`relative inline ${className}`}>
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)} className="cited cursor-help text-left">
        {label}
      </button>
      {open ? (
        <span id={id} role="note" className="absolute left-0 top-full z-30 mt-1.5 block w-80 max-w-[80vw] rounded-md border border-rule bg-sheet p-3 font-sans text-xs leading-relaxed text-ink-2 shadow-lg">
          {children}
        </span>
      ) : null}
    </span>
  );
}

export function SourceLink({ url, children }: { url: string; children?: ReactNode }) {
  let host = url;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    /* keep raw */
  }
  return (
    <a href={url} target="_blank" rel="noreferrer noopener" className="text-ink-2 underline decoration-rule underline-offset-2 hover:text-ink hover:decoration-ink-3">
      {children ?? host}
    </a>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <p className="text-xl font-semibold tracking-tight text-ink">{title}</p>
      {children ? <div className="mt-2 text-sm leading-relaxed text-ink-2">{children}</div> : null}
      {action ? <div className="mt-6 flex justify-center gap-3">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

/** Page heading. `step` is accepted for old callers but no longer shown: no eyebrow labels. */
export function PageHead({ title, children, actions }: { step?: string; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4 pb-2">
      <div className="max-w-2xl">
        <h1 className="text-2xl font-semibold leading-tight tracking-[-0.015em] text-ink sm:text-3xl">{title}</h1>
        {children ? <div className="mt-3 text-base leading-relaxed text-pretty text-ink-2">{children}</div> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function fmtDate(iso: string | number | null | undefined) {
  if (!iso) return "unknown date";
  const d = new Date(iso);
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

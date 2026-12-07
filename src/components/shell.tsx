"use client";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { aiStore, detectAi, loadWebLlm, setForceRules } from "@/lib/ai";
import { useStore } from "@/lib/data";
import { db, exportAll, importAll, resetAll } from "@/lib/db";
import { CommandPalette } from "./command-palette";

const STEPS = [
  { href: "/", label: "Your background", key: "facts" },
  { href: "/people", label: "Find people", key: "people" },
  { href: "/review", label: "Review and send", key: "drafts" },
  { href: "/track", label: "Track outreach", key: "outreach" },
] as const;

function useProgress() {
  return useLiveQuery(
    async () => ({ facts: await db.facts.count(), drafts: await db.drafts.count(), outreach: await db.outreach.where("stage").notEqual("drafted").count() }),
    [],
    { facts: 0, drafts: 0, outreach: 0 },
  );
}

export function AiBadge({ compact = false }: { compact?: boolean }) {
  const ai = useStore(aiStore);
  useEffect(() => {
    detectAi();
  }, []);
  const label = !ai.checked ? "Checking AI" : ai.tier === "ollama" ? `Ollama · ${ai.ollama.model ?? "local"}` : ai.tier === "webllm" ? "In-browser model" : "Rules and templates";
  const dot = ai.tier === "rules" ? "bg-ink-3" : "bg-good";
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-ink-2 hover:bg-sheet-2">
        <span className={`h-2 w-2 shrink-0 rounded-full ${dot}`} aria-hidden />
        <span className="truncate">{compact ? (ai.tier === "rules" ? "Rules" : ai.tier === "ollama" ? "Ollama" : "WebLLM") : label}</span>
      </button>
      {open ? (
        <div className="absolute bottom-full left-0 z-40 mb-2 w-72 rounded-md border border-rule bg-sheet p-4 text-xs leading-relaxed text-ink-2 shadow-lg">
          <p className="mb-2 font-medium text-ink">Which AI is writing</p>
          <ul className="space-y-2">
            <li>
              <b className="text-ink">Ollama</b>: {ai.ollama.available ? `on, ${ai.ollama.model}` : `not available (${ai.ollama.reason ?? "not checked"})`}
            </li>
            <li>
              <b className="text-ink">In-browser model</b>, experimental ({ai.webllm.model}), rewords single sentences:{" "}
              {!ai.webgpu
                ? "needs WebGPU, which this browser lacks"
                : ai.webllm.status === "ready"
                  ? "loaded"
                  : ai.webllm.status === "loading"
                    ? `loading ${Math.round(ai.webllm.progress * 100)}%`
                    : ai.webllm.status === "error"
                      ? `failed: ${ai.webllm.text}`
                      : "not loaded (about 1 GB, downloaded once and cached by the browser)"}
            </li>
            <li>
              <b className="text-ink">Rules and templates</b>: always on as the fallback. Every draft is checked the same way whichever tier wrote it.
            </li>
          </ul>
          {ai.webgpu && ai.webllm.status === "idle" && !ai.ollama.available ? (
            <button type="button" onClick={() => loadWebLlm()} className="mt-3 w-full rounded border border-rule px-2 py-1.5 text-ink hover:border-ink-3">
              Download the in-browser model
            </button>
          ) : null}
          {ai.webllm.status === "loading" ? (
            <div className="mt-3 h-1.5 overflow-hidden rounded bg-sheet-2" role="progressbar" aria-valuenow={Math.round(ai.webllm.progress * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full bg-accent transition-[width]" style={{ width: `${ai.webllm.progress * 100}%` }} />
            </div>
          ) : null}
          {ai.tier !== "rules" ? (
            <button type="button" onClick={() => setForceRules(true)} className="mt-2 text-ink-3 underline">
              Use rules only
            </button>
          ) : ai.ollama.available || ai.webllm.status === "ready" ? (
            <button type="button" onClick={() => setForceRules(false)} className="mt-2 text-ink-3 underline">
              Use the model again
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const themeListeners = new Set<() => void>();
function subscribeTheme(l: () => void) {
  themeListeners.add(l);
  return () => themeListeners.delete(l);
}

function ThemeToggle() {
  const dark = useSyncExternalStore(subscribeTheme, () => document.documentElement.classList.contains("dark"), () => false);
  return (
    <button
      type="button"
      onClick={() => {
        const next = !dark;
        document.documentElement.classList.toggle("dark", next);
        localStorage.setItem("theme", next ? "dark" : "light");
        themeListeners.forEach((l) => l());
      }}
      className="rounded-md px-2 py-1.5 text-xs text-ink-2 hover:bg-sheet-2"
      aria-label={dark ? "Switch to light theme" : "Switch to dark theme"}
    >
      {dark ? "Light" : "Dark"}
    </button>
  );
}

function DataMenu() {
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState("");
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 px-2 text-xs text-ink-3">
      <button
        type="button"
        className="hover:text-ink"
        onClick={async () => {
          const blob = new Blob([JSON.stringify(await exportAll(), null, 2)], { type: "application/json" });
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = `warmline-${new Date().toISOString().slice(0, 10)}.json`;
          a.click();
          URL.revokeObjectURL(a.href);
        }}
      >
        Export
      </button>
      <button type="button" className="hover:text-ink" onClick={() => file.current?.click()}>
        Import
      </button>
      <button
        type="button"
        className="hover:text-ink"
        onClick={async () => {
          if (confirm("Delete your profile, facts, drafts and tracker from this browser?")) {
            await resetAll();
            setMsg("Cleared");
          }
        }}
      >
        Reset
      </button>
      <input
        ref={file}
        type="file"
        accept="application/json"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          try {
            await importAll(JSON.parse(await f.text()));
            setMsg("Imported");
          } catch (err) {
            setMsg(err instanceof Error ? err.message : "Import failed");
          }
          e.target.value = "";
        }}
      />
      {msg ? <span role="status">{msg}</span> : null}
    </div>
  );
}

function StepNav() {
  const path = usePathname();
  const progress = useProgress();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const done = (key: string) => (key === "facts" ? progress.facts > 0 : key === "drafts" ? progress.drafts > 0 : key === "outreach" ? progress.outreach > 0 : progress.facts > 0);
  return (
        <nav aria-label="Steps" className="overflow-x-auto px-3 pb-3 lg:mt-6 lg:overflow-visible lg:px-3">
          <ol className="flex gap-1 lg:flex-col">
            {STEPS.map((s, i) => (
              <li key={s.href}>
                <Link
                  href={s.href}
                  aria-current={active(s.href) ? "page" : undefined}
                  className={`flex items-center gap-3 whitespace-nowrap rounded-md px-2.5 py-2 text-sm ${active(s.href) ? "bg-sheet text-ink shadow-[inset_2px_0_0_var(--accent)]" : "text-ink-2 hover:bg-sheet-2 hover:text-ink"}`}
                >
                  <span
                    className={`grid h-5 w-5 shrink-0 place-items-center rounded-full border text-[0.7rem] tabular-nums ${done(s.key) ? "border-ink bg-ink text-paper" : "border-rule text-ink-3"}`}
                    aria-hidden
                  >
                    {done(s.key) ? "✓" : i + 1}
                  </span>
                  {s.label}
                </Link>
              </li>
            ))}
          </ol>
          <div className="mt-1 hidden border-t border-rule pt-3 lg:mt-4 lg:block">
            <Link href="/data" aria-current={active("/data") ? "page" : undefined} className={`block rounded-md px-2.5 py-2 text-sm ${active("/data") ? "bg-sheet text-ink" : "text-ink-2 hover:bg-sheet-2 hover:text-ink"}`}>
              The data and how it's checked
            </Link>
          </div>
        </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-sheet focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="border-b border-rule bg-paper lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:border-b-0 lg:border-r">
        <div className="flex items-center justify-between px-5 py-4 lg:block lg:px-5 lg:pt-7">
          <Link href="/" className="group inline-flex items-baseline gap-2">
            <span className="font-serif text-xl tracking-tight text-ink">Warmline</span>
          </Link>
          <p className="mt-1 hidden text-xs leading-snug text-ink-3 lg:block">Cold emails to Indian startup founders, built from what you share.</p>
          <div className="flex items-center gap-1 lg:hidden">
            <AiBadge compact />
            <ThemeToggle />
          </div>
        </div>
        <Suspense fallback={<div className="h-12 lg:h-56" />}>
          <StepNav />
        </Suspense>
        <div className="mt-auto hidden space-y-2 border-t border-rule px-3 py-4 lg:block">
          <AiBadge />
          <div className="flex items-center justify-between">
            <DataMenu />
            <ThemeToggle />
          </div>
          <p className="px-2 text-[0.7rem] leading-snug text-ink-3">
            Your CV and drafts stay in this browser. Sends are test-only. <kbd className="rounded border border-rule px-1">⌘K</kbd> for commands.
          </p>
        </div>
      </aside>
      <main id="main" className="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
      <CommandPalette />
    </div>
  );
}

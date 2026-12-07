"use client";
import { useLiveQuery } from "dexie-react-hooks";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { aiStore, detectAi, loadWebLlm, setForceRules } from "@/lib/ai";
import { useStore } from "@/lib/data";
import { db, exportAll, importAll, resetAll } from "@/lib/db";
import { CommandPalette } from "./command-palette";

/** One screen per job. Founder pages light up Matches; the review queue is its own item. */
const NAV = [
  { href: "/", label: "Start", short: "Start", key: "facts", also: [] as string[] },
  { href: "/matches", label: "Matches", short: "Matches", key: "people", also: ["/people"] },
  { href: "/compose", label: "Compose", short: "Compose", key: "drafts", also: [] },
  { href: "/review", label: "Review queue", short: "Review", key: "drafts", also: [] },
  { href: "/outreach", label: "Outreach", short: "Outreach", key: "outreach", also: ["/track"] },
  { href: "/tools", label: "Tools", short: "Tools", key: "tools", also: ["/data"] },
] as const;
const MOBILE = ["/", "/matches", "/compose", "/outreach", "/tools"];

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
          <AiDetails />
        </div>
      ) : null}
    </div>
  );
}

/** Which AI tier writes, and the switches between them. Shown in the badge popover and on Tools. */
export function AiDetails() {
  const ai = useStore(aiStore);
  return (
    <>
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
    </>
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

export function DataMenu() {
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

function useActive() {
  const path = usePathname();
  return (n: (typeof NAV)[number]) => (n.href === "/" ? path === "/" : path.startsWith(n.href) || n.also.some((x) => path.startsWith(x)));
}

function SideNav() {
  const active = useActive();
  const progress = useProgress();
  const count = (key: string) => (key === "facts" ? progress.facts : key === "drafts" ? progress.drafts : key === "outreach" ? progress.outreach : 0);
  return (
    <nav aria-label="Main" className="mt-8 px-3">
      <ul className="space-y-0.5">
        {NAV.map((n) => {
          const on = active(n);
          const c = count(n.key);
          return (
            <li key={n.href}>
              <Link
                href={n.href}
                aria-current={on ? "page" : undefined}
                className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm transition-colors ${on ? "bg-sheet font-semibold text-ink ring-1 ring-rule" : "text-ink-2 hover:bg-sheet-2 hover:text-ink"}`}
              >
                {n.label}
                {c > 0 && n.key !== "facts" ? <span className="text-xs font-normal tabular-nums text-ink-3">{c}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function TabBar() {
  const isActive = useActive();
  const path = usePathname();
  // The review queue has no tab of its own on phones; it belongs to Compose.
  const active = (n: (typeof NAV)[number]) => isActive(n) || (n.href === "/compose" && path.startsWith("/review"));
  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-rule bg-sheet/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <ul className="grid grid-cols-5">
        {NAV.filter((n) => MOBILE.includes(n.href)).map((n) => {
          const on = active(n);
          return (
            <li key={n.href}>
              <Link href={n.href} aria-current={on ? "page" : undefined} className={`flex h-14 flex-col items-center justify-center gap-1 text-xs ${on ? "font-semibold text-ink" : "text-ink-3"}`}>
                <span aria-hidden className={`h-1 w-5 rounded-full ${on ? "bg-ink" : "bg-transparent"}`} />
                {n.short}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[14.5rem_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-sheet focus:px-3 focus:py-2">
        Skip to content
      </a>
      <aside className="sticky top-0 z-30 border-b border-rule bg-paper/95 backdrop-blur lg:flex lg:h-dvh lg:flex-col lg:border-b-0 lg:border-r lg:bg-paper">
        <div className="flex items-center justify-between px-5 py-3 lg:block lg:px-6 lg:pt-7">
          <Link href="/" className="text-lg font-semibold tracking-[-0.02em] text-ink">
            Warmline
          </Link>
          <p className="mt-1 hidden text-xs leading-snug text-ink-3 lg:block">Warm first emails to Indian startup founders, from what you really share.</p>
          <div className="flex items-center gap-1 lg:hidden">
            <AiBadge compact />
            <ThemeToggle />
          </div>
        </div>
        <div className="hidden lg:block">
          <Suspense fallback={<div className="h-64" />}>
            <SideNav />
          </Suspense>
        </div>
        <div className="mt-auto hidden space-y-2 border-t border-rule px-3 py-4 lg:block">
          <AiBadge />
          <div className="flex items-center justify-between">
            <DataMenu />
            <ThemeToggle />
          </div>
          <p className="px-2 text-[0.7rem] leading-snug text-ink-3">
            Your CV and drafts stay in this browser. Sends are test-only. <kbd className="rounded border border-rule px-1">⌘&nbsp;K</kbd> for commands.
          </p>
        </div>
      </aside>
      <main id="main" className="min-w-0 px-5 pb-28 pt-8 sm:px-8 lg:px-14 lg:py-12">
        <div className="mx-auto max-w-[72rem]">{children}</div>
      </main>
      <Suspense fallback={null}>
        <TabBar />
      </Suspense>
      <CommandPalette />
    </div>
  );
}

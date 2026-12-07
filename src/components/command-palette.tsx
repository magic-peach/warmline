"use client";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

type Cmd = { label: string; hint?: string; run: () => void };

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  const cmds: Cmd[] = useMemo(
    () => [
      { label: "Start: your background", hint: "1", run: () => router.push("/") },
      { label: "Matches", hint: "2", run: () => router.push("/matches") },
      { label: "Matches hiring engineers now", run: () => router.push("/matches?hiring=1") },
      { label: "Compose", hint: "3", run: () => router.push("/compose") },
      { label: "Review queue", hint: "4", run: () => router.push("/review") },
      { label: "Outreach", hint: "5", run: () => router.push("/outreach") },
      { label: "Tools: sending domain, AI mode, your data", hint: "6", run: () => router.push("/tools") },
      { label: "Data and sources", run: () => router.push("/tools#data-h") },
      { label: "Load the demo profile", run: () => router.push("/?demo=1") },
      { label: "Review shortcuts: J/K next and previous, E edit, S send test, A approve", run: () => router.push("/review") },
    ],
    [router],
  );
  const shown = cmds.filter((c) => c.label.toLowerCase().includes(q.toLowerCase()));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        setQ("");
        setSel(0);
      }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-start bg-ink/30 px-4 pt-[15vh] backdrop-blur-[2px]" onMouseDown={() => setOpen(false)}>
      <div role="dialog" aria-modal="true" aria-label="Commands" className="mx-auto w-full max-w-lg overflow-hidden rounded-xl border border-rule bg-sheet shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <input
          ref={input}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setSel(0);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setSel((s) => Math.min(s + 1, shown.length - 1));
            }
            if (e.key === "ArrowUp") {
              e.preventDefault();
              setSel((s) => Math.max(s - 1, 0));
            }
            if (e.key === "Enter" && shown[sel]) {
              shown[sel].run();
              setOpen(false);
            }
          }}
          placeholder="Go to…"
          aria-label="Search commands"
          className="w-full border-b border-rule bg-transparent px-4 py-3 text-base text-ink outline-none placeholder:text-ink-3 focus-visible:border-ink-3 focus-visible:bg-sheet-2"
        />
        <ul role="listbox" className="max-h-72 overflow-auto py-1">
          {shown.map((c, i) => (
            <li key={c.label} role="option" aria-selected={i === sel}>
              <button
                type="button"
                onMouseEnter={() => setSel(i)}
                onClick={() => {
                  c.run();
                  setOpen(false);
                }}
                className={`flex w-full items-center justify-between px-4 py-2 text-left text-sm ${i === sel ? "bg-sheet-2 text-ink" : "text-ink-2"}`}
              >
                {c.label}
                {c.hint ? <kbd className="rounded border border-rule px-1.5 text-xs text-ink-3">{c.hint}</kbd> : null}
              </button>
            </li>
          ))}
          {shown.length === 0 ? <li className="px-4 py-3 text-sm text-ink-3">No command matches.</li> : null}
        </ul>
      </div>
    </div>
  );
}

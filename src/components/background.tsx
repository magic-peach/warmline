"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { aiStore, detectAi } from "@/lib/ai";
import { extractWithModel } from "@/lib/cv/extract-llm";
import { extractWithRules } from "@/lib/cv/extract-rules";
import { useFacts, useProfile, useStore, saveProfile, saveProfile as persist } from "@/lib/data";
import { db } from "@/lib/db";
import { DEMO_CV, DEMO_PREFS } from "@/lib/demo";
import { SECTORS } from "@/lib/knowledge";
import type { FactKind, Profile, UserFact } from "@/lib/types";
import { Button, ButtonLink, Chip, PageHead, Provenance, Skeleton } from "./ui";

const KIND_LABEL: Record<FactKind, string> = {
  education: "Education",
  company: "Companies",
  role: "Roles",
  skill: "Skills",
  project: "Projects",
  interest: "Interests",
  location: "Location",
  preference: "Preferences",
};
const KIND_ORDER: FactKind[] = ["education", "company", "role", "project", "skill", "interest", "location"];
const CITY_CHOICES = ["Bengaluru", "Mumbai", "Delhi", "Gurugram", "Hyderabad", "Pune", "Chennai"];

/**
 * Two passes. Rules run instantly and their facts are saved straight away, so the page is
 * usable at once. If a model is available it runs second; its extra facts (each checked
 * against the CV line it cites) are merged in when they arrive. Facts the user edited win.
 */
async function ingest(text: string, fileName: string | null, origin: "cv" | "demo", onStage: (s: string | null) => void, onModel: (msg: string) => void) {
  const rules = extractWithRules(text, origin);
  await db.transaction("rw", [db.facts, db.profile], async () => {
    await db.facts.clear();
    await db.facts.bulkPut(rules.facts);
  });
  const cur = await db.profile.get("me");
  await saveProfile({
    cvText: text,
    cvFileName: fileName,
    name: origin === "demo" ? "Ananya Rao" : cur?.name || rules.name || "",
    email: cur?.email || "",
    headline: origin === "demo" ? (rules.headline ?? "") : cur?.headline || rules.headline || "",
    ...(origin === "demo" ? { preferences: DEMO_PREFS } : {}),
  });
  onStage(null);
  void (async () => {
    await detectAi();
    const tier = aiStore.get().tier;
    if (tier === "rules") return;
    onModel(`Also reading it with ${tier === "ollama" ? "qwen2.5:7b on Ollama" : "the in-browser model"}; you can carry on meanwhile.`);
    const { result, by, dropped } = await extractWithModel(text, origin);
    if (by === "rules") return onModel("The model didn't answer in time; the rules facts stand.");
    const have = new Set((await db.facts.toArray()).map((f) => f.id));
    const extra = result.facts.filter((f) => !have.has(f.id) && f.by !== "rules");
    await db.facts.bulkPut(extra);
    onModel(`The model added ${extra.length} fact${extra.length === 1 ? "" : "s"}${dropped ? ` and ${dropped} were dropped for not appearing on the line they cited` : ""}.`);
  })();
  return { count: rules.facts.length };
}

export function Background() {
  const facts = useFacts();
  const profile = useProfile();
  const params = useSearchParams();
  const router = useRouter();
  const ai = useStore(aiStore);
  const [stage, setStage] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const linkedInInput = useRef<HTMLInputElement>(null);
  const manualRef = useRef<HTMLDivElement>(null);

  const run = async (text: string, fileName: string | null, origin: "cv" | "demo") => {
    setError(null);
    setNote(null);
    try {
      const r = await ingest(text, fileName, origin, setStage, setNote);
      setNote(`${r.count} facts found with rules. Check them below.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStage(null);
    }
  };

  const onFile = async (file: File) => {
    if (file.size > 8 * 1024 * 1024) return setError("That file is over 8 MB. Export a smaller PDF.");
    setStage("Reading the PDF in your browser");
    try {
      const text = file.type === "application/pdf" || file.name.endsWith(".pdf") ? await (await import("@/lib/cv/pdf")).pdfToText(file) : await file.text();
      if (text.trim().length < 40) {
        setStage(null);
        return setError("No text found in that PDF. If it's a scan, fill in your background by hand below.");
      }
      await run(text, file.name, "cv");
    } catch (e) {
      setStage(null);
      setError(`Couldn't read that file: ${e instanceof Error ? e.message : e}`);
    }
  };

  const onLinkedIn = async (files: File[]) => {
    setError(null);
    setStage("Reading your LinkedIn export in this browser");
    try {
      const { importLinkedIn, mergeFacts } = await import("@/lib/cv/linkedin");
      const incoming = (await Promise.all(files.map(importLinkedIn))).flat();
      const added = mergeFacts(await db.facts.toArray(), incoming);
      await db.facts.bulkPut(added);
      setNote(`Added ${added.length} fact${added.length === 1 ? "" : "s"} from ${files.map((f) => f.name).join(", ")}${incoming.length > added.length ? `; ${incoming.length - added.length} were already in your list` : ""}.`);
    } catch (e) {
      setError(`Couldn't read that file: ${e instanceof Error ? e.message : e}`);
    } finally {
      setStage(null);
      if (linkedInInput.current) linkedInInput.current.value = "";
    }
  };

  useEffect(() => {
    if (params.get("demo") === "1") {
      router.replace("/");
      queueMicrotask(() => run(DEMO_CV, "demo-cv.txt", "demo"));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const loading = facts === undefined || profile === undefined;
  const hasFacts = (facts?.length ?? 0) > 0;

  return (
    <div>
      <PageHead
        title="Start with what's true about you"
        actions={hasFacts ? <ButtonLink href="/matches" variant="primary">See your matches</ButtonLink> : undefined}
      >
        Add your CV. Warmline pulls out your schools, companies, skills and interests, and shows the line each one came from. Emails are written only from these facts, so check them.
      </PageHead>

      <section aria-label="Add your background" className="grid gap-4 md:grid-cols-[1.4fr_1fr]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            const f = e.dataTransfer.files[0];
            if (f) onFile(f);
          }}
          className={`flex min-h-44 flex-col justify-between rounded-lg border border-dashed p-6 transition-colors ${drag ? "border-accent bg-accent-soft" : "border-rule bg-sheet"}`}
        >
          <div>
            <p className="text-lg font-semibold tracking-tight text-ink">Drop your CV here</p>
            <p className="mt-1 text-sm text-ink-2">PDF or plain text. It's read in this browser and stored here only, never uploaded.</p>
          </div>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Button variant="primary" onClick={() => fileInput.current?.click()} disabled={Boolean(stage)}>
              Choose a file
            </Button>
            <input ref={fileInput} type="file" accept="application/pdf,.pdf,.txt,text/plain" className="hidden" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
            <Button variant="quiet" onClick={() => linkedInInput.current?.click()} disabled={Boolean(stage)} title="Your profile PDF (More → Save to PDF) or your data export (ZIP, or Positions/Education/Skills CSV)">
              Add from LinkedIn export
            </Button>
            <input ref={linkedInInput} type="file" multiple accept=".pdf,.zip,.csv,application/pdf,application/zip,text/csv" className="hidden" onChange={(e) => e.target.files?.length && onLinkedIn([...e.target.files])} data-testid="linkedin-input" />
            {profile?.cvFileName ? <span className="text-xs text-ink-3">Current: {profile.cvFileName}</span> : null}
          </div>
          <p className="mt-3 text-xs text-ink-3">
            LinkedIn: use your own profile PDF or your data export (ZIP or Positions, Education, Skills CSVs). Facts are added to the list without duplicates, each with its file and line. Nothing is fetched from LinkedIn.
          </p>
        </div>
        <div className="flex flex-col gap-3 rounded-xl border border-rule bg-sheet p-6">
          <p className="text-lg font-semibold tracking-tight text-ink">No CV to hand?</p>
          <p className="text-sm text-ink-2">Try the whole flow with a sample profile (a fictional final-year student), or type your background in.</p>
          <div className="mt-auto flex flex-wrap gap-2">
            <Button onClick={() => run(DEMO_CV, "demo-cv.txt", "demo")} disabled={Boolean(stage)} data-testid="use-demo">
              Use the demo profile
            </Button>
            <Button variant="quiet" onClick={() => manualRef.current?.scrollIntoView({ behavior: "smooth" })}>
              Fill it in
            </Button>
          </div>
        </div>
      </section>

      <div aria-live="polite" className="mt-4 min-h-6 text-sm">
        {stage ? <p className="text-ink-2">{stage}…</p> : null}
        {note ? <p className="text-good">{note}</p> : null}
        {error ? <p className="text-flag">{error}</p> : null}
      </div>

      <div className="mt-6 grid gap-10 lg:grid-cols-[1.5fr_1fr]">
        <section aria-labelledby="facts-h">
          <div className="mb-4 flex items-baseline justify-between">
            <h2 id="facts-h" className="text-lg font-semibold">
              Facts about you
            </h2>
            <span className="text-xs text-ink-3">{ai.tier === "rules" ? "Extracted with rules" : `Rules plus ${ai.tier === "ollama" ? "Ollama" : "in-browser model"}`}</span>
          </div>
          {loading || stage ? (
            <div className="space-y-3">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : (
            <FactList facts={facts ?? []} />
          )}
          <AddFact />
        </section>

        <section aria-labelledby="you-h" ref={manualRef}>
          <h2 id="you-h" className="mb-4 text-lg font-semibold">
            About you and what you want
          </h2>
          {profile ? <ProfileForm key={`${profile.cvFileName ?? "none"}:${profile.name ? "n" : ""}`} initial={profile} /> : <Skeleton className="h-64" />}
        </section>
      </div>
    </div>
  );
}

function FactList({ facts }: { facts: UserFact[] }) {
  if (facts.length === 0)
    return <p className="rounded-xl border border-rule bg-sheet p-5 text-sm text-ink-2">No facts yet. Add a CV, use the demo profile, or add facts one by one below.</p>;
  return (
    <dl className="divide-y divide-rule rounded-xl border border-rule bg-sheet">
      {KIND_ORDER.filter((k) => facts.some((f) => f.kind === k)).map((k) => (
        <div key={k} className="grid gap-2 px-5 py-4 sm:grid-cols-[8rem_1fr]">
          <dt className="text-sm text-ink-3">{KIND_LABEL[k]}</dt>
          <dd className="flex flex-wrap gap-x-4 gap-y-2">
            {facts
              .filter((f) => f.kind === k)
              .map((f) => (
                <FactItem key={f.id} fact={f} />
              ))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function FactItem({ fact }: { fact: UserFact }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(fact.value);
  if (editing)
    return (
      <form
        className="flex items-center gap-1"
        onSubmit={async (e) => {
          e.preventDefault();
          if (value.trim()) await db.facts.put({ ...fact, value: value.trim(), by: "user" });
          setEditing(false);
        }}
      >
        <input autoFocus value={value} onChange={(e) => setValue(e.target.value)} aria-label={`Edit ${fact.kind}`} className="w-44 rounded border border-rule bg-paper px-2 py-1 text-sm" />
        <Button type="submit" variant="quiet" className="px-2 py-1">
          Save
        </Button>
      </form>
    );
  return (
    <span className="group inline-flex items-center gap-1 text-sm">
      <Provenance label={<span className="text-ink">{fact.value}</span>}>
        {fact.origin.type === "form" ? (
          <>You added this ({fact.origin.field}).</>
        ) : (
          <>
            <span className="block text-ink-3">{fact.origin.type === "file" ? `${fact.origin.file}, line ${fact.origin.line}` : `${fact.origin.type === "demo" ? "Demo CV" : "Your CV"}, line ${fact.origin.line}`}</span>
            <span className="mt-1 block text-sm text-ink">“{fact.origin.text}”</span>
            <span className="mt-1 block text-ink-3">Found by {fact.by === "rules" ? "rules" : fact.by === "user" ? "you" : fact.by === "ollama" ? "qwen2.5:7b, then checked against the line" : "the in-browser model, then checked against the line"}.</span>
          </>
        )}
      </Provenance>
      <button type="button" onClick={() => setEditing(true)} className="rounded px-1 text-xs text-ink-3 opacity-60 hover:text-ink group-hover:opacity-100 focus:opacity-100" aria-label={`Edit ${fact.value}`}>
        Edit
      </button>
      <button type="button" onClick={() => db.facts.delete(fact.id)} className="rounded px-1 text-xs text-ink-3 opacity-60 hover:text-flag group-hover:opacity-100 focus:opacity-100" aria-label={`Delete ${fact.value}`}>
        Delete
      </button>
    </span>
  );
}

function AddFact() {
  const [kind, setKind] = useState<FactKind>("skill");
  const [value, setValue] = useState("");
  return (
    <form
      className="mt-4 flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const v = value.trim();
        if (!v) return;
        await db.facts.put({ id: `${kind}:${v.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`, kind, value: v, origin: { type: "form", field: KIND_LABEL[kind].toLowerCase() }, by: "user" });
        setValue("");
      }}
    >
      <label className="sr-only" htmlFor="fact-kind">
        Kind of fact
      </label>
      <select id="fact-kind" value={kind} onChange={(e) => setKind(e.target.value as FactKind)} className="rounded-md border border-rule bg-sheet px-2 py-2 text-sm">
        {KIND_ORDER.map((k) => (
          <option key={k} value={k}>
            {KIND_LABEL[k]}
          </option>
        ))}
      </select>
      <label className="sr-only" htmlFor="fact-value">
        Value
      </label>
      <input id="fact-value" name="fact" autoComplete="off" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. IIT Madras, Razorpay, Rust…" className="min-w-0 flex-1 rounded-md border border-rule bg-sheet px-3 py-2 text-sm placeholder:text-ink-3" />
      <Button type="submit">Add fact</Button>
    </form>
  );
}

function ProfileForm({ initial }: { initial: Profile }) {
  // A local copy so typing never waits on IndexedDB; every change is saved straight away.
  const [profile, setProfile] = useState(initial);
  const p = profile.preferences;
  const saveProfile = (patch: Partial<Profile>) => {
    setProfile((cur) => ({ ...cur, ...patch, preferences: { ...cur.preferences, ...(patch.preferences ?? {}) } }));
    void persist(patch);
  };
  const field = "w-full rounded-md border border-rule bg-sheet px-3 py-2 text-sm placeholder:text-ink-3";
  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-ink-2">Your name</span>
          <input className={field} name="name" value={profile.name} onChange={(e) => saveProfile({ name: e.target.value })} autoComplete="name" />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-ink-2">Your email (test sends go here)</span>
          <input className={field} name="email" type="email" spellCheck={false} value={profile.email} onChange={(e) => saveProfile({ email: e.target.value })} autoComplete="email" placeholder="you@example.com…" />
        </label>
      </div>
      <label className="block text-sm">
        <span className="mb-1 block text-ink-2">One line about you</span>
        <input className={field} name="headline" autoComplete="off" value={profile.headline} onChange={(e) => saveProfile({ headline: e.target.value })} placeholder="Final-year CS student who likes backend systems…" />
      </label>
      <label className="block text-sm">
        <span className="mb-1 block text-ink-2">What you're looking for</span>
        <input className={field} name="looking-for" autoComplete="off" value={p.lookingFor} onChange={(e) => saveProfile({ preferences: { ...p, lookingFor: e.target.value } })} placeholder="A backend role at an early-stage startup…" />
      </label>
      <fieldset>
        <legend className="mb-2 text-sm text-ink-2">Sectors you want</legend>
        <div className="flex flex-wrap gap-2">
          {Object.keys(SECTORS).map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={p.sectors.includes(s)}
              onClick={() => saveProfile({ preferences: { ...p, sectors: toggle(p.sectors, s) } })}
              className={`rounded-full border px-3 py-1 text-sm ${p.sectors.includes(s) ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:border-ink-3"}`}
            >
              {s}
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm text-ink-2">Cities</legend>
        <div className="flex flex-wrap gap-2">
          {CITY_CHOICES.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={p.cities.includes(c)}
              onClick={() => saveProfile({ preferences: { ...p, cities: toggle(p.cities, c) } })}
              className={`rounded-full border px-3 py-1 text-sm ${p.cities.includes(c) ? "border-ink bg-ink text-paper" : "border-rule text-ink-2 hover:border-ink-3"}`}
            >
              {c}
            </button>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-5 text-sm text-ink-2">
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={p.openToRelocate} onChange={(e) => saveProfile({ preferences: { ...p, openToRelocate: e.target.checked } })} className="accent-[var(--accent)]" />
          Open to relocating
        </label>
        <label className="inline-flex items-center gap-2">
          <input type="checkbox" checked={p.remoteOk} onChange={(e) => saveProfile({ preferences: { ...p, remoteOk: e.target.checked } })} className="accent-[var(--accent)]" />
          Remote is fine
        </label>
      </div>
      <p className="text-xs leading-relaxed text-ink-3">
        Saved in this browser as you type. <Chip>Private</Chip> Nothing here is sent anywhere except your own address on a test send.
      </p>
    </div>
  );
}

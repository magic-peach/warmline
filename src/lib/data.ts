"use client";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useState, useSyncExternalStore } from "react";
import { db, emptyProfile } from "./db";
import type { Founder, Profile, Startup, StartupDb, UserFact } from "./types";

// The startup database ships as a static file (public/data/startups.json, copied from
// data/ at build time) and is fetched once per visit, not bundled into every page.
let dbPromise: Promise<StartupDb> | null = null;
let cached: StartupDb | null = null;
export function loadStartups(): Promise<StartupDb> {
  dbPromise ??= fetch("/data/startups.json")
    .then((r) => {
      if (!r.ok) throw new Error(`startups.json: HTTP ${r.status}`);
      return r.json() as Promise<StartupDb>;
    })
    .then((d) => (cached = d));
  return dbPromise;
}

export function useStartups(): StartupDb | null {
  const [data, setData] = useState<StartupDb | null>(cached);
  useEffect(() => {
    if (!data) loadStartups().then(setData).catch(() => setData(null));
  }, [data]);
  return data;
}

export function findFounder(d: StartupDb, founderId: string): { founder: Founder; startup: Startup } | null {
  for (const s of d.startups) {
    const f = s.founders.find((x) => x.id === founderId);
    if (f) return { founder: f, startup: s };
  }
  return null;
}

export function useProfile(): Profile | undefined {
  return useLiveQuery(async () => (await db.profile.get("me")) ?? emptyProfile(), [], undefined);
}

export function useFacts(): UserFact[] | undefined {
  return useLiveQuery(() => db.facts.toArray(), [], undefined);
}

export function useDismissed(): Set<string> | undefined {
  return useLiveQuery(async () => new Set((await db.dismissed.toArray()).map((d) => d.id)), [], undefined);
}

export function useStore<T>(store: { get: () => T; subscribe: (l: () => void) => () => void }): T {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

export async function saveProfile(patch: Partial<Profile>): Promise<void> {
  const cur = (await db.profile.get("me")) ?? emptyProfile();
  await db.profile.put({ ...cur, ...patch, preferences: { ...cur.preferences, ...(patch.preferences ?? {}) }, updatedAt: Date.now() });
}

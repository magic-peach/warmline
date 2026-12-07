"use client";
// Everything about the user stays in their browser (IndexedDB). No server database.
import Dexie, { type EntityTable } from "dexie";
import type { BuiltIdea, Contact, Draft, LoggedReply, Outreach, PastedProfile, Profile, UserFact } from "./types";

export type Dismissed = { id: string; at: number };

export class WarmlineDb extends Dexie {
  profile!: EntityTable<Profile, "id">;
  facts!: EntityTable<UserFact, "id">;
  drafts!: EntityTable<Draft, "id">;
  outreach!: EntityTable<Outreach, "id">;
  dismissed!: EntityTable<Dismissed, "id">;
  pasted!: EntityTable<PastedProfile, "id">;
  contacts!: EntityTable<Contact, "id">;
  built!: EntityTable<BuiltIdea, "id">;
  replies!: EntityTable<LoggedReply, "id">;

  constructor() {
    super("warmline");
    this.version(1).stores({
      profile: "id",
      facts: "id, kind",
      drafts: "id, startupId, updatedAt",
      outreach: "id, stage, followUpDue",
      dismissed: "id",
    });
    this.version(2).stores({
      pasted: "id, founderId",
      contacts: "id",
      built: "id, startupId",
      replies: "id, founderId, at",
    });
  }
}

export const db = new WarmlineDb();

export const emptyProfile = (): Profile => ({
  id: "me",
  name: "",
  email: "",
  headline: "",
  cvText: null,
  cvFileName: null,
  preferences: { sectors: [], stages: ["Early"], cities: [], openToRelocate: true, remoteOk: true, lookingFor: "" },
  updatedAt: Date.now(),
});

export type Backup = {
  app: "warmline";
  version: 1 | 2;
  exportedAt: string;
  profile: Profile | null;
  facts: UserFact[];
  drafts: Draft[];
  outreach: Outreach[];
  dismissed: Dismissed[];
  pasted?: PastedProfile[];
  contacts?: Contact[];
  built?: BuiltIdea[];
  replies?: LoggedReply[];
};

export async function exportAll(): Promise<Backup> {
  return {
    app: "warmline",
    version: 2,
    exportedAt: new Date().toISOString(),
    profile: (await db.profile.get("me")) ?? null,
    facts: await db.facts.toArray(),
    drafts: await db.drafts.toArray(),
    outreach: await db.outreach.toArray(),
    dismissed: await db.dismissed.toArray(),
    pasted: await db.pasted.toArray(),
    contacts: await db.contacts.toArray(),
    built: await db.built.toArray(),
    replies: await db.replies.toArray(),
  };
}

const tables = () => [db.profile, db.facts, db.drafts, db.outreach, db.dismissed, db.pasted, db.contacts, db.built, db.replies];

export async function importAll(b: Backup): Promise<void> {
  if (b.app !== "warmline" || (b.version !== 1 && b.version !== 2)) throw new Error("This file isn't a Warmline export.");
  await db.transaction("rw", tables(), async () => {
    await Promise.all(tables().map((t) => t.clear()));
    if (b.profile) await db.profile.put(b.profile);
    await db.facts.bulkPut(b.facts);
    await db.drafts.bulkPut(b.drafts);
    await db.outreach.bulkPut(b.outreach);
    await db.dismissed.bulkPut(b.dismissed);
    await db.pasted.bulkPut(b.pasted ?? []);
    await db.contacts.bulkPut(b.contacts ?? []);
    await db.built.bulkPut(b.built ?? []);
    await db.replies.bulkPut(b.replies ?? []);
  });
}

export async function resetAll(): Promise<void> {
  await Promise.all(tables().map((t) => t.clear()));
}

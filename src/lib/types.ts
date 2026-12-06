// Shared types. Startup data is read-only and ships with the app (data/startups.json);
// everything about the user lives in their browser (IndexedDB, see db.ts).

export type Source = { url: string; what: string; retrieved_at: string };

/** A fact about a founder or startup, with where it came from. */
export type SourcedFact = {
  value: string;
  source_url: string;
  /** The sentence it was read from, so a reader can check it. */
  evidence?: string;
};

export type EmailStatus = "public" | "verified" | "likely" | "unknown" | "invalid" | "not_checked";

export type EmailStep = {
  step: "public" | "pattern" | "syntax" | "mx" | "provider" | "smtp" | "catch_all";
  result: "pass" | "fail" | "skipped" | "info";
  detail: string;
  source_url?: string;
};

export type FounderEmail = {
  /** A team address the company publishes (hello@, founders@…), with where it's published. */
  channel?: { address: string; source_url: string } | null;
  /** Only set when the address is published publicly (status "public"). */
  address: string | null;
  /** What the UI shows for inferred addresses, e.g. "a•••@example.in". */
  display: string | null;
  pattern: string | null;
  status: EmailStatus;
  confidence: number; // 0..1
  steps: EmailStep[];
  checked_at: string | null;
};

export type Founder = {
  id: string;
  name: string;
  role: string;
  bio: string;
  technical: boolean;
  education: SourcedFact[];
  companies: SourcedFact[];
  links: { linkedin: string | null; twitter: string | null };
  email: FounderEmail;
  source_url: string;
  retrieved_at: string;
};

export type Startup = {
  id: string;
  name: string;
  website: string | null;
  domain: string | null;
  one_liner: string;
  description: string;
  sector_tags: string[];
  rationale_tags: string[];
  stage: string;
  batch: string;
  founded_year: number | null;
  city: string | null;
  location: string | null;
  remote_friendly: boolean;
  team_size: number | null;
  hiring: {
    signal: "engineering_roles" | "hiring" | "none";
    roles: { title: string; posted: string | null; url: string | null }[];
    jobs_url: string | null;
    careers_url: string | null;
    checked_at: string;
  };
  tech_hints: SourcedFact[];
  founders: Founder[];
  sources: Source[];
};

export type StartupDb = {
  generated_at: string;
  criteria: string;
  counts: { startups: number; founders: number };
  startups: Startup[];
};

// ---- The user's side --------------------------------------------------------------

export type FactKind =
  | "education"
  | "company"
  | "skill"
  | "interest"
  | "location"
  | "role"
  | "project"
  | "preference";

export type FactOrigin =
  | { type: "cv"; line: number; text: string }
  | { type: "form"; field: string }
  | { type: "demo"; line: number; text: string };

export type UserFact = {
  id: string;
  kind: FactKind;
  value: string;
  origin: FactOrigin;
  /** Which extractor found it. */
  by: "rules" | "ollama" | "webllm" | "user";
};

export type Preferences = {
  sectors: string[];
  stages: string[];
  cities: string[];
  openToRelocate: boolean;
  remoteOk: boolean;
  lookingFor: string; // free text, e.g. "backend internship, summer 2027"
};

export type Profile = {
  id: "me";
  name: string;
  email: string; // the user's own address: test sends go here
  headline: string;
  cvText: string | null;
  cvFileName: string | null;
  preferences: Preferences;
  updatedAt: number;
};

export type Tone = "warm" | "direct" | "formal";

export type DraftSentence = { text: string; factIds: string[] };

export type Draft = {
  id: string; // founder id
  founderId: string;
  startupId: string;
  subject: string;
  subjectOptions: string[];
  sentences: DraftSentence[];
  tone: Tone;
  followUps: { day: number; subject: string; body: string }[];
  generatedBy: "rules" | "ollama" | "webllm";
  approved: boolean;
  updatedAt: number;
};

export type Stage = "drafted" | "sent" | "replied" | "call" | "interviewing" | "closed";

export type OutreachEvent = { at: number; stage: Stage; note?: string };

export type Outreach = {
  id: string; // founder id
  founderId: string;
  startupId: string;
  stage: Stage;
  events: OutreachEvent[];
  notes: string;
  followUpDue: number | null;
  lastSend?: { at: number; deliveredTo: string; transport: string; previewUrl?: string; messageId?: string };
};

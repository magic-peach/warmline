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

export type EmailStatus = "public" | "verified" | "likely" | "listed" | "unknown" | "invalid" | "not_checked";

export type EmailStep = {
  step: "public" | "listed" | "pattern" | "syntax" | "mx" | "provider" | "smtp" | "catch_all";
  result: "pass" | "fail" | "skipped" | "info";
  detail: string;
  source_url?: string;
};

export type FounderEmail = {
  /** A team address the company publishes (hello@, founders@…), with where it's published. */
  /** origin is set when the inbox comes from a community list rather than the company's own pages. */
  channel?: { address: string; source_url: string | null; origin?: string } | null;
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
  /** YC batch; null for companies found via a community list and confirmed on their own site. */
  batch: string | null;
  /** Set when a community list pointed us to the company; the facts still come from primary sources. */
  discovered_via?: string;
  founded_year: number | null;
  city: string | null;
  location: string | null;
  remote_friendly: boolean;
  team_size: number | null;
  hiring: {
    signal: "engineering_roles" | "hiring" | "none";
    roles: {
      title: string;
      posted: string | null;
      url: string | null;
      /** YC's relative "posted N days ago", as a date (approximate). */
      posted_approx?: string | null;
      /** When the daily refresh first and last saw this role. */
      first_seen?: string;
      last_seen?: string;
    }[];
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
  /** Last run of the hiring refresh, and the day tracking began ("new" means after it). */
  hiring_checked_at?: string;
  hiring_baseline?: string;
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
  | { type: "demo"; line: number; text: string }
  /** An imported file other than the CV, e.g. a LinkedIn PDF or Positions.csv in the data export. */
  | { type: "file"; file: string; line: number; text: string };

/** "CV line 4", "demo CV line 6", "Positions.csv line 3", "added by you". */
export function originLabel(o: FactOrigin): string {
  if (o.type === "form") return `added by you (${o.field})`;
  if (o.type === "file") return `${o.file} line ${o.line}`;
  return `${o.type === "demo" ? "demo CV" : "CV"} line ${o.line}`;
}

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
  /** Follow-up plan made at the first test send. Nothing is sent automatically. */
  plan?: FollowUpPlan;
};

export type FollowUpPlan = {
  timezone: string; // IANA, e.g. "Asia/Kolkata"
  window: string; // human label, e.g. "Tue–Thu, 10:00–11:30 IST"
  steps: { day: number; due: number; subject: string; body: string; done: boolean }[];
  /** Set when a reply is logged: the sequence stops. */
  stoppedAt?: number;
  stopReason?: string;
};

/**
 * What Warmline kept from text the user pasted from a founder's public profile (LinkedIn,
 * X…): only schools, companies and skills, each with its line. The pasted text itself is
 * not stored. Browser only; deletable.
 */
export type PastedItem = { label: "School" | "Company" | "Skill" | "Headline"; value: string; line: number; text: string };
export type PastedProfile = { id: string; founderId: string; source: string; at: number; items: PastedItem[] };

/** Someone the user knows, from a pasted list or CSV. Browser only. */
export type Contact = { id: string; name: string; company: string; school: string; note: string; origin: string };

/** A "build something for them" idea the user marked as built, with a link. */
export type BuiltIdea = { id: string; startupId: string; title: string; link: string; at: number };

export type ReplyIntent = "interested" | "later" | "referral" | "not_now" | "no";
export type LoggedReply = { id: string; founderId: string; text: string; intent: ReplyIntent; why: string; by: "rules" | "ollama"; at: number };

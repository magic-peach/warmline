// Deliverability: what makes a cold email look like spam to filters or to a busy founder.
// Rules only, explainable, each item with a fix. Separate from the truthfulness check.
import type { DraftCheck } from "./email/check";
import { SPAM_PHRASES } from "./knowledge";
import type { DraftSentence } from "./types";

export type DelivItem = { id: string; ok: boolean; label: string; detail: string; fix?: string };
export type DelivReport = { score: number; items: DelivItem[] };

// Words spam filters and readers both distrust in a cold email (on top of SPAM_PHRASES).
const SPAM_WORDS = ["free", "guarantee", "guaranteed", "urgent", "act now", "click here", "limited time", "risk-free", "100%", "winner", "cash", "earn", "$$$", "no obligation", "dear sir", "dear madam", "to whom it may concern"];
const ACRONYM_OK = /^(AI|ML|API|APIs|SDE|CTO|CEO|IIT|NIT|BITS|IIIT|UPI|RAG|LLM|LLMs|SQL|AWS|GCP|SaaS|B2B|YC|US|UK|PR|CLI|UI|UX|NLP|IST)$/;

export function deliverability(subject: string, sentences: DraftSentence[], check: DraftCheck): DelivReport {
  const body = sentences.map((s) => s.text).join(" ");
  const lower = ` ${body.toLowerCase()} ${subject.toLowerCase()} `;
  const items: DelivItem[] = [];
  let score = 100;
  const flag = (it: DelivItem, cost: number) => {
    items.push(it);
    if (!it.ok) score -= cost;
  };

  const spam = [...new Set([...SPAM_PHRASES, ...SPAM_WORDS].filter((w) => new RegExp(`(^|[^a-z])${w.replace(/[$]/g, "\\$").replace(/[.*+?^{}()|[\]\\]/g, "\\$&")}([^a-z]|$)`).test(lower)))];
  flag({ id: "spam", ok: spam.length === 0, label: "Spam-trigger words", detail: spam.length ? `Found: ${spam.map((w) => `“${w}”`).join(", ")}` : "None found", fix: spam.length ? "Reword or remove these words." : undefined }, 10 * Math.min(spam.length, 3));

  const links = (body.match(/https?:\/\/|www\./gi) ?? []).length;
  flag({ id: "links", ok: links <= 1, label: "Links", detail: `${links} link${links === 1 ? "" : "s"}`, fix: links > 1 ? "Keep at most one link (your strongest project). Many links look like marketing." : undefined }, 10);

  const w = check.words;
  flag({ id: "length", ok: w >= 40 && w <= 120, label: "Length", detail: `${w} words`, fix: w < 40 ? "A little thin: add one fact you share with them (see the pitch coach)." : w > 120 ? "Cut to 120 words or fewer; founders read on phones." : undefined }, 10);

  const themCited = new Set(sentences.flatMap((s) => s.factIds.filter((id) => id.startsWith("them:") && id !== "them:name" && id !== "them:startup")));
  const both = sentences.filter((s) => s.factIds.some((id) => id.startsWith("you:") && id !== "you:name") && s.factIds.some((id) => id.startsWith("them:") && id !== "them:name")).length;
  const deep = themCited.size >= 2 && both >= 1;
  flag({ id: "personal", ok: deep, label: "Personalisation", detail: `${themCited.size} fact${themCited.size === 1 ? "" : "s"} about them, ${both} sentence${both === 1 ? "" : "s"} linking you and them`, fix: deep ? undefined : "Use at least two facts about them and one sentence that links one of yours to one of theirs." }, 15);

  const sw = subject.trim().split(/\s+/).filter(Boolean).length;
  const subjOk = subject.trim().length > 0 && subject.length <= 60 && sw >= 2 && sw <= 9;
  flag({ id: "subject", ok: subjOk, label: "Subject line", detail: `${subject.length} characters, ${sw} word${sw === 1 ? "" : "s"}`, fix: subjOk ? undefined : "Aim for 2 to 9 words and under 60 characters." }, 10);

  const caps = [...`${subject} ${body}`.matchAll(/\b[A-Z]{4,}\b/g)].map((m) => m[0]).filter((x) => !ACRONYM_OK.test(x));
  flag({ id: "caps", ok: caps.length === 0, label: "All caps", detail: caps.length ? `Shouting: ${[...new Set(caps)].join(", ")}` : "None", fix: caps.length ? "Write these in normal case." : undefined }, 10);

  const bangs = (body.match(/!/g) ?? []).length;
  const subjBang = subject.includes("!");
  flag({ id: "bangs", ok: bangs <= 1 && !subjBang, label: "Exclamation marks", detail: `${bangs} in the body${subjBang ? ", one in the subject" : ""}`, fix: bangs > 1 || subjBang ? "Use full stops instead." : undefined }, 5);

  flag({ id: "ask", ok: check.hasAsk, label: "A clear ask", detail: check.hasAsk ? "Ends with a question they can answer" : "No question to answer", fix: check.hasAsk ? undefined : "End with one small question, e.g. a 15-minute chat about a role." }, 15);

  return { score: Math.max(0, score), items };
}

/** The one automatic fix: exclamation marks become full stops. Everything else is left to the user. */
export function fixExclamations(sentences: DraftSentence[]): DraftSentence[] {
  return sentences.map((s) => ({ ...s, text: s.text.replace(/!+/g, ".") }));
}

// ---- "Check my sending domain": SPF, DKIM and DMARC over DNS-over-HTTPS ----------------

export const FREE_MAIL = new Set(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "yahoo.com", "yahoo.co.in", "icloud.com", "me.com", "proton.me", "protonmail.com", "zoho.com", "rediffmail.com"]);
export const DKIM_SELECTORS = ["google", "selector1", "selector2", "default", "k1", "k2", "s1", "s2", "dkim", "mail", "zoho", "zmail", "smtp", "mandrill", "pm", "resend"];

export type DomainRecords = { spf: string[]; dmarc: string[]; dkim: { selector: string; found: boolean }[] };
export type DomainLine = { name: "SPF" | "DKIM" | "DMARC" | "Provider"; ok: boolean | null; text: string };

/** Plain-English verdicts from the TXT records found. */
export function explainDomain(domain: string, r: DomainRecords | null): DomainLine[] {
  const d = domain.toLowerCase();
  if (FREE_MAIL.has(d))
    return [
      {
        name: "Provider",
        ok: true,
        text: `${d} is a mail provider's own domain. ${d.includes("gmail") || d.includes("google") ? "Google" : "The provider"} signs and authenticates your mail for you (SPF, DKIM and DMARC are theirs to manage), so there's nothing to set up. Sending from your own address in their app or over their SMTP keeps that protection.`,
      },
    ];
  if (!r) return [{ name: "Provider", ok: null, text: "Couldn't look up the records (offline, or DNS-over-HTTPS was blocked)." }];
  const spf = r.spf.filter((t) => /^v=spf1/i.test(t));
  const dmarc = r.dmarc.filter((t) => /^v=DMARC1/i.test(t));
  const dkim = r.dkim.filter((k) => k.found).map((k) => k.selector);
  const policy = dmarc[0]?.match(/\bp=(\w+)/i)?.[1]?.toLowerCase();
  return [
    spf.length === 1
      ? { name: "SPF", ok: true, text: `Set. It lists which servers may send for ${d}${/[-~]all/.test(spf[0]) ? ", and mail from others is marked as suspicious or rejected" : ""}.` }
      : spf.length > 1
        ? { name: "SPF", ok: false, text: "More than one SPF record: receivers treat that as an error. Merge them into one." }
        : { name: "SPF", ok: false, text: `Missing. Add a TXT record starting "v=spf1" that names your mail provider, or your mail is more likely to land in spam.` },
    dkim.length
      ? { name: "DKIM", ok: true, text: `Found a signing key (selector${dkim.length > 1 ? "s" : ""} ${dkim.join(", ")}). Your provider signs outgoing mail.` }
      : { name: "DKIM", ok: null, text: `No key at the common selectors (${DKIM_SELECTORS.slice(0, 6).join(", ")}…). It may use another selector; your provider's admin page shows it. Turn DKIM signing on there if it isn't.` },
    dmarc.length
      ? { name: "DMARC", ok: policy !== "none", text: policy === "none" ? `Present but set to monitor only (p=none). That's fine to start; tighten to quarantine once SPF and DKIM pass.` : `Present, policy ${policy}. Receivers know what to do with mail that fails the checks.` }
      : { name: "DMARC", ok: false, text: `Missing. Add a TXT record at _dmarc.${d}, e.g. "v=DMARC1; p=none", so receivers can trust your SPF and DKIM.` },
  ];
}

type DohAnswer = { Answer?: { type: number; data: string }[] };
async function txt(name: string): Promise<string[]> {
  const res = await fetch(`https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=TXT`, { headers: { accept: "application/dns-json" } });
  if (!res.ok) throw new Error(`DoH ${res.status}`);
  const j = (await res.json()) as DohAnswer;
  return (j.Answer ?? []).filter((a) => a.type === 16).map((a) => a.data.replace(/^"|"$/g, "").replace(/"\s*"/g, ""));
}

/** Only the domain name goes to the DNS resolver, never the address or anything else. */
export async function lookupDomain(domain: string): Promise<DomainRecords | null> {
  try {
    const [spf, dmarc, ...dk] = await Promise.all([txt(domain), txt(`_dmarc.${domain}`), ...DKIM_SELECTORS.map((s) => txt(`${s}._domainkey.${domain}`))]);
    return { spf, dmarc, dkim: DKIM_SELECTORS.map((selector, i) => ({ selector, found: dk[i].some((t) => /p=/.test(t)) })) };
  } catch {
    return null;
  }
}

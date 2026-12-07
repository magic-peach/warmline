// Reply-intent classifier. Rules always (and on the hosted site); with Ollama the model may
// classify instead, but only if the phrase it quotes really is in the reply. Pasted replies
// stay in this browser. Nothing here sends anything.
import { complete, parseJsonLoose } from "./ai";
import type { ReplyIntent, Stage } from "./types";

export const INTENT_LABEL: Record<ReplyIntent, string> = {
  interested: "Interested",
  later: "Later",
  referral: "Referral",
  not_now: "Not now",
  no: "No",
};

const RULES: Record<ReplyIntent, RegExp[]> = {
  no: [/not interested/, /not (a|the right) fit/, /please (remove|don'?t (contact|email))/, /unsubscribe/, /no thanks?\b/, /we('ll| will) pass/, /stop (emailing|contacting)/],
  not_now: [/not hiring (right now|at the moment|currently)/, /no (open(ings)?|roles?|positions?) (right now|at the moment|currently)/, /(don'?t|do not) have (any )?(open(ings)?|roles?|positions?)/, /hiring (is )?(frozen|paused|on hold)/, /keep (you|your (resume|cv|profile)) (in mind|on file)/, /not at the moment/],
  later: [/(next|in a few|in a couple of|in two|in 2|in three|in 3) (week|month)s?/, /circle back/, /(reach|check) (out|back|in) (again )?(after|later|in|next)/, /after (the|our) (launch|fundraise|raise|release|holidays|quarter)/, /(swamped|slammed|busy) (right now|this week|at the moment)/, /early next year|in (january|february|march|the new year)/],
  // Only the "talk to <Name>" rule is case-sensitive: the capital is what marks a name.
  referral: [/(cc'?ing|cc'?d|looping in|loop in|copying)\b/i, /(reach out|talk|speak|write) to\s+[A-Z]/, /best person/i, /introduce you/i, /(he|she|they)'?(ll| will) (be able to )?help/i, /handles? (hiring|recruiting)/i],
  interested: [/(happy|glad|keen|would love) to (chat|talk|connect|speak|hop on)/, /let'?s (chat|talk|connect|set up|find a time|do)/, /sounds (good|great|interesting)/, /(send|share) (me )?(your|over your) (resume|cv|portfolio|github)/, /(free|available) (on|this|next|tomorrow)/, /calendly|cal\.com|book a (time|slot)/, /(when|what time) (are you|works)/, /interested in (chatting|talking|your)/],
};
// When several intents match, the more decisive one wins.
const PRIORITY: ReplyIntent[] = ["no", "not_now", "referral", "later", "interested"];

export type Classification = { intent: ReplyIntent; why: string[]; by: "rules" | "ollama" | "webllm" };

export function classifyWithRules(text: string): Classification {
  const hits = new Map<ReplyIntent, string[]>();
  for (const intent of PRIORITY)
    for (const re of RULES[intent]) {
      const m = text.match(intent === "referral" ? re : new RegExp(re.source, "i"));
      if (m) hits.set(intent, [...(hits.get(intent) ?? []), m[0]]);
    }
  // "Not hiring right now, but happy to chat": a concrete yes to talking beats a soft no.
  if (hits.has("interested") && hits.has("not_now") && !hits.has("no")) return { intent: "interested", why: [...hits.get("interested")!, ...hits.get("not_now")!], by: "rules" };
  for (const intent of PRIORITY) if (hits.has(intent)) return { intent, why: hits.get(intent)!, by: "rules" };
  if (/\?\s*$/.test(text.trim())) return { intent: "interested", why: ["ends with a question to you"], by: "rules" };
  return { intent: "later", why: ["no clear signal; treated as 'later' so nothing is closed by mistake"], by: "rules" };
}

export async function classifyReply(text: string, useModel: boolean): Promise<Classification> {
  const rules = classifyWithRules(text);
  if (!useModel) return rules;
  const reply = await complete({
    system:
      "Classify a founder's reply to a student's cold email. Intents: interested, later, referral, not_now, no. " +
      'Quote the exact words that decide it. Reply with JSON only: {"intent": "...", "quote": "..."}',
    prompt: text.slice(0, 2000),
    json: true,
    temperature: 0,
  });
  if (!reply) return rules;
  const j = parseJsonLoose(reply.text) as { intent?: string; quote?: string } | null;
  const intent = j?.intent as ReplyIntent | undefined;
  const quote = String(j?.quote ?? "").trim();
  // The model's answer counts only with a real quote from the reply.
  if (!intent || !(intent in INTENT_LABEL) || quote.length < 3 || !text.toLowerCase().includes(quote.toLowerCase())) return rules;
  return { intent, why: [quote], by: reply.by === "rules" ? "rules" : reply.by };
}

const DAY = 86_400_000;
/** What happens in the tracker, and what to do next. */
export function nextStep(c: Classification, text: string, now: number): { stage: Stage; followUpDue: number | null; step: string } {
  switch (c.intent) {
    case "interested":
      return { stage: "replied", followUpDue: null, step: "Reply within a day and offer two or three times. Move to 'Call scheduled' once it's booked." };
    case "referral":
      return { stage: "replied", followUpDue: null, step: "Thank them, then write to the person they named, mentioning who referred you." };
    case "later": {
      const t = text.toLowerCase();
      const days = /next month|in a month|in a couple of months|in two months|in 2 months/.test(t) ? 30 : /new year|january|early next year/.test(t) ? 45 : /few weeks|couple of weeks|two weeks|2 weeks/.test(t) ? 21 : 14;
      return { stage: "replied", followUpDue: now + days * DAY, step: `Thank them and check back in about ${days} days (set in the tracker).` };
    }
    case "not_now":
      return { stage: "closed", followUpDue: null, step: "Thank them briefly. Closed for now; no more follow-ups." };
    case "no":
      return { stage: "closed", followUpDue: null, step: "Thank them and don't follow up again." };
  }
}

/** Answer drafts (the greeting "Hi <first>," is added around them): short, and name only the startup. */
export function answerFor(intent: ReplyIntent, _first: string, startup: string): string[] {
  switch (intent) {
    case "interested":
      return ["Thanks so much for getting back to me.", "I'd be glad to talk whenever suits you, and I'm happy to work around your schedule.", "Would a time later this week or early next week work?"];
    case "referral":
      return ["Thanks, that's very kind of you.", "I'll reach out as you suggested and mention that you pointed me their way."];
    case "later":
      return ["Thanks for getting back to me.", "That makes sense; I'll check back then.", `Good luck with everything at ${startup} until then.`];
    case "not_now":
      return ["Thanks for letting me know; that makes sense.", `If anything opens up at ${startup}, I'd love to hear about it.`];
    case "no":
      return ["Thanks for the reply; I'll leave it there.", `Good luck with ${startup}.`];
  }
}

// Send-time and follow-up planner. Picks a send window from where the startup is, plans the
// day-4 and day-9 follow-ups, stops them when a reply is logged, and exports reminders as
// .ics. Nothing is ever sent automatically: these are reminders for the user.
import type { FollowUpPlan, Startup } from "./types";

const DAY = 86_400_000;
const US = /\b(United States|USA|San Francisco|SF|New York|NYC|Palo Alto|Mountain View|Seattle|Austin|Boston|Los Angeles|California|CA|NY|WA|TX|Delaware)\b/;
const EAST = /\b(New York|NYC|NY|Boston|Delaware)\b/;

export type SendWindow = { timezone: string; label: string; days: number[]; start: [number, number]; end: [number, number]; why: string };

export function sendWindow(s: Pick<Startup, "city" | "location">): SendWindow {
  const where = `${s.city ?? ""} ${s.location ?? ""}`;
  if (US.test(where) && !/\bIndia\b/.test(where)) {
    const tz = EAST.test(where) ? "America/New_York" : "America/Los_Angeles";
    return { timezone: tz, label: `Tue–Thu, 8:30–10:00 ${tz === "America/New_York" ? "ET" : "PT"} (their morning)`, days: [2, 3, 4], start: [8, 30], end: [10, 0], why: `The startup lists ${s.location ?? s.city}: US morning, when inboxes get cleared.` };
  }
  return { timezone: "Asia/Kolkata", label: "Tue–Thu, 10:00–11:30 IST", days: [2, 3, 4], start: [10, 0], end: [11, 30], why: `The startup is in ${s.city ?? "India"}: mid-morning IST on a weekday, after stand-ups and before lunch.` };
}

/** Minutes east of UTC for a zone at an instant, from Intl ("GMT+05:30"). */
function offsetMinutes(tz: string, at: number): number {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }).formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = part.match(/GMT([+-])(\d{2}):?(\d{2})?/);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
}

function localParts(tz: string, at: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(at).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, wd: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday), h: +p.hour, mi: +p.minute };
}

/** The next start of the window, at or after `now`. */
export function nextSendTime(w: SendWindow, now: number): number {
  for (let i = 0; i < 8; i++) {
    const l = localParts(w.timezone, now + i * DAY);
    if (!w.days.includes(l.wd)) continue;
    const guess = Date.UTC(l.y, l.mo - 1, l.d, w.start[0], w.start[1]);
    const at = guess - offsetMinutes(w.timezone, guess) * 60_000;
    const endAt = at + ((w.end[0] - w.start[0]) * 60 + (w.end[1] - w.start[1])) * 60_000;
    if (now <= at) return at;
    if (now < endAt) return now; // already inside the window: now is fine
  }
  return now;
}

export function makePlan(followUps: { day: number; subject: string; body: string }[], sentAt: number, w: SendWindow): FollowUpPlan {
  return {
    timezone: w.timezone,
    window: w.label,
    // Follow-ups keep their day numbers: the window's hours, on the next weekday from that day.
    steps: followUps.map((f) => ({ ...f, due: nextSendTime({ ...w, days: [1, 2, 3, 4, 5] }, sentAt + f.day * DAY), done: false })),
  };
}

export function stopPlan(p: FollowUpPlan | undefined, reason: string, at: number): FollowUpPlan | undefined {
  return p && !p.stoppedAt ? { ...p, stoppedAt: at, stopReason: reason } : p;
}

/** The next follow-up still to do, or null when all are done or the plan was stopped. */
export function nextDue(p: FollowUpPlan | undefined): number | null {
  if (!p || p.stoppedAt) return null;
  return p.steps.find((s) => !s.done)?.due ?? null;
}

const icsDate = (t: number) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const fold = (line: string) => line.match(/.{1,73}/g)!.join("\r\n ");

/** Calendar reminders (no attendees, so importing it never emails anyone). */
export function toIcs(events: { uid: string; at: number; title: string; body: string }[], stamp: number): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Warmline//Follow-up planner//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const e of events)
    lines.push(
      "BEGIN:VEVENT",
      `UID:${e.uid}@warmline`,
      `DTSTAMP:${icsDate(stamp)}`,
      `DTSTART:${icsDate(e.at)}`,
      `DTEND:${icsDate(e.at + 15 * 60_000)}`,
      fold(`SUMMARY:${icsText(e.title)}`),
      fold(`DESCRIPTION:${icsText(e.body)}`),
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:Follow-up reminder",
      "TRIGGER:-PT0M",
      "END:VALARM",
      "END:VEVENT",
    );
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}

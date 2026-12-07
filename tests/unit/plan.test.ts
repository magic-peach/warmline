import { describe, expect, it } from "vitest";
import { makePlan, nextDue, nextSendTime, sendWindow, stopPlan, toIcs } from "@/lib/plan";

const fu = [
  { day: 4, subject: "Re: hi", body: "Following up" },
  { day: 9, subject: "Re: hi", body: "Last note" },
];

describe("send-time and follow-up planner", () => {
  it("picks IST for Indian startups and US morning for US ones", () => {
    expect(sendWindow({ city: "Bengaluru", location: "Bengaluru, KA, India" }).timezone).toBe("Asia/Kolkata");
    expect(sendWindow({ city: "San Francisco", location: "San Francisco, CA, USA" }).timezone).toBe("America/Los_Angeles");
    expect(sendWindow({ city: "New York", location: "New York, NY, USA" }).timezone).toBe("America/New_York");
  });
  it("next send time is a Tue-Thu window start in the founder's zone", () => {
    const ist = sendWindow({ city: "Bengaluru", location: "India" });
    // Mon 7 Dec 2026, 12:00 IST -> Tue 8 Dec, 10:00 IST = 04:30 UTC
    expect(new Date(nextSendTime(ist, Date.parse("2026-12-07T06:30:00Z"))).toISOString()).toBe("2026-12-08T04:30:00.000Z");
    // Inside the window: now
    expect(nextSendTime(ist, Date.parse("2026-12-08T05:00:00Z"))).toBe(Date.parse("2026-12-08T05:00:00Z"));
    const pt = sendWindow({ city: "San Francisco", location: "CA, USA" });
    // Thu 10 Dec 2026 20:00 UTC is past the window -> Tue 15 Dec 8:30 PST = 16:30 UTC
    expect(new Date(nextSendTime(pt, Date.parse("2026-12-10T20:00:00Z"))).toISOString()).toBe("2026-12-15T16:30:00.000Z");
  });
  it("plans day-4 and day-9 follow-ups and stops them when a reply is logged", () => {
    const sent = Date.parse("2026-12-08T04:30:00Z");
    const p = makePlan(fu, sent, sendWindow({ city: "Bengaluru", location: "India" }));
    expect(p.steps.map((s) => new Date(s.due).toISOString().slice(0, 10))).toEqual(["2026-12-14", "2026-12-17"]);
    expect(nextDue(p)).toBe(p.steps[0].due);
    const stopped = stopPlan(p, "Reply logged: interested", sent + 86_400_000)!;
    expect(stopped.stoppedAt).toBeDefined();
    expect(nextDue(stopped)).toBeNull();
  });
  it("exports valid .ics reminders without attendees", () => {
    const ics = toIcs([{ uid: "a", at: Date.parse("2026-12-15T04:30:00Z"), title: "Follow up with Meera, Acme", body: "Line one\nLine, two; three" }], Date.parse("2026-12-07T00:00:00Z"));
    expect(ics).toMatch(/^BEGIN:VCALENDAR\r\n/);
    expect(ics).toContain("DTSTART:20261215T043000Z");
    expect(ics).toContain("SUMMARY:Follow up with Meera\\, Acme");
    expect(ics).toContain("Line one\\nLine\\, two\; three");
    expect(ics).not.toMatch(/ATTENDEE|ORGANIZER/);
    expect(ics.split("\r\n").every((l) => l.length <= 75)).toBe(true);
  });
});

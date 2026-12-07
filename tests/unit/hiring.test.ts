import { describe, expect, it } from "vitest";
import { approxPosted, mergeRoles, signalFor } from "../../scripts/data/hiring-lib.mjs";
import { freshness } from "@/lib/hiring";

describe("hiring refresh", () => {
  it("turns YC's relative dates into approximate days", () => {
    expect(approxPosted("3 days", "2026-12-07T00:00:00Z")).toBe("2026-12-04");
    expect(approxPosted("about 1 month", "2026-12-07T00:00:00Z")).toBe("2026-11-07");
    expect(approxPosted(null, "2026-12-07T00:00:00Z")).toBeNull();
  });
  it("keeps first-seen dates, drops roles that disappeared, and changes nothing when a page fails", () => {
    const startup = { hiring: { roles: [{ title: "Backend Engineer" }, { title: "Designer" }] } };
    const d1 = mergeRoles({ history: {}, startup, seen: [{ title: "Backend Engineer" }, { title: "Designer" }], now: "2026-12-07T03:00:00Z" });
    const d2 = mergeRoles({ history: d1.history, startup: { hiring: { roles: d1.roles } }, seen: [{ title: "Backend Engineer" }, { title: "ML Engineer" }], now: "2026-12-09T03:00:00Z" });
    expect(d2.roles.map((r: { title: string; first_seen: string }) => [r.title, r.first_seen])).toEqual([["Backend Engineer", "2026-12-07"], ["ML Engineer", "2026-12-09"]]);
    expect(d2.changed).toBe(true);
    expect(d2.history.designer.last_seen).toBe("2026-12-07");
    const failed = mergeRoles({ history: d2.history, startup: { hiring: { roles: d2.roles } }, seen: null, now: "2026-12-10T03:00:00Z" });
    expect(failed.roles).toBe(d2.roles);
    expect(failed.changed).toBe(false);
    expect(signalFor([{ title: "ML Engineer" }], null, false)).toBe("engineering_roles");
    expect(signalFor([], null, false)).toBe("none");
  });
  it("labels freshness honestly: 'new' only for roles that appeared after tracking began", () => {
    const now = Date.parse("2026-12-12T00:00:00Z");
    expect(freshness({ title: "x", posted: null, url: null, first_seen: "2026-12-10", posted_approx: null }, "2026-12-07", now)).toEqual({ label: "new", days: 2 });
    expect(freshness({ title: "x", posted: "3 days", url: null, first_seen: "2026-12-07", posted_approx: "2026-12-09" }, "2026-12-07", now)).toEqual({ label: "posted about 3 days ago", days: 3 });
    expect(freshness({ title: "x", posted: null, url: null, first_seen: "2026-12-07", posted_approx: null }, "2026-12-07", now)).toEqual({ label: "seen since 7 Dec", days: 5 });
    expect(freshness({ title: "x", posted: "2 months", url: null }, "2026-12-07", now)).toEqual({ label: "posted 2 months ago", days: null });
  });
});

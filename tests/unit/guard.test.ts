import { describe, expect, it } from "vitest";
import { assertSafe, configFromEnv, resolveDelivery } from "@/lib/send/guard";

const founder = "priya@realstartup.in";

describe("send guard", () => {
  it("real SMTP refuses to start without TEST_RECIPIENT", () => {
    const cfg = configFromEnv({ SMTP_HOST: "smtp.gmail.com" });
    expect(cfg.ok).toBe(false);
  });

  it("real SMTP always delivers to the allowlisted address, whatever the request says", () => {
    const cfg = configFromEnv({ SMTP_HOST: "smtp.gmail.com", TEST_RECIPIENT: "Me@Example.com" });
    if (!cfg.ok) throw new Error("expected ok");
    for (const req of [
      { intendedTo: founder },
      { intendedTo: founder, userEmail: founder },
      { userEmail: "attacker@evil.test" },
      {},
    ]) {
      const d = resolveDelivery(cfg, req);
      expect(d.deliverTo).toBe("me@example.com");
      expect(d.deliverTo).not.toBe(founder);
    }
    expect(resolveDelivery(cfg, { intendedTo: founder, founderName: "Priya" }).notice).toContain("not to Priya");
  });

  it("assertSafe blocks any non-allowlisted address on real SMTP", () => {
    const cfg = configFromEnv({ SMTP_HOST: "smtp.gmail.com", TEST_RECIPIENT: "me@example.com" });
    if (!cfg.ok) throw new Error("expected ok");
    expect(() => assertSafe(cfg, founder)).toThrow(/allowlist/);
    expect(() => assertSafe(cfg, "ME@example.com")).not.toThrow();
  });

  it("capture sinks never deliver to the founder either", () => {
    for (const env of [{ MAILPIT_SMTP: "localhost:1025" }, {}]) {
      const cfg = configFromEnv(env);
      if (!cfg.ok) throw new Error("expected ok");
      expect(cfg.transport).not.toBe("smtp");
      expect(resolveDelivery(cfg, { intendedTo: founder, userEmail: "me@example.com" }).deliverTo).toBe("me@example.com");
      expect(resolveDelivery(cfg, { intendedTo: founder, userEmail: "not an email" }).deliverTo).toBe("you@warmline.test");
    }
  });

  it("mailpit is chosen only when configured, real SMTP wins when both are set", () => {
    expect(configFromEnv({ MAILPIT_SMTP: "localhost:1025" })).toMatchObject({ ok: true, transport: "mailpit" });
    expect(configFromEnv({})).toMatchObject({ ok: true, transport: "ethereal" });
    expect(configFromEnv({ MAILPIT_SMTP: "x:1", SMTP_HOST: "h", TEST_RECIPIENT: "a@b.co" })).toMatchObject({ transport: "smtp" });
  });
});

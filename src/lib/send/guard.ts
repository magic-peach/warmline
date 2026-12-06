// Where a "send" may go. This is the safety rule of the whole app: no email ever reaches a
// founder. Delivery is decided here, on the server, from server configuration only.
// Nothing in the request can choose the recipient of a real delivery.
//
//   smtp      real delivery (e.g. Gmail app password), ONLY to TEST_RECIPIENT from env.
//   mailpit   local capture sink (docker); nothing leaves the machine.
//   ethereal  nodemailer's public test service; mail is captured, never delivered.

export type Transport = "smtp" | "mailpit" | "ethereal";

export type SendConfig =
  | { ok: true; transport: Transport; allowlist: string[]; smtp?: { host: string; port: number; secure: boolean; user?: string; pass?: string } }
  | { ok: false; error: string };

const EMAIL = /^[^\s@<>(),;:"]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;
export const isEmail = (s: string) => EMAIL.test(s.trim());

export function configFromEnv(env: Record<string, string | undefined>): SendConfig {
  const recipient = env.TEST_RECIPIENT?.trim().toLowerCase();
  if (env.SMTP_HOST) {
    if (!recipient || !isEmail(recipient))
      return { ok: false, error: "SMTP_HOST is set but TEST_RECIPIENT is missing or invalid; real sends need your own address in TEST_RECIPIENT." };
    return {
      ok: true,
      transport: "smtp",
      allowlist: [recipient],
      smtp: {
        host: env.SMTP_HOST,
        port: Number(env.SMTP_PORT ?? 465),
        secure: (env.SMTP_SECURE ?? "true") !== "false",
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    };
  }
  if (env.MAILPIT_SMTP) {
    const [host, port] = env.MAILPIT_SMTP.split(":");
    return { ok: true, transport: "mailpit", allowlist: [], smtp: { host, port: Number(port ?? 1025), secure: false } };
  }
  return { ok: true, transport: "ethereal", allowlist: [] };
}

export type Delivery = {
  deliverTo: string;
  /** True when the address the user wrote to is not where it went. */
  rewritten: boolean;
  notice: string;
};

/**
 * The address a message is actually delivered to.
 * - smtp: always the single allowlisted address; the request cannot change it.
 * - capture sinks: the user's own address if valid, else a .test placeholder. Nothing is
 *   delivered by these transports anyway.
 */
export function resolveDelivery(cfg: Extract<SendConfig, { ok: true }>, req: { intendedTo?: string; userEmail?: string; founderName?: string }): Delivery {
  const intended = (req.intendedTo ?? "").trim();
  let deliverTo: string;
  if (cfg.transport === "smtp") {
    deliverTo = cfg.allowlist[0];
  } else {
    const own = (req.userEmail ?? "").trim().toLowerCase();
    deliverTo = isEmail(own) ? own : "you@warmline.test";
  }
  const who = req.founderName ? req.founderName : intended || "the founder";
  const rewritten = intended.toLowerCase() !== deliverTo;
  const where = cfg.transport === "smtp" ? `your inbox (${deliverTo})` : cfg.transport === "mailpit" ? "Mailpit on this machine" : "an Ethereal test inbox";
  return { deliverTo, rewritten, notice: `Test mode: delivered to ${where}, not to ${who}.` };
}

/** Last line of defence, called right before handing the message to nodemailer. */
export function assertSafe(cfg: Extract<SendConfig, { ok: true }>, to: string): void {
  if (cfg.transport === "smtp" && !cfg.allowlist.includes(to.toLowerCase()))
    throw new Error(`refusing to send to ${to}: not on the allowlist`);
}

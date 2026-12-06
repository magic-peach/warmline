import { connection } from "next/server";
import nodemailer, { type TestAccount, type Transporter } from "nodemailer";
import { z } from "zod";
import { assertSafe, configFromEnv, resolveDelivery } from "@/lib/send/guard";

const Body = z.object({
  subject: z.string().min(1).max(200),
  text: z.string().min(1).max(5000),
  userEmail: z.string().max(200).optional(),
  userName: z.string().max(120).optional(),
  founderName: z.string().max(120).optional(),
  /** Display only: shown in the notice. Never used as a recipient. */
  intendedTo: z.string().max(200).optional(),
});

let ethereal: Promise<TestAccount> | null = null;

export async function POST(request: Request) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const req = parsed.data;

  const cfg = configFromEnv(process.env);
  if (!cfg.ok) return Response.json({ error: cfg.error }, { status: 500 });
  const delivery = resolveDelivery(cfg, req);

  try {
    let transporter: Transporter;
    let from = "Warmline test <test@warmline.test>";
    if (cfg.transport === "ethereal") {
      ethereal ??= nodemailer.createTestAccount();
      const acct = await ethereal;
      transporter = nodemailer.createTransport({ host: acct.smtp.host, port: acct.smtp.port, secure: acct.smtp.secure, auth: { user: acct.user, pass: acct.pass } });
      from = `Warmline test <${acct.user}>`;
    } else {
      const s = cfg.smtp!;
      transporter = nodemailer.createTransport({
        host: s.host,
        port: s.port,
        secure: s.secure,
        auth: s.user && s.pass ? { user: s.user, pass: s.pass } : undefined,
      });
      if (cfg.transport === "smtp" && s.user) from = `Warmline test <${s.user}>`;
    }
    assertSafe(cfg, delivery.deliverTo);
    const info = await transporter.sendMail({
      from,
      to: delivery.deliverTo,
      subject: `[TEST] ${req.subject}`,
      text: `${req.text}\n\n--\n${delivery.notice}\nSent from Warmline in test mode. No founder received this.`,
      headers: { "X-Warmline-Test": "true" },
    });
    const previewUrl = cfg.transport === "ethereal" ? nodemailer.getTestMessageUrl(info) || undefined : undefined;
    return Response.json({
      deliveredTo: delivery.deliverTo,
      transport: cfg.transport,
      notice: delivery.notice,
      messageId: info.messageId,
      previewUrl,
      mailpitUrl: cfg.transport === "mailpit" ? (process.env.MAILPIT_UI ?? "http://localhost:8025") : undefined,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const hint = cfg.transport === "mailpit" ? " Is Mailpit running? (docker compose up -d mailpit)" : "";
    return Response.json({ error: `Send failed: ${msg}.${hint}` }, { status: 502 });
  }
}

/** Which transport is configured. The real recipient is masked: this endpoint is public. */
export async function GET() {
  await connection();
  const cfg = configFromEnv(process.env);
  if (!cfg.ok) return Response.json({ transport: null, error: cfg.error });
  const mask = (a: string) => a.replace(/^(.)[^@]*(@.*)$/, "$1•••$2");
  return Response.json({ transport: cfg.transport, recipient: cfg.transport === "smtp" ? mask(cfg.allowlist[0]) : null });
}

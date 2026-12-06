// Proxy to a local Ollama, used when the app runs on the user's machine. The Ollama address
// comes from the server's environment only (never from the request). On a hosted deploy
// there is no Ollama, GET reports "unavailable", and the browser falls back to WebLLM or rules.
import { connection } from "next/server";
import { z } from "zod";

const OLLAMA = process.env.OLLAMA_URL ?? "http://127.0.0.1:11434";
const MODEL = process.env.OLLAMA_MODEL ?? "qwen2.5:7b";
const enabled = () => !["1", "true", "yes"].includes((process.env.DISABLE_OLLAMA ?? "").toLowerCase());

const Body = z.object({
  system: z.string().max(8000),
  prompt: z.string().max(24000),
  json: z.boolean().optional(),
  temperature: z.number().min(0).max(1.5).optional(),
});

export async function GET() {
  await connection();
  if (!enabled()) return Response.json({ available: false, reason: "disabled" });
  try {
    const res = await fetch(`${OLLAMA}/api/tags`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return Response.json({ available: false, reason: `HTTP ${res.status}` });
    const tags = (await res.json()) as { models?: { name: string }[] };
    const has = (tags.models ?? []).some((m) => m.name === MODEL || m.name.startsWith(MODEL + ":"));
    return Response.json({ available: has, model: MODEL, reason: has ? null : `model ${MODEL} not pulled` });
  } catch {
    return Response.json({ available: false, reason: "no Ollama on this server" });
  }
}

export async function POST(request: Request) {
  if (!enabled()) return Response.json({ error: "Ollama is disabled" }, { status: 503 });
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Invalid request" }, { status: 400 });
  const { system, prompt, json, temperature } = parsed.data;
  try {
    const res = await fetch(`${OLLAMA}/api/chat`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(120_000),
      body: JSON.stringify({
        model: MODEL,
        stream: false,
        format: json ? "json" : undefined,
        options: { num_ctx: 8192, temperature: temperature ?? 0.3 },
        messages: [
          { role: "system", content: system },
          { role: "user", content: prompt },
        ],
      }),
    });
    if (!res.ok) return Response.json({ error: `Ollama HTTP ${res.status}` }, { status: 502 });
    const data = (await res.json()) as { message?: { content?: string } };
    return Response.json({ text: data.message?.content ?? "", model: MODEL });
  } catch (e) {
    return Response.json({ error: `Ollama unreachable: ${e instanceof Error ? e.message : e}` }, { status: 502 });
  }
}

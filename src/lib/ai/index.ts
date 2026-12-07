"use client";
// Which AI runs, chosen automatically and shown in the UI:
//   1. Ollama (qwen2.5:7b) when the app runs on a machine that has it  — best quality
//   2. WebLLM in the browser when WebGPU exists and the user lets it download (~1 GB once)
//   3. Rules and templates — always available, no model at all
// Every caller must handle `null` (no model answer) by using the rules path.

export type Tier = "ollama" | "webllm" | "rules";
export type AiState = {
  tier: Tier;
  checked: boolean;
  ollama: { available: boolean; model?: string; reason?: string | null };
  webgpu: boolean;
  webllm: { status: "idle" | "loading" | "ready" | "error"; progress: number; text: string; model: string };
};

export const WEBLLM_MODEL = "Qwen2.5-1.5B-Instruct-q4f16_1-MLC";

let state: AiState = {
  tier: "rules",
  checked: false,
  ollama: { available: false },
  webgpu: false,
  webllm: { status: "idle", progress: 0, text: "", model: WEBLLM_MODEL },
};
const listeners = new Set<() => void>();
const set = (patch: Partial<AiState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
export const aiStore = {
  get: () => state,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

function pickTier(): Tier {
  if (state.ollama.available) return "ollama";
  if (state.webllm.status === "ready") return "webllm";
  return "rules";
}

let detecting: Promise<void> | null = null;
export function detectAi(): Promise<void> {
  detecting ??= (async () => {
    const webgpu = typeof navigator !== "undefined" && "gpu" in navigator;
    let ollama: AiState["ollama"] = { available: false };
    try {
      const r = await fetch("/api/ollama", { cache: "no-store" });
      ollama = await r.json();
    } catch {
      ollama = { available: false, reason: "no server" };
    }
    set({ webgpu, ollama, checked: true });
    set({ tier: pickTier() });
  })();
  return detecting;
}

/** Use rules even if a model is available (user's choice, e.g. for speed). */
let forceRules = false;
export function setForceRules(v: boolean) {
  forceRules = v;
  set({ tier: v ? "rules" : pickTier() });
}

type WebLlmEngine = {
  chat: { completions: { create: (req: unknown) => Promise<{ choices: { message: { content: string | null } }[] }> } };
};
let engine: WebLlmEngine | null = null;

export async function loadWebLlm(): Promise<void> {
  if (state.webllm.status === "loading" || state.webllm.status === "ready") return;
  if (!state.webgpu) {
    set({ webllm: { ...state.webllm, status: "error", text: "This browser has no WebGPU." } });
    return;
  }
  set({ webllm: { ...state.webllm, status: "loading", progress: 0, text: "Starting" } });
  try {
    const webllm = await import("@mlc-ai/web-llm");
    engine = (await webllm.CreateMLCEngine(WEBLLM_MODEL, {
      initProgressCallback: (p: { progress: number; text: string }) =>
        set({ webllm: { ...state.webllm, status: "loading", progress: p.progress, text: p.text } }),
    })) as unknown as WebLlmEngine;
    set({ webllm: { ...state.webllm, status: "ready", progress: 1, text: "Ready" } });
    set({ tier: forceRules ? "rules" : pickTier() });
  } catch (e) {
    set({ webllm: { ...state.webllm, status: "error", text: e instanceof Error ? e.message : String(e) } });
  }
}

/** Ask the current model. Returns null when the tier is "rules" or the model fails. */
export async function complete(req: { system: string; prompt: string; json?: boolean; temperature?: number }): Promise<{ text: string; by: Tier } | null> {
  const tier = forceRules ? "rules" : state.tier;
  try {
    if (tier === "ollama") {
      const r = await fetch("/api/ollama", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(req) });
      if (!r.ok) return null;
      const d = (await r.json()) as { text?: string };
      return d.text ? { text: d.text, by: "ollama" } : null;
    }
    if (tier === "webllm" && engine) {
      const out = await engine.chat.completions.create({
        messages: [
          { role: "system", content: req.system },
          { role: "user", content: req.prompt },
        ],
        temperature: req.temperature ?? 0.3,
        // No response_format: WebLLM 0.2.89's grammar matcher throws on {type: "json_object"}
        // ("Cannot pass non-string to std::string"). The prompt asks for JSON and
        // parseJsonLoose pulls it out of the reply.
      });
      const text = out.choices[0]?.message.content ?? "";
      return text ? { text, by: "webllm" } : null;
    }
  } catch (e) {
    console.warn(`[warmline] ${tier} call failed`, e);
    return null;
  }
  return null;
}

/** Pull the first JSON object out of a model reply (models sometimes wrap it in prose). */
export function parseJsonLoose(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      return JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
}

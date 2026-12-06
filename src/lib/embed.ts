"use client";
// Semantic similarity in the browser. Loads transformers.js and the 23 MB MiniLM model only
// when the People page asks for it; until then ranking uses word overlap.
type Store = { status: "idle" | "loading" | "ready" | "error"; detail: string };
let store: Store = { status: "idle", detail: "" };
const listeners = new Set<() => void>();
const set = (s: Store) => {
  store = s;
  listeners.forEach((l) => l());
};
export const embedStore = {
  get: () => store,
  subscribe: (l: () => void) => {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

type Extractor = (t: string, o: { pooling: "mean"; normalize: boolean }) => Promise<{ data: Float32Array }>;
let extractor: Promise<Extractor> | null = null;
let table: Promise<{ dim: number; scale: number; vectors: Map<string, Int8Array> }> | null = null;

function loadTable() {
  table ??= fetch("/data/embeddings.json")
    .then((r) => r.json())
    .then((j: { dim: number; scale: number; vectors: Record<string, string> }) => {
      const vectors = new Map<string, Int8Array>();
      for (const [id, b64] of Object.entries(j.vectors)) {
        const bin = atob(b64);
        const arr = new Int8Array(bin.length);
        for (let i = 0; i < bin.length; i++) arr[i] = (bin.charCodeAt(i) << 24) >> 24;
        vectors.set(id, arr);
      }
      return { dim: j.dim, scale: j.scale, vectors };
    });
  return table;
}

function loadModel() {
  extractor ??= (async () => {
    const t = await import("@huggingface/transformers");
    const p = await t.pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", { dtype: "q8" });
    return p as unknown as Extractor;
  })();
  return extractor;
}

/** Cosine similarity between the user's text and every founder, mapped to 0..1. */
export async function semanticScores(userText: string): Promise<Map<string, number> | null> {
  if (!userText.trim()) return null;
  try {
    if (store.status !== "ready") set({ status: "loading", detail: "Loading the matching model (23 MB, once)" });
    const [ex, tab] = await Promise.all([loadModel(), loadTable()]);
    const out = await ex(userText.slice(0, 2000), { pooling: "mean", normalize: true });
    const u = out.data;
    const res = new Map<string, number>();
    for (const [id, v] of tab.vectors) {
      let dot = 0;
      for (let i = 0; i < tab.dim; i++) dot += u[i] * (v[i] / tab.scale);
      // MiniLM cosine for related texts sits around 0.2-0.6; stretch that to 0..1.
      res.set(id, Math.max(0, Math.min(1, (dot - 0.1) / 0.5)));
    }
    set({ status: "ready", detail: "Semantic matching on" });
    return res;
  } catch (e) {
    set({ status: "error", detail: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

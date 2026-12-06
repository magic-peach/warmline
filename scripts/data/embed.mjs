// Step 3: precompute a sentence embedding for every founder + startup, so the browser only
// has to embed the user's profile. Model: Xenova/all-MiniLM-L6-v2 (384 dims), the same
// model the browser loads. Vectors are L2-normalised and stored as int8 (x127) in base64.
//
// Output: public/data/embeddings.json. Usage: node scripts/data/embed.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pipeline } from "@huggingface/transformers";

export const MODEL = "Xenova/all-MiniLM-L6-v2";
// Keep in step with startupText() in src/lib/match/score.ts.
const textFor = (s, f) =>
  [s.name, s.one_liner, s.description, s.sector_tags.join(", "), s.tech_hints.map((t) => t.value).join(", "), f?.bio ?? ""].join(". ");

const db = JSON.parse(await readFile("data/startups.json", "utf8"));
const extract = await pipeline("feature-extraction", MODEL, { dtype: "q8" });
const vectors = {};
for (const s of db.startups) {
  for (const f of s.founders) {
    const out = await extract(textFor(s, f).slice(0, 2000), { pooling: "mean", normalize: true });
    const arr = Int8Array.from(out.data, (x) => Math.max(-127, Math.min(127, Math.round(x * 127))));
    vectors[f.id] = Buffer.from(arr.buffer).toString("base64");
  }
}
await mkdir("public/data", { recursive: true });
await writeFile("public/data/embeddings.json", JSON.stringify({ model: MODEL, dim: 384, scale: 127, generated_at: new Date().toISOString(), vectors }));
console.log(`embedded ${Object.keys(vectors).length} founders with ${MODEL}`);

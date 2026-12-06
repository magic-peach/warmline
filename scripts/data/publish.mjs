// Copies the committed database into public/ so the app can fetch it as a static file.
// Runs before dev and build; data/ stays the single source of truth.
import { copyFile, mkdir } from "node:fs/promises";
await mkdir("public/data", { recursive: true });
for (const f of ["startups.json", "emails-report.json"]) await copyFile(`data/${f}`, `public/data/${f}`);

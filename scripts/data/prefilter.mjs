// The selection rule from data/criteria.json, as one function shared by fetch-yc.mjs and
// discover.mjs. Returns null when a yc-oss company passes, else the first reason it fails.
import { readFileSync } from "node:fs";

const criteria = JSON.parse(readFileSync("data/criteria.json", "utf8"));
const batchYear = (b) => Number((b ?? "").match(/(\d{4})/)?.[1] ?? 0);

export function prefilterReason(c) {
  const inIndia = (c.regions ?? []).includes("India") || /\bIndia\b/.test(c.all_locations ?? "");
  if (!inIndia) return `YC lists the location as ${c.all_locations || (c.regions ?? []).join(", ") || "unknown"}`;
  if (!criteria.status.includes(c.status)) return `status ${c.status}`;
  if (!criteria.stage.includes(c.stage)) return `stage ${c.stage}, not Early`;
  if (batchYear(c.batch) < criteria.min_batch_year) return `batch ${c.batch}, before ${criteria.min_batch_year}`;
  if ((c.team_size ?? 0) > criteria.max_team_size) return `team of ${c.team_size}`;
  const tags = c.tags ?? [];
  const bad = tags.find((t) => criteria.exclude_tags.includes(t));
  if (bad) return `excluded tag ${bad}`;
  const software = tags.some((t) => criteria.software_tags.includes(t)) || criteria.software_industries.includes(c.industry);
  if (!software) return `no software tag (${[c.industry, ...tags].filter(Boolean).join(", ")})`;
  return null;
}
export const prefilter = (c) => prefilterReason(c) === null;

// "Build something for them": 2-3 small project ideas per startup, each grounded in a public
// fact about its product (with the URL) and in the user's own skills, scoped to 1-2 days.
// They are suggestions. An email may only say something was built once the user ticks
// "I built this" and adds a link (enforced by the checker).
import type { Startup, UserFact } from "./types";

export type Idea = {
  id: string;
  title: string;
  grounding: { text: string; url: string }[];
  scope: string[];
  readme: string[];
  hook: string; // used only after "I built this" + link
  skills: string[];
};

const has = (s: Startup, re: RegExp) => re.test(`${s.one_liner} ${s.description} ${s.sector_tags.join(" ")}`);

export function ideasFor(s: Startup, facts: UserFact[]): Idea[] {
  const url = s.sources[0]?.url ?? s.website ?? "";
  const product = { text: `${s.name}: ${s.one_liner}`, url };
  const mySkills = facts.filter((f) => f.kind === "skill").map((f) => f.value);
  const theirTech = s.tech_hints.map((t) => t.value);
  const shared = mySkills.filter((m) => theirTech.some((t) => t.toLowerCase() === m.toLowerCase()));
  const lang = shared[0] ?? mySkills.find((m) => /^(Go|Python|TypeScript|Rust|Java|Kotlin|React|Next\.js|Node\.js)$/.test(m)) ?? mySkills[0] ?? "your main language";
  const techG = s.tech_hints[0] ? [{ text: `Uses ${s.tech_hints[0].value}`, url: s.tech_hints[0].source_url }] : [];
  const out: Idea[] = [];

  if (has(s, /\b(AI|LLM|agent|GPT|generative|copilot|assistant)\b/i))
    out.push({
      id: "eval",
      title: `A small evaluation set for ${s.name}'s use case`,
      grounding: [product],
      scope: ["Write 20-30 realistic inputs for the task their one-liner describes", `Score two open models on them with a ${lang} script`, "Note where they fail, with examples"],
      readme: ["What task, from their public description", "The test set and how it was made", "Results table and three failure examples", "How to run it", "What I'd test next"],
      hook: `I put together a small evaluation set for the kind of task ${s.name} works on`,
      skills: [lang],
    });
  if (has(s, /\b(developer|devtools?|api|sdk|infrastructure|observability|cli|open[- ]source|platform)\b/i))
    out.push({
      id: "integration",
      title: `A ${lang} example project using ${s.name}'s public docs`,
      grounding: [product, ...techG],
      scope: ["Read their public docs or quick-start", `Build the smallest working example in ${lang}`, "Write down every place the docs confused you"],
      readme: ["What it shows", "Setup in five commands", "Notes on the docs: what was unclear", "Possible next example"],
      hook: `I wrote a small ${lang} example on top of ${s.name}'s public docs`,
      skills: [lang],
    });
  if (out.length < 2 || has(s, /\b(saas|b2b|dashboard|workflow|automation|teams?|sales|hr|finance|analytics)\b/i))
    out.push({
      id: "teardown",
      title: `A one-page teardown of ${s.name}'s onboarding, plus one prototype fix`,
      grounding: [product],
      scope: ["Go through their public site and sign-up as a new user would", "Pick the one rough step you'd fix", `Prototype the fix as a clickable page (${mySkills.includes("React") ? "React" : "HTML"})`],
      readme: ["What I looked at and when", "The step I'd change, with a screenshot", "The prototype and how to open it", "What I couldn't see from outside"],
      hook: `I wrote a one-page teardown of ${s.name}'s onboarding with a small prototype`,
      skills: mySkills.includes("React") ? ["React"] : [],
    });
  if (out.length < 2)
    out.push({
      id: "clone-core",
      title: `A tiny version of the core idea behind ${s.name}`,
      grounding: [product],
      scope: ["Take the one-liner literally and pick its smallest useful slice", `Build it in ${lang} in a day`, "List what the real product clearly does better"],
      readme: ["The slice I built and why", "How to run it", "Where it falls short of the real thing", "What I learned about the problem"],
      hook: `I built a tiny version of the core idea behind ${s.name} to understand the problem`,
      skills: [lang],
    });
  return out.slice(0, 3);
}

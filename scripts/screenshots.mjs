// README screenshots of the demo flow. Needs a running server:
//   DISABLE_OLLAMA=1 MAILPIT_SMTP=127.0.0.1:1025 npm run build && npx next start -p 3140
//   node scripts/screenshots.mjs http://127.0.0.1:3140
import { chromium } from "@playwright/test";

const base = process.argv[2] ?? "http://127.0.0.1:3140";
const browser = await chromium.launch();
for (const theme of ["light", "dark"]) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: theme });
  const page = await ctx.newPage();
  const shot = (name) => page.screenshot({ path: `docs/screenshots/${name}-${theme}.png` });
  await page.goto(base + "/");
  await page.getByTestId("use-demo").click();
  await page.getByText(/facts found with rules/).waitFor();
  await page.getByLabel("Your email (test sends go here)").fill("ananya.demo@example.com");
  await page.getByRole("button", { name: "IIT Delhi", exact: true }).click();
  await shot("1-background");
  await page.keyboard.press("Escape");
  await page.goto(base + "/people");
  await page.getByText("semantic (MiniLM").waitFor({ timeout: 60_000 });
  const first = page.getByRole("list", { name: "Ranked founders" }).locator("> li").first();
  await first.locator(".cited").first().click();
  await shot("2-people");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Draft the top 5" }).click();
  await page.waitForURL(/\/review/);
  await page.getByRole("button", { name: "Send test to me" }).click();
  await page.getByText("Test mode: delivered to").waitFor({ timeout: 30_000 });
  await page.waitForTimeout(600);
  await shot("3-review");
  await page.locator("article a").first().click();
  await page.getByText("Research notes").waitFor();
  await shot("4-profile");
  await page.goto(base + "/track");
  await page.getByText("Follow-ups overdue").waitFor();
  await shot("5-track");
  await page.goto(base + "/data");
  await page.getByText("Email finder audit").waitFor();
  await shot("6-data");
  await ctx.close();
}
await browser.close();
console.log("saved to docs/screenshots/");

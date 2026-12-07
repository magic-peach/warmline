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
  await page.goto(base + "/matches");
  await page.getByText("semantic (MiniLM").waitFor({ timeout: 60_000 });
  const first = page.getByRole("list", { name: "Ranked founders" }).locator("> li").first();
  await first.locator(".cited").first().click();
  await shot("2-people");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Draft the top 5" }).click();
  await page.waitForURL(/\/review/);
  await page.getByRole("link", { name: "Open in Compose" }).click();
  await page.waitForURL(/\/compose/);
  await page.getByRole("button", { name: "Send test to me" }).click();
  await page.getByText("Test mode: delivered to").first().waitFor({ timeout: 30_000 });
  await page.waitForTimeout(600);
  await shot("3-review");
  // Pitch coach and deliverability, below the letter.
  await page.locator("#coach-h").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -80));
  await shot("7-coach");
  // A pasted reply, classified, with its answer draft.
  await page.locator("section:has(#reply-h) textarea").fill("Thanks for writing! We're heads down until our launch; can you circle back next month?");
  await page.getByRole("button", { name: "Classify" }).click();
  await page.getByText("Answer draft").waitFor();
  await page.locator("#reply-h").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, 200));
  await shot("9-reply");
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator("article a").first().click();
  await page.getByRole("heading", { name: /^Brief on/ }).waitFor();
  await shot("4-profile");
  await page.locator("#intros-h").scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -80));
  await shot("8-founder-tools");
  await page.goto(base + "/outreach");
  await page.getByText("Follow-ups overdue").waitFor();
  await shot("5-track");
  await page.goto(base + "/tools");
  await page.locator("#data-h").scrollIntoViewIfNeeded();
  await page.getByText("Email finder audit").waitFor();
  await shot("6-data");
  // Phone-sized matches with the tab bar.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + "/matches");
  await page.getByText("semantic (MiniLM").waitFor({ timeout: 60_000 });
  await shot("10-mobile");
  await ctx.close();
}
await browser.close();
console.log("saved to docs/screenshots/");

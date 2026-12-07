import { expect, test } from "@playwright/test";

// Phone-sized run: the tab bar carries the flow, and the main screens fit without sideways scrolling.
test("mobile: demo to a test send via the tab bar", async ({ page }) => {
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
  await page.goto("/");
  await page.getByTestId("use-demo").click();
  await expect(page.getByText(/facts found with rules/)).toBeVisible();
  await page.getByLabel("Your email (test sends go here)").fill("ananya.demo@example.com");

  const tabs = page.getByRole("navigation", { name: "Main" });
  await tabs.getByRole("link", { name: "Matches" }).click();
  await expect(page.getByRole("heading", { name: "Matches", level: 1 })).toBeVisible();
  await expect(tabs.getByRole("link", { name: "Matches" })).toHaveAttribute("aria-current", "page");
  const first = page.getByRole("list", { name: "Ranked founders" }).locator("> li").first();
  await first.getByRole("button", { name: "Write email" }).click();
  await expect(page).toHaveURL(/\/compose\?f=/, { timeout: 20_000 });

  await page.getByRole("button", { name: "Send test to me" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Test mode: delivered to" })).toBeVisible({ timeout: 30_000 });

  await tabs.getByRole("link", { name: "Outreach" }).click();
  await expect(page.getByRole("region", { name: "Sent (test)" })).toContainText("Follow up");

  for (const path of ["/", "/matches", "/compose", "/review", "/outreach", "/tools"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(1);
  }
});

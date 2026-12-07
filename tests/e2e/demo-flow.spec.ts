import { expect, test } from "@playwright/test";

// The whole flow with the demo profile: background review -> matches -> founder page -> compose -> test send -> outreach.
test("demo profile to a test send", async ({ page }) => {
  page.on("console", (m) => m.type() === "error" && console.log("BROWSER:", m.text()));
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
  await page.goto("/");
  await page.getByTestId("use-demo").click();
  await expect(page.getByText(/facts found with rules/)).toBeVisible();
  await expect(page.getByRole("button", { name: "IIT Delhi", exact: true })).toBeVisible();

  // Provenance: the fact opens to the CV line it came from.
  await page.getByRole("button", { name: "IIT Delhi", exact: true }).click();
  await expect(page.getByRole("note")).toContainText("line");

  await page.getByLabel("Your email (test sends go here)").fill("ananya.demo@example.com");

  await page.getByRole("link", { name: "See your matches" }).click();
  await expect(page.getByRole("heading", { name: "Matches", level: 1 })).toBeVisible();
  const first = page.getByRole("list", { name: "Ranked founders" }).locator("> li").first();
  await expect(first).toContainText(/You and .+ both|is in|where you are/);
  // The evidence thread names both sides.
  await expect(first.locator(".thread")).toContainText("You");
  await expect(first.locator(".thread")).toContainText("Them");

  // Filters live in the URL.
  await page.getByRole("button", { name: "Hiring engineers now" }).click();
  await expect(page).toHaveURL(/hiring=1/);
  await page.getByRole("button", { name: "Clear filters" }).first().click();

  // Founder page, then compose from there.
  await first.getByRole("link", { name: "Profile" }).click();
  await expect(page.getByRole("heading", { name: /^Brief on/ })).toBeVisible();
  await page.getByRole("button", { name: "Write email" }).click();

  await expect(page).toHaveURL(/\/compose\?f=/, { timeout: 20_000 });
  await expect(page.getByText("Every sentence is backed by a fact")).toBeVisible();
  await expect(page.getByText(/of 120 words/)).toBeVisible();

  // A made-up claim is caught and blocks the send.
  await page.locator(".letter p button").nth(1).click();
  await page.keyboard.press("Escape");
  await page.locator(".letter .group").nth(1).hover();
  await page.locator(".letter .group").nth(1).getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Edit sentence 2").fill("I won the ACM ICPC World Finals at Google in 2024.");
  await page.getByRole("button", { name: "Save sentence" }).click();
  await expect(page.getByText(/Unsupported, edit or remove/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Send test to me" })).toBeDisabled();

  // Remove it and send.
  await page.locator(".letter .group").nth(1).hover();
  await page.locator(".letter .group").nth(1).getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("button", { name: "Send test to me" })).toBeEnabled();
  await page.getByRole("button", { name: "Send test to me" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Test mode: delivered to" })).toContainText(/not to /, { timeout: 30_000 });

  await page.getByRole("link", { name: "Outreach" }).click();
  await expect(page.getByRole("region", { name: "Sent (test)" })).toContainText("Follow up");
});

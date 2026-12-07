import { expect, test } from "@playwright/test";

// The newer tools on one founder: brief, paste, build-for-them (and the checker rule that
// guards it), pitch coach, deliverability, reply logging that stops the follow-ups.
test("founder tools, coach, deliverability, reply", async ({ page }) => {
  page.on("pageerror", (e) => console.log("PAGEERROR:", e.message));
  await page.goto("/");
  await page.getByTestId("use-demo").click();
  await expect(page.getByRole("button", { name: "IIT Delhi", exact: true })).toBeVisible();
  await page.getByLabel("Your email (test sends go here)").fill("ananya.demo@example.com");

  // Founder page: brief with numbered sources, paste box, ideas.
  await page.goto("/people/rocketsdr--ayush-pateria");
  await expect(page.getByRole("heading", { name: /Brief on Ayush and RocketSDR/ })).toBeVisible();
  await expect(page.locator("#claim-1")).toContainText("RocketSDR");
  await page.getByLabel("Pasted profile text").fill("Ayush Pateria\nFounder at RocketSDR\nayush@example.com\nPreviously at Swiggy\nIIT Delhi");
  await expect(page.getByText(/Will keep: .*company Swiggy.*school IIT Delhi/)).toBeVisible();
  await page.getByRole("button", { name: /Keep these \d+ facts/ }).click();
  await expect(page.getByText("(LinkedIn paste, line 4)")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Build something for them" })).toBeVisible();

  // Draft, then the coach offers the pasted Swiggy fact; applying it keeps the checks green.
  await page.getByRole("button", { name: /Write email|Open draft/ }).first().click();
  await expect(page).toHaveURL(/\/review\?f=rocketsdr--ayush-pateria/, { timeout: 20_000 });
  const coach = page.getByRole("region", { name: "Pitch coach" });
  await expect(coach.getByText("Mention Swiggy")).toBeVisible();
  await coach.getByRole("listitem").filter({ hasText: "Mention Swiggy" }).getByRole("button", { name: "Apply tip" }).click();
  await expect(page.locator(".letter")).toContainText("I noticed you worked at Swiggy; I did too.");
  await expect(page.getByText("Every sentence is backed by a fact")).toBeVisible();

  // Claiming to have built something for them is blocked until 'I built this' + a link.
  await page.locator(".letter .group").nth(1).hover();
  await page.locator(".letter .group").nth(1).getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Edit sentence 2").fill("I built a small prototype of your sales outreach flow.");
  await page.getByRole("button", { name: "Save sentence" }).click();
  await expect(page.getByRole("button", { name: "Send test to me" })).toBeDisabled();
  await page.locator(".letter .group").nth(1).hover();
  await page.locator(".letter .group").nth(1).getByRole("button", { name: "Remove" }).click();

  await expect(page.getByRole("heading", { name: "Deliverability" })).toBeVisible();
  await expect(page.getByText(/Best time for the real send: Tue–Thu, 10:00–11:30 IST/)).toBeVisible();

  await page.getByRole("button", { name: "Send test to me" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Test mode: delivered to" })).toBeVisible({ timeout: 30_000 });

  // A reply: classified, logged, follow-ups stopped.
  await page.getByPlaceholder("Paste Ayush's reply").fill("Thanks! Happy to chat, are you free on Thursday?");
  await page.getByRole("button", { name: "Classify" }).click();
  await expect(page.getByText(/because of “happy to chat”/i)).toBeVisible();
  await page.getByRole("button", { name: "Log reply in the tracker" }).click();
  await expect(page.getByText(/stopped: Reply logged: interested/).first()).toBeVisible();
  await page.getByRole("link", { name: "Track outreach" }).click();
  await expect(page.getByRole("region", { name: "Replied" })).toContainText("Follow-ups stopped");
});

import { defineConfig, devices } from "@playwright/test";

const PORT = 3150;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: `http://127.0.0.1:${PORT}`, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: /mobile\.spec/ },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec/ },
  ],
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://127.0.0.1:${PORT}`,
    timeout: 240_000,
    reuseExistingServer: !process.env.CI,
    // Deterministic run: no local model; test sends go to Mailpit if it's running, else Ethereal.
    env: { DISABLE_OLLAMA: "1", ...(process.env.MAILPIT_SMTP ? { MAILPIT_SMTP: process.env.MAILPIT_SMTP } : {}) },
  },
});

import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  reporter: "list",
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: "http://127.0.0.1:5181",
    trace: "retain-on-failure",
    ...devices["Desktop Chrome"],
    ...(process.env.CHROME_PATH
      ? { launchOptions: { executablePath: process.env.CHROME_PATH } }
      : {}),
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "npm run dev:api",
      url: "http://127.0.0.1:8792/api/health",
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: { PORT: "8792", PLAN_STORE_PATH: ".data/e2e-plans.json" },
    },
    {
      command: "npm run dev:web -- --port 5181 --strictPort",
      url: "http://127.0.0.1:5181",
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: { API_TARGET: "http://127.0.0.1:8792" },
    },
  ],
});

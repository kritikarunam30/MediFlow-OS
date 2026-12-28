import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

// Its own ports and database, so a run never touches the app you may have open or its data.
const API = "http://localhost:8123";
const SITE = "http://localhost:4199";
const DATABASE = join(tmpdir(), "mediflow-e2e.db").replaceAll("\\", "/");
const BUILD = "node_modules/.e2e-build";

export default defineConfig({
  testDir: "e2e",
  // The tests share one hospital, as its users do, so they run one after another.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  retries: 0,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: SITE,
    timezoneId: "Asia/Kolkata",
    locale: "en-IN",
    trace: "retain-on-failure",
    // BROWSER_CHANNEL=chrome uses the Chrome on this computer, with an empty profile, instead of a download.
    channel: process.env.BROWSER_CHANNEL || undefined,
  },
  webServer: [
    {
      command: "python -m alembic upgrade head && python scripts/seed.py --reset && python -m uvicorn main:app --port 8123",
      cwd: "../backend",
      url: `${API}/health`,
      timeout: 60_000,
      env: {
        ENVIRONMENT: "test",
        SECRET_KEY: "browser-test-only-key-that-is-long-enough",
        DATABASE_URL: `sqlite:///${DATABASE}`,
        CORS_ORIGINS: SITE,
        SEED_PASSWORD: "mediflow-2026",
        // Empty on purpose: a test must never reach a paid service, and the app has to work without AI.
        GEMINI_API_KEY: "",
        GEMINI_API_KEYS: "",
        GROQ_API_KEY: "",
        GROK_API_KEY: "",
        XAI_API_KEY: "",
        WHATSAPP_ENABLED: "",
      },
    },
    {
      // The real build, not the development server, because that is what visitors get.
      command: `npx vite build --outDir ${BUILD} --logLevel warn && npx vite preview --outDir ${BUILD} --port 4199 --strictPort`,
      url: SITE,
      timeout: 60_000,
      env: { VITE_API_URL: API },
    },
  ],
});

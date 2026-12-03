import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: ".",
  testMatch: "explorer.spec.ts",
  use: { baseURL: "http://127.0.0.1:39173", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 960 } } },
    {
      name: "mobile",
      use: {
        viewport: { width: 360, height: 800 },
        isMobile: true,
        hasTouch: true,
      },
    },
  ],
  webServer: {
    command:
      "npm run start --workspace @unfold/web -- --hostname 127.0.0.1 --port 39173",
    cwd: new URL("../../", import.meta.url).pathname,
    url: "http://127.0.0.1:39173",
    timeout: 60_000,
  },
});

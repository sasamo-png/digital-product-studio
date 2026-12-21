import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  workers: 1,
  retries: 0,
  timeout: 25000,
  use: {
    baseURL: "http://127.0.0.1:3321",
    channel: "chrome",
    httpCredentials: {
      username: "studio",
      password: "studio-verification-only",
      send: "always",
    },
  },
  reporter: "list",
});

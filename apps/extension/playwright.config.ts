import { defineConfig } from "@playwright/test";
export default defineConfig({ testDir: "./e2e", fullyParallel: true, workers: 4, timeout: 45_000, reporter: "list" });

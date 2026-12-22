import { defineConfig } from "vitest/config";

// Tests check what machines do, not how fast this computer is today. Speed is measured by the scripts.
export default defineConfig({ test: { testTimeout: 180_000, hookTimeout: 180_000 } });

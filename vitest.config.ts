import { defineConfig } from "vitest/config";

// Plain Node tests for pure shared logic; no Cloudflare plugin needed.
export default defineConfig({ test: { include: ["src/**/*.test.ts"] } });

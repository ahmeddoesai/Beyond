import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Workers runtime module is unavailable in Node; tests use a minimal stand-in.
    alias: { "cloudflare:workers": fileURLToPath(new URL("./server/test/cloudflare-workers-stub.ts", import.meta.url)) },
  },
  // Agent worktrees live under .claude/; they are separate checkouts with their own tests.
  test: { exclude: [...configDefaults.exclude, ".claude/**"] },
});

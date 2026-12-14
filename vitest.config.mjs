// The examples are repositories of their own, tested with `node --test` inside
// the demo they build; vitest would collect their tests as the plugin's. A
// nested worktree is a whole checkout, tests included.
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: { exclude: [...configDefaults.exclude, "examples/**", ".claude/worktrees/**"], setupFiles: ["test/yield.mjs"] },
});

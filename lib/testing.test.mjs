import { existsSync, readFileSync, readdirSync } from "node:fs";
import { userInfo } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { hookEnv, project, runExit, runHook } from "./testing.mjs";
import { repoKey } from "./watch/record.mjs";

const real = path.join(userInfo().homedir, ".claude");
const watchOn = JSON.stringify({ watch: { enabled: true } });

describe("a hook run through the helpers with no HOME", () => {
  it("writes its watch log and audit line under a sandbox HOME, not the real one", async () => {
    const dir = project({ ".claude/stickler.json": watchOn });
    const marker = `git reset --hard # ${path.basename(dir)}`;
    const key = repoKey(dir);
    const log = path.join(real, "blocked-commands.log");
    const before = existsSync(log) ? readFileSync(log, "utf8") : "";

    const out = await runExit("guard-bash.mjs", { session_id: "s1", tool_name: "Bash", tool_input: { command: marker }, tool_use_id: "t1" }, dir);
    expect(out.status).toBe(2);

    const home = hookEnv(dir, {}).HOME;
    expect(home).not.toBe(userInfo().homedir);
    expect(readFileSync(path.join(home, ".claude", "stickler", "watch", key, "s1.jsonl"), "utf8")).toContain("git reset --hard");
    expect(readFileSync(path.join(home, ".claude", "blocked-commands.log"), "utf8")).toContain(marker);
    expect(existsSync(path.join(real, "stickler", "watch", key))).toBe(false);
    expect(existsSync(log) ? readFileSync(log, "utf8") : "").not.toContain(marker);
    expect(existsSync(log) ? readFileSync(log, "utf8").startsWith(before) : true).toBe(true);
  });

  it("does the same through runHook", async () => {
    const dir = project({ ".claude/stickler.json": watchOn });
    await runHook("guard-paths.mjs", { session_id: "s2", tool_name: "Edit", tool_input: { file_path: `${dir}/.env` }, tool_use_id: "t2" }, dir);
    expect(readdirSync(path.join(hookEnv(dir, {}).HOME, ".claude", "stickler", "watch", repoKey(dir)))).toEqual(["s2.jsonl"]);
    expect(existsSync(path.join(real, "stickler", "watch", repoKey(dir)))).toBe(false);
  });

  it("keeps a HOME the caller passes, and one the test set on the process", () => {
    const dir = project();
    expect(hookEnv(dir, { HOME: "/x" }).HOME).toBe("/x");
    const saved = process.env.HOME;
    process.env.HOME = "/elsewhere";
    try {
      expect(hookEnv(dir, {}).HOME).toBe("/elsewhere");
    } finally {
      process.env.HOME = saved;
    }
  });
});

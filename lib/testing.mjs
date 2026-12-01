/**
 * What the plugin's own tests share: a project on disk and a hook run on it.
 * A hook run gets a sandbox HOME (one temp dir per process, made on first use) unless the caller
 * passes `env.HOME` or the test already pointed `process.env.HOME` away from the real home, so a
 * hook's watch logs and audit log never land in the user's `~/.claude`. Downstream projects that
 * import these helpers get the same isolation.
 */
import { execFile } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import { PLUGIN_ROOT } from "./agent-types.mjs";

let sandboxHome;

/** The env a hook runs with: the process's, `CLAUDE_PROJECT_DIR`, then `env`; HOME is a sandbox when neither names one and the process's is the real home. */
export function hookEnv(dir, env) {
  const out = { ...process.env, CLAUDE_PROJECT_DIR: dir, ...env };
  if (!env.HOME && (!process.env.HOME || process.env.HOME === userInfo().homedir)) {
    sandboxHome ??= realpathSync(mkdtempSync(path.join(tmpdir(), "stickler-home-")));
    out.HOME = sandboxHome;
  }
  return out;
}

/** A directory outside git holding `files`, relative path to content. */
export function project(files = {}) {
  const dir = realpathSync(mkdtempSync(path.join(tmpdir(), "stickler-")));
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), content);
  }
  return dir;
}

/** An agent definition's text. */
export const agent = (front) => `---\n${front}\n---\n\nAn agent.\n`;

/** Runs `hooks/<hook>` on `input` in `dir`; its parsed output, or null when silent. */
export function runHook(hook, input, dir, env = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [path.join(PLUGIN_ROOT, "hooks", hook)],
      { cwd: dir, env: hookEnv(dir, env) },
      (error, stdout) => (error ? reject(error) : resolve(stdout.trim() ? JSON.parse(stdout).hookSpecificOutput : null)),
    );
    child.stdin.end(JSON.stringify({ cwd: dir, ...input }));
  });
}

/** Runs `hooks/<hook>` on `input` in `dir`; its exit status, stdout and stderr, for the hooks that answer by exit code. */
export function runExit(hook, input, dir, env = {}) {
  return new Promise((resolve) => {
    const child = execFile(
      process.execPath,
      [path.join(PLUGIN_ROOT, "hooks", hook)],
      { cwd: dir, env: hookEnv(dir, env) },
      (error, stdout, stderr) => resolve({ status: error ? error.code : 0, stdout, stderr }),
    );
    child.stdin.end(JSON.stringify({ cwd: dir, ...input }));
  });
}

/** Runs `hooks/<hook>` on `input` in `dir`; its whole parsed output, for the hooks that answer outside `hookSpecificOutput`. */
export function runJson(hook, input, dir, env = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(
      process.execPath,
      [path.join(PLUGIN_ROOT, "hooks", hook)],
      { cwd: dir, env: hookEnv(dir, env) },
      (error, stdout) => (error ? reject(error) : resolve(stdout.trim() ? JSON.parse(stdout) : null)),
    );
    child.stdin.end(JSON.stringify({ cwd: dir, ...input }));
  });
}

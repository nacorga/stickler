import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { STUBS, sandbox } from "../test/cases-runner.mjs";

const SCRIPT = path.join(import.meta.dirname, "watch-pr.mjs");
const boxes = [];
afterEach(() => boxes.splice(0).forEach((b) => b.cleanup()));

/** Runs the watcher on the stub's pull request `n`; `env` shapes what the stub answers. */
function watch(args, { env = {}, config = { branches: { integration: "develop" } }, box = sandbox({ config }) } = {}) {
  boxes.push(box);
  const r = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd: box.repo,
    encoding: "utf8",
    timeout: 20000,
    env: { ...process.env, PATH: `${STUBS}:${process.env.PATH}`, STICKLER_POLL_MS: "20", STICKLER_REGISTER_MS: "200", ...env },
  });
  return { status: r.status, out: r.stdout.trim().split("\n"), box };
}
const view = (fields) => JSON.stringify({ state: "OPEN", mergeable: "MERGEABLE", headRefName: "topic", headRefOid: "aaa", ...fields });

describe("watch-pr.mjs checks", () => {
  it("is GREEN when the checks of a pull request into a CI base pass", () => {
    expect(watch(["2"], { env: { GH_STUB_CHECKS_STATUS: "0" } })).toMatchObject({ status: 0, out: ["GREEN"] });
  });

  it("waits for the first run to register before reading the checks", () => {
    const box = sandbox({ config: { branches: { integration: "develop" } } });
    const first = path.join(box.dir, "first");
    expect(watch(["2"], { box, env: { GH_STUB_FIRST_EMPTY: first } })).toMatchObject({ status: 0, out: ["GREEN"] });
  });

  it("gives up when no check ever registers", () => {
    const box = sandbox({ config: { branches: { integration: "develop" } } });
    // The marker file cannot be created: every call answers "no checks reported".
    const never = path.join(box.dir, "no", "such", "dir", "first");
    expect(watch(["2"], { box, env: { GH_STUB_FIRST_EMPTY: never } })).toMatchObject({ status: 1, out: ["RED no check registered in time"] });
  });

  it("is RED, naming the failed and cancelled checks and no others", () => {
    const failed = JSON.stringify([
      { name: "lint", bucket: "fail", link: "http://x/1" },
      { name: "e2e", bucket: "cancel", link: "http://x/2" },
      { name: "build", bucket: "pass", link: "http://x/3" },
    ]);
    expect(watch(["2"], { env: { GH_STUB_CHECKS_STATUS: "1", GH_STUB_FAILED: failed } })).toMatchObject({
      status: 1,
      out: ["RED", "lint\tfail\thttp://x/1", "e2e\tcancel\thttp://x/2"],
    });
  });

  it("watches again when gh's watch ends on pending checks with none failed", () => {
    // Issue 56: a first job registering more checks mid-watch made gh exit 8, read as RED.
    const box = sandbox({ config: { branches: { integration: "develop" } } });
    const pending = path.join(box.dir, "pending");
    expect(watch(["2"], { box, env: { GH_STUB_WATCH_PENDING: pending, GH_STUB_FAILED: "[]" } })).toMatchObject({ status: 0, out: ["GREEN"] });
  });

  it("is UNSETTLED, not RED, when gh keeps failing with no check failed", () => {
    const env = { GH_STUB_CHECKS_STATUS: "1", GH_STUB_FAILED: "[]", GH_STUB_VIEW: view({}), GH_STUB_CHECKS_STDERR: "HTTP 502" };
    expect(watch(["2"], { env })).toMatchObject({ status: 1, out: ["UNSETTLED gh pr checks exited 1: HTTP 502"] });
  });

  it("ends on the pull request's state while no check has registered", () => {
    // GitHub runs no check on a conflicting pull request: the wait must not outlast it.
    const noChecks = (box) => ({ box, env: { GH_STUB_FIRST_EMPTY: path.join(box.dir, "no", "such", "dir", "first") } });
    const gone = (fields) => {
      const box = sandbox({ config: { branches: { integration: "develop" } } });
      const { env, ...rest } = noChecks(box);
      return watch(["2"], { ...rest, env: { ...env, GH_STUB_VIEW: view(fields) } });
    };
    expect(gone({ mergeable: "CONFLICTING" })).toMatchObject({ status: 1, out: ["CONFLICTING"] });
    expect(gone({ state: "MERGED", mergeCommit: { oid: "m3rge" } })).toMatchObject({ status: 0, out: ["MERGED m3rge"] });
    expect(gone({ state: "CLOSED" })).toMatchObject({ status: 1, out: ["CLOSED"] });
    // UNKNOWN and a merely conflicting pull request that is not OPEN count for nothing: it keeps waiting, to its limit.
    expect(gone({ mergeable: "UNKNOWN" })).toMatchObject({ status: 1, out: ["RED no check registered in time"] });
    // Four watchers in a row, the last polling stubbed gh to its limit: past the default 5 s on a loaded macOS runner.
  }, 20000);

  it("reports NO CI for a base outside pr.ciBases, and follows pr.ciBases when it names one", () => {
    expect(watch(["3"])).toMatchObject({ status: 0, out: ["NO CI on a pull request into batch/demo-walk"] });
    const config = { branches: { integration: "develop" }, pr: { ciBases: ["develop", "batch/*"] } };
    expect(watch(["3"], { config })).toMatchObject({ status: 0, out: ["GREEN"] });
  });

  it("refuses a missing or non-numeric pull request", () => {
    expect(watch([]).status).toBe(2);
    expect(watch(["x"]).status).toBe(2);
  });
});

describe("watch-pr.mjs merged", () => {
  it("is RED, naming the failed and cancelled checks, when one fails while it waits for the merge", () => {
    const failed = JSON.stringify([
      { name: "lint", bucket: "fail", link: "http://x/1" },
      { name: "e2e", bucket: "cancel", link: "http://x/2" },
      { name: "build", bucket: "pass", link: "http://x/3" },
    ]);
    expect(watch(["2", "merged"], { env: { GH_STUB_VIEW: view({}), GH_STUB_FAILED: failed } })).toMatchObject({
      status: 1,
      out: ["RED", "lint\tfail\thttp://x/1", "e2e\tcancel\thttp://x/2"],
    });
  });

  it("is MERGED with the merge commit, once the branch tip on the remote is the merged head", () => {
    const box = sandbox();
    const remote = path.join(box.dir, "origin.git");
    box.git(box.dir, "init", "-q", "--bare", remote);
    box.git(box.repo, "remote", "add", "origin", remote);
    box.git(box.repo, "push", "-q", "origin", "main:topic");
    const head = box.git(box.repo, "rev-parse", "HEAD");
    const merged = (oid) => view({ state: "MERGED", headRefOid: oid, mergeCommit: { oid: "m3rge" } });
    expect(watch(["2", "merged"], { box, env: { GH_STUB_VIEW: merged(head) } })).toMatchObject({ status: 0, out: ["MERGED m3rge"] });
    // A commit that reached the branch after the merge reaches nothing.
    expect(watch(["2", "merged"], { box, env: { GH_STUB_VIEW: merged("b".repeat(40)) } }).out[0]).toMatch(
      /^ORPHANED origin\/topic is at \w+, past the merged head b+$/,
    );
  });

  it("is CLOSED, or CONFLICTING when another merge left it so, and waits through UNKNOWN", () => {
    expect(watch(["2", "merged"], { env: { GH_STUB_VIEW: view({ state: "CLOSED" }) } })).toMatchObject({ status: 1, out: ["CLOSED"] });
    expect(watch(["2", "merged"], { env: { GH_STUB_VIEW: view({ mergeable: "CONFLICTING" }) } })).toMatchObject({ status: 1, out: ["CONFLICTING"] });
    const r = spawnSync(process.execPath, [SCRIPT, "2", "merged"], {
      cwd: sandbox().repo,
      encoding: "utf8",
      timeout: 300,
      env: { ...process.env, PATH: `${STUBS}:${process.env.PATH}`, STICKLER_POLL_MS: "20", GH_STUB_VIEW: view({ mergeable: "UNKNOWN" }) },
    });
    expect(r.stdout).toBe("");
    expect(r.error?.code).toBe("ETIMEDOUT");
  });

  // Issue 62: a cleanup removes the merged worktree before the next poll.
  describe("when a directory is removed while it waits", () => {
    /** Runs from `cwd` with a gh that removes `cwd` at the first `pr view`, and shows the merge from the second on. */
    const removing = (box, cwd) => {
      boxes.push(box);
      const bin = path.join(box.dir, "bin");
      mkdirSync(bin);
      const script = `#!/bin/sh
case "$1 $2" in
  "pr view")
    if [ -e "${bin}/seen" ]; then echo '${view({ state: "MERGED", mergeCommit: { oid: "m3rge" } })}'
    else touch "${bin}/seen"; rm -rf "${cwd}"; echo '${view({})}'; fi ;;
  *) echo "[]" ;;
esac
`;
      writeFileSync(path.join(bin, "gh"), script, { mode: 0o755 });
      const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, STICKLER_POLL_MS: "20" };
      return spawnSync(process.execPath, [SCRIPT, "2", "merged"], { cwd, encoding: "utf8", timeout: 20000, env });
    };

    it("is still MERGED when it was the worktree it was started in", () => {
      const box = sandbox({ config: {} });
      const r = removing(box, box.wt);
      expect(r.stderr).toBe("");
      expect(r).toMatchObject({ status: 0, stdout: "MERGED m3rge\n" });
    });

    it("says so when the whole repository is gone", () => {
      const box = sandbox({ config: {} });
      const r = removing(box, box.repo);
      expect(r.stderr).toBe("");
      expect(r).toMatchObject({ status: 1, stdout: `UNREAD could not run gh from ${box.commonDir}: it was removed, or gh is not installed\n` });
    });
  });
});

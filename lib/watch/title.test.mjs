import { appendFileSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { project } from "../testing.mjs";
import { TITLE_MAX, titlesOf } from "./title.mjs";

const line = (o) => `${JSON.stringify(o)}\n`;
const ai = (t) => line({ type: "ai-title", aiTitle: t, sessionId: "s1" });
const custom = (t) => line({ type: "custom-title", customTitle: t, sessionId: "s1" });
const noise = (n) => line({ type: "assistant", message: { content: [{ type: "text", text: "x".repeat(n) }] } });

/** A transcript and the state file beside where its log would be. */
function setup(text = "") {
  const dir = project({ "t.jsonl": text });
  return { transcript: path.join(dir, "t.jsonl"), state: path.join(dir, "s1.title.json") };
}

describe("titlesOf", () => {
  it("keeps the chosen title over a generated one written after it", () => {
    const t = setup(ai("First words") + custom("my-name") + noise(10) + ai("First words"));
    expect(titlesOf(t.transcript, t.state)).toMatchObject({ custom: "my-name", ai: "First words" });
  });

  it("reads only what was appended since, and leaves a line still being written", () => {
    const t = setup(ai("One") + noise(2_500_000));
    expect(titlesOf(t.transcript, t.state)).toMatchObject({ custom: null, ai: "One", offset: statSync(t.transcript).size });
    // A title written megabytes earlier stays known without reading them again.
    const half = '{"type":"custom-title","customTi';
    appendFileSync(t.transcript, half);
    const before = statSync(t.transcript).size - half.length;
    expect(titlesOf(t.transcript, t.state)).toMatchObject({ custom: null, ai: "One", offset: before });
    appendFileSync(t.transcript, 'tle":"renamed"}\n');
    expect(titlesOf(t.transcript, t.state)).toMatchObject({ custom: "renamed", ai: "One" });
    expect(JSON.parse(readFileSync(t.state, "utf8"))).toMatchObject({ path: t.transcript, offset: statSync(t.transcript).size, custom: "renamed" });
  });

  it("starts over on a transcript that shrank or another path", () => {
    const t = setup(custom("old-name") + noise(100));
    titlesOf(t.transcript, t.state);
    writeFileSync(t.transcript, ai("New"));
    expect(titlesOf(t.transcript, t.state)).toMatchObject({ custom: null, ai: "New" });
    const other = setup(ai("Other"));
    expect(titlesOf(other.transcript, t.state)).toMatchObject({ custom: null, ai: "Other" });
  });

  it("stores the titles redacted and cut, and an empty rename clears the chosen one", () => {
    const t = setup(custom("deploy TOKEN=abc123") + ai("y".repeat(300)));
    const got = titlesOf(t.transcript, t.state);
    expect(got.custom).toBe("deploy TOKEN=[redacted]");
    expect(got.ai).toHaveLength(TITLE_MAX);
    expect(readFileSync(t.state, "utf8")).not.toContain("abc123");
    appendFileSync(t.transcript, custom(""));
    expect(titlesOf(t.transcript, t.state).custom).toBeNull();
  });

  it("ignores a quoted title line inside other text, and a missing transcript", () => {
    const t = setup(line({ type: "user", message: { content: ai("Quoted") } }) + "{broken\n");
    expect(titlesOf(t.transcript, t.state)).toMatchObject({ custom: null, ai: null });
    expect(titlesOf(path.join(path.dirname(t.transcript), "missing.jsonl"), t.state)).toMatchObject({ custom: null, ai: null, offset: 0 });
  });
});

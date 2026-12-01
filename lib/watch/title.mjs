/**
 * The title Claude Code shows for a session, read from its transcript for the
 * watch log (harness fact 30). The transcript's line shape is not documented:
 * a `custom-title` line (`customTitle`, from `/rename`) and an `ai-title` line
 * (`aiTitle`, the generated title) are observed, each re-appended now and
 * then, the generated one also after a rename. So the title is the last
 * `customTitle` of the whole file, else its last `aiTitle`; the last title
 * line alone would show the generated title over the chosen one.
 *
 * A transcript runs to tens of megabytes, with megabytes between two title
 * lines, so neither its tail nor a full read per turn will do. What was read
 * is kept beside the session's watch log, in `<session>.title.json`: the
 * offset after the last complete line and both titles, already redacted and
 * cut. Each call reads only what was appended since.
 */
import { closeSync, openSync, readFileSync, readSync, renameSync, statSync, writeFileSync } from "node:fs";
import { clip } from "./redact.mjs";

export const TITLE_MAX = 120;
const CHUNK = 1 << 20;
const NEEDLE = /"type":"(?:custom|ai)-title"/u;

const fresh = (transcript) => ({ path: transcript, offset: 0, custom: null, ai: null });

function load(transcript, stateFile) {
  try {
    const s = JSON.parse(readFileSync(stateFile, "utf8"));
    if (s?.path === transcript && Number.isSafeInteger(s.offset) && s.offset >= 0) {
      return { path: transcript, offset: s.offset, custom: typeof s.custom === "string" ? s.custom : null, ai: typeof s.ai === "string" ? s.ai : null };
    }
  } catch {}
  return fresh(transcript);
}

/** The titles named by complete transcript lines, into `state`. An empty `customTitle` clears the chosen title. */
function scan(text, state) {
  for (const line of text.split("\n")) {
    if (!NEEDLE.test(line)) continue;
    let o;
    try {
      o = JSON.parse(line);
    } catch {
      continue;
    }
    if (o?.type === "custom-title" && typeof o.customTitle === "string") state.custom = clip(o.customTitle.trim(), TITLE_MAX) || null;
    if (o?.type === "ai-title" && typeof o.aiTitle === "string") state.ai = clip(o.aiTitle.trim(), TITLE_MAX) || state.ai;
  }
}

/**
 * `{ custom, ai }` of the transcript at `transcript`, read on from what
 * `stateFile` records, which is then brought up to date. A transcript that
 * shrank, or another path, is read from the start. A line still being
 * written is left for the next call.
 */
export function titlesOf(transcript, stateFile) {
  let state = load(transcript, stateFile);
  let size;
  try {
    size = statSync(transcript).size;
  } catch {
    return state;
  }
  if (size < state.offset) state = fresh(transcript);
  if (size === state.offset) return state;
  const fd = openSync(transcript, "r");
  try {
    const buf = Buffer.alloc(CHUNK);
    let start = state.offset; // file offset of `rest[0]`
    let pos = state.offset;
    let rest = Buffer.alloc(0);
    while (pos < size) {
      const n = readSync(fd, buf, 0, Math.min(CHUNK, size - pos), pos);
      if (n <= 0) break;
      pos += n;
      const data = rest.length ? Buffer.concat([rest, buf.subarray(0, n)]) : buf.subarray(0, n);
      const end = data.lastIndexOf(10);
      if (end < 0) {
        rest = Buffer.from(data);
        continue;
      }
      scan(data.toString("utf8", 0, end), state);
      start += end + 1;
      state.offset = start;
      rest = Buffer.from(data.subarray(end + 1));
    }
  } finally {
    closeSync(fd);
  }
  // Written whole, then moved: two hooks at once each leave a complete file.
  const tmp = `${stateFile}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(state), { mode: 0o600 });
  renameSync(tmp, stateFile);
  return state;
}

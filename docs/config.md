# Configuration

One file per repository, `.claude/stickler.json`, read through `lib/config.mjs`.
This page is the only place a key is documented; the loader is the only place
its shape is defined. The file may be absent: every key then has its default.

A key with no default (`null` below, or an empty list) is optional, and the
feature that reads it stays off until it is set. An unknown key, a value of the
wrong type or a regular expression that does not compile refuses the whole file,
with one message per problem naming the key path and what was expected.

Types: a *path prefix* is matched against repository-relative paths with
`startsWith`; a *glob* is a `*`/`**` pattern; a *regex* is a JavaScript regular
expression source, compiled with the `u` flag. Every string is non-empty.

The Bash guard reads the file of the repository a command targets: after a `cd`
or `git -C` into another repository (a worktree of the session's own is the same
repository) every `branches.*`, `gates.*`, `guard.*` and `merge.*` rule of that
command is that repository's, and a file there that does not load refuses it. A
target in no repository keeps the session's file.

Defaults that depend on `branches.integration` are written `<integration>`.

## `requires`

| Key | Type | Default | Read by |
|---|---|---|---|
| `requires` | version (`major.minor.patch`) | `null` | every hook and the CLI, through the loader: the oldest stickler this repository accepts. An older plugin refuses the whole file, so every guard refuses and the CLI exits 1, naming both versions and `claude plugin update stickler@stickler`. A plugin that predates the key refuses it as unknown, so the floor holds from the release that introduced it. Null means no floor |

## `branches`

| Key | Type | Default | Read by |
|---|---|---|---|
| `branches.protected` | string[] | `["main", "master"]` | Bash guard: refuses a push naming one, a bare push or a `git merge` while on one, any `gh pr merge` or `gh api` merge into one, whatever `allowedPrBases` says, and is a base `gh pr create` may name. Exact names, no globs |
| `branches.integration` | string | `"main"` | Bash guard (the main checkout stays on it and takes no commit, merge, cherry-pick or revert on it but a `--ff-only` merge; a push of a commit `origin/<integration>` holds needs no gates record), worktrees (cut from the fetched `origin/<integration>`), `stickler judges` (the fork point), the PR handover guard, doc drift and `pr` defaults |
| `branches.baseFreshHours` | number > 0 | `null` (off) | PR base guard: a `gh pr create` whose `--base` is one of `allowedPrBases` other than the integration branch is refused when the oldest first-parent commit of `origin/<integration>` that `origin/<base>` lacks was committed longer ago than this many hours: the base is to take the integration branch by a merge first. Both branches are fetched first (ten seconds at most); a git failure lets it through |
| `branches.allowedPrBases` | glob[] | `[<integration>]` | Bash guard: `gh pr merge` is allowed only for a pull request whose base matches and is not protected (GitHub is asked; `--admin` never), and `gh pr create` or `edit` may name a protected branch or one of these as base. `[]` leaves every merge to the user |

## `guard`

| Key | Type | Default | Read by |
|---|---|---|---|
| `guard.blockedTagPatterns` | regex[] | `[]` | Bash guard: a push of a tag whose name matches one is refused (`refs/tags/<name>`, or a name that is a local tag), and so are `--tags` and `--follow-tags`, which carry tags unnamed. Empty means tags are not checked |
| `guard.publishBan` | boolean | `true` | Bash guard: refuses `npm publish` and `pnpm publish` |
| `guard.extraDeny` | `{pattern: regex, flags: string = "", reason: string}[]` | `[]` | Bash guard: a command matching `pattern` is refused with `reason`. The pattern is tried against the whole command string, so anchor it to a command position if prose that merely quotes the command must pass. `flags` adds some of `i` (ignore case), `m` (`^` and `$` at each line) and `s` (`.` crosses a line break), each once, to the `u` every pattern has; a database statement is refused whatever its case with `"i"` |

## `gates`

| Key | Type | Default | Read by |
|---|---|---|---|
| `gates.run` | `{name: string, command: string}[]` | `[]` | gates skill and runner: run in order, stop at the first failure; names are unique. Empty means no gates |
| `gates.jobs` | map of name to command | `{}` | gates runner: run only when named, after the gates; named alone they run without them |
| `gates.groups` | map of name to job names | `{}` | gates runner: a name for several jobs, such as `e2e` for every browser suite; naming it runs those jobs, in `gates.jobs` order, as if each were named. Each member is a key of `gates.jobs`, and a group is named like no gate or job |
| `gates.prelude` | string | `""` | gates runner: shell text run before every gate, job and the preflight, in the same shell as the command, so what it exports or sources (a version manager's `use`, an environment variable) reaches it; one that fails fails the command |
| `gates.preflight` | string | `""` | gates runner: a command run once, after the prelude and before the first gate or job; when it fails the run ends there with `FAIL preflight` and the tail of its output, so a missing toolchain is said once and not by every gate |
| `gates.requireBeforePush` | boolean | `true` | Bash guard: a push is refused unless the tip of each ref it pushes is listed in the record or is an ancestor of `origin/<integration>`; tags, deletions and dry runs are not checked; moot while `gates.run` is empty |
| `gates.record` | string | `"stickler-gates-passed"` | gates runner, Bash guard and the optional `templates/pre-push`: file name, in the git common directory, holding one commit sha per line, each a HEAD that passed; the runner writes it only when every gate passed on a clean tree whose HEAD did not move |

## `dispatch`

| Key | Type | Default | Read by |
|---|---|---|---|
| `dispatch.defaultModel` | string | `"sonnet"` | dispatch guard: model of a `general-purpose` or `Explore` dispatch that names none |
| `dispatch.defaultEffort` | `low`, `medium`, `high`, `xhigh`, `max` | `"medium"` | dispatch guard: effort set with the default model, unless the dispatch names one |
| `dispatch.heavyMarker` | boolean | `true` | dispatch guard: a `general-purpose` dispatch on Opus goes ahead only with a line `Heavy: <path> <slice>` whose file holds a line for that slice that says "heavy" (a table row whose first cell starts with the slice id, or a checklist item `- [ ] **<slice> ·`); a second Opus dispatch for the same slice in the session needs that line to say "heavy fixes" |
| `dispatch.forkBan` | boolean | `true` | dispatch guard: refuses a fork dispatch |
| `dispatch.guardrailsFile` | path | `null` | dispatch guard and `dispatch-guardrails`: a repository file whose text the guard appends after the plugin's default block, to every dispatch of an agent that can edit; a file that cannot be read refuses the dispatch |

## `judges`

| Key | Type | Default | Read by |
|---|---|---|---|
| `judges.skill` | string | `"judge-protocol"` | read-only enforcement: the skill whose agents are judges |
| `judges.maxRechecks` | integer >= 1 | `3` | re-check guard and the judge protocol: the one value both read |
| `judges.routes` | `{agent: string, ground: glob[]}[]` | `[]` | `stickler judges [<range>]` and the ship skill: a judge is launched when a changed path matches one of its `ground` globs, `["**"]` being every change. Empty means no judge is named |

## `paths`

| Key | Type | Default | Read by |
|---|---|---|---|
| `paths.builtIns` | boolean | `true` | path guard: the built-in rules, `.env*` but `.env.example`, and lockfiles |
| `paths.rules` | `{pattern: regex, onlyIfTracked: boolean = false, reason: string}[]` | `[]` | path guard: an edit to a matching path is refused with `reason`; `onlyIfTracked` limits it to files git already tracks |
| `paths.askBuiltIns` | boolean | `true` | path guard: an Edit or Write that modifies an existing file holding the work to its checks asks the user (`permissionDecision: "ask"`, [harness fact 29](harness-facts.md)), with a reason naming its kind: a lint configuration (eslint, oxlint, `.eslintignore`), a lint and formatter configuration (biome), a formatter configuration (prettier, `.prettierignore`), a type-check configuration (`tsconfig*.json`), a commit-lint configuration, a git hook (`.githooks/`, `.husky/`), a Claude Code hook (`.claude/hooks/`, a plugin's `hooks/hooks.json`) and Claude Code settings (`.claude/settings.json`, `.claude/settings.local.json`), at any depth. Creating such a file passes. A refusal of `paths.builtIns` or `paths.rules` comes first |
| `paths.ask` | `{pattern: regex, reason: string}[]` | `[]` | path guard: an Edit or Write that modifies an existing file at a matching path asks the user, with `reason`; creating one passes |

## `plan`

| Key | Type | Default | Read by |
|---|---|---|---|
| `plan.requiredHeadings` | string[] | `[]` | plan guard: a plan reaches the user only with a section whose heading (any level, case-insensitive) is one of these; empty means off. Several entries are alternatives, such as a second language |

## `format`

| Key | Type | Default | Read by |
|---|---|---|---|
| `format.command` | string | `null` | format on edit: run on each edited file of the repository, the path appended |
| `format.lintCommand` | string | `null` | format on edit: run after it on files with a `lintExtensions` extension; its output is reported, never fixed |
| `format.lintExtensions` | string[] | `[]` | format on edit: extensions (`".ts"`) that get `lintCommand`; empty means none |

## `docDrift`

| Key | Type | Default | Read by |
|---|---|---|---|
| `docDrift.baseRef` | string | `origin/<integration>` | doc drift on stop: the work is compared against its merge-base with this ref |
| `docDrift.entries` | `{code: path prefix[], docs: path prefix[]}[]` | `[]` | doc drift on stop: code a document states, and the documents; empty means off. Drift-pairs check: each path must exist |
| `docDrift.unpaired` | map of path prefix to reason | `{}` | drift-pairs check: code under `docs.unitRoots` that states nothing a document owns, with why; a prefix that excuses no unpaired unit is refused |

## `worktree`

| Key | Type | Default | Read by |
|---|---|---|---|
| `worktree.copy` | string[] | `[".env", ".mcp.json"]` | worktree creation: paths relative to the main checkout, copied into the new worktree when present. A plugin's `WorktreeCreate` hook replaces Claude Code's default, so `.worktreeinclude` is not read |
| `worktree.install` | string | `null` | worktree creation: shell command run in the new worktree, its output sent to stderr; a failure fails the creation and removes the worktree and the branch it made, since a nested worktree without its own install resolves bare imports from the main checkout's. null means none |
| `worktree.prune` | boolean | `false` | session start: removes a worktree and its local branch only when it is on a branch (not detached, not the main checkout, not the session's own), GitHub lists a merged pull request from the branch among the last 200 (one `gh` call, ten seconds at most) with the worktree's tip as its merged head, and `git status` shows nothing, untracked files included. A tip merely on `origin/<integration>` is not enough, and no idle-time heuristic stands in for the merge: a live session's unedited worktree is told from a dead one's only by a merged head. Ignored files are not listed by `git status`, so removal deletes them with the worktree (dependencies, build output). Without `gh`, offline or past the timeout, nothing goes. Anything else is the repository's own to remove |

A worktree is made at `<main>/.claude/worktrees/<slug>`, Claude Code's own location, which its `EnterWorktree` re-enters without an approval prompt; `<slug>` is the branch name without its first segment, `/` turned into `-`. When no ignore covers `.claude/worktrees/`, creation adds it to the repository's `info/exclude`. A worktree is cut from `origin/<integration>` unless it is given a base. Slices
that build on a shared branch pass it: `stickler worktree <branch> <base>` fetches
`origin/<base>` (and fails if it cannot) and cuts from it, and the `WorktreeCreate`
input may carry a `base`, a ref that is cut from as it stands with nothing
fetched. A branch that already exists is checked out as it is.

## `pr`

| Key | Type | Default | Read by |
|---|---|---|---|
| `pr.productPaths` | path prefix[] | `[]` | PR handover guard: a `gh pr create` into `branches.integration` whose diff against `origin/<integration>` touches one is refused with `checklist`, the first of a branch in a session only, unless `requiredLines` decides it (a diff touching these paths that owes no entry of `requiredLines`, every entry having `paths` and none touched, gets the once-per-branch refusal too). Empty here and in `surface.paths` means off |
| `pr.requiredLines` | (regex \| `{pattern: regex, paths: path prefix[]}`)[] | `[]` | PR handover guard: what passes it is evidence. Each entry is a regular expression, or an object with a `pattern` of that kind and the `paths` it is owed for: a bare entry is owed by every diff the guard reads, one with `paths` only when the diff touches one of them (and such a diff is read even when it touches neither `pr.productPaths` nor `surface.paths`). The pattern is tried with the flags `i`, `m` and `u` (Unicode, case-insensitive) against each line of the pull request body, which the guard reads from the command: `--body`/`-b`, or the file `--body-file`/`-F` names, resolved against the directory the command runs in. A body with a line for every entry owed passes at the first attempt; one that lacks an entry owed is refused every time, naming the missing entries beside `checklist`. `--fill`, no body flag, `-` (stdin) and a file that cannot be read count as no body. Empty, or no entry owed by a diff that touches `pr.productPaths` or `surface.paths`, means the once-per-branch refusal |
| `pr.checklist` | string | a generic handover line | PR handover guard: the text of that refusal. The default ends by telling the session to run the command again; a replacement should too |
| `pr.baseDraft.paths` | glob[] | `null` (off) | PR base guard: a `gh pr create` into a shared base (see `branches.baseFreshHours`) whose diff against `origin/<integration>` touches one of these globs, with no open pull request (draft or ready) from the base into the integration branch, gets a notice and never a refusal: a base that changes those paths opens its pull request into the integration branch as a draft before its last slice, so CI reads it early. Without an answer from `gh`, no notice |
| `pr.ciBases` | glob[] | `[<integration>]` | `scripts/watch-pr.mjs`: bases whose pull requests run CI; the watcher of any other reports `NO CI` and exits 0 |

## `merge`

| Key | Type | Default | Read by |
|---|---|---|---|
| `merge.method` | `"merge"` \| `"squash"` \| `"rebase"` | `null` (off) | Bash guard: a pull request merge command without the flag of this method (`--merge`/`-m`, `--squash`/`-s`, `--rebase`/`-r`) is refused. With `"merge"`: a squash or a rebase writes a commit on GitHub that no local commit-msg hook reads |

## `docs`

| Key | Type | Default | Read by |
|---|---|---|---|
| `docs.precedence` | (path prefix \| path prefix[])[] | `[]` | spec arbiter: the ladder of governing documents, highest rank first, one rank per entry; an array is several prefixes of one rank, as `["docs/definition.md", ["docs/spec/", "docs/app/"], "DESIGN.md"]`. Documents of one rank that disagree are a doc defect the user settles. Empty, the arbiter has no ladder and says so instead of judging |
| `docs.invariants` | path | `null` | spec arbiter: the document holding the invariants that span documents |
| `docs.registry` | path | `null` | spec arbiter: the registry of facts a document repeats and code enumerates |
| `docs.scanRoots` | path[] | `[]` | sections check: files and directories whose section references (a document's name, then `§` and a heading) must each name a heading of that document; `"."` is the whole tree; empty means off |
| `docs.historyRoots` | path[] | `[]` | sections check: dated documents, neither scanned nor held as a target, so a reference to one, or to a name one holds, passes |
| `docs.unitRoots` | path[] | `[]` | drift-pairs check: directories (a `*` segment is every directory there, as `packages/*/src`) whose each child directory and source file, tests and dotfiles aside, needs a `docDrift.entries` pair or a `docDrift.unpaired` reason; empty means off |
| `docs.groups` | `{name: string, paths: path prefix[]}[]` | `[]` | `doc-lint` skill: the groups of documents read together, one reader each; empty, the skill has nothing to read and says so |

## `surface`

| Key | Type | Default | Read by |
|---|---|---|---|
| `surface.paths` | path prefix[] | `[]` | surface reviewer and PR handover: code that draws a screen; a diff touching one gets the same refusal as `pr.productPaths`, with `surface.criterion` named first; empty means off |
| `surface.widths` | integer >= 1 [] | `[320, 375, 1280, 1440]` | surface reviewer: viewport widths each page is measured at, in px |
| `surface.locales` | string[] | `[]` | surface reviewer: locales each page is read in; empty, the one the page serves |
| `surface.criterion` | string | `null` | surface reviewer and PR handover: the delivery criterion every screen is judged against, a failure a `surface defect`; null, the reviewer judges without one and says so |

## `ship`

| Key | Type | Default | Read by |
|---|---|---|---|
| `ship.plansDir` | path | `"docs/plans"` | ship skill: where the plan of the work is written; plans at session start (`plans.atStart`): where the plans are listed from |
| `ship.pathJobs` | `{paths: path prefix[], jobs: string[]}[]` | `[]` | ship skill: jobs to run, through the gates skill, for a diff touching one of the entry's paths; each job is a key of `gates.jobs` (the loader refuses any other) |

## `principles`

| Key | Type | Default | Read by |
|---|---|---|---|
| `principles.enabled` | boolean | `true` | session start: injects the working principles |
| `principles.reportLanguage` | string | `"English"` | session start and ship skill: language of hand-over messages and reports |
| `principles.closingLine` | string | `null` | session start: the label of the line that ends every hand-over message; null means no such line |

## `handoff`

| Key | Type | Default | Read by |
|---|---|---|---|
| `handoff.enabled` | boolean | `true` | context hand-off |
| `handoff.tokenThreshold` | integer >= 1 | `250000` | context hand-off: context size, in tokens, past which it asks for the hand-off once |
| `handoff.location` | string | `"plan"` | context hand-off: `"plan"` is the hand-off section of the plan the work follows; any other value is a path. Each hand-off replaces the one the location holds: current state, not a log |

## `memory`

| Key | Type | Default | Read by |
|---|---|---|---|
| `memory.link` | boolean | `false` | memory link (experimental): links the Claude projects directory holding the session's transcript (`transcript_path`; the directory's naming is not documented, so it is not computed) to the repository's tracked `.claude/memory`, and refuses a transcript outside `<...>/.claude/projects/`; set it only when the repository tracks that directory |

## `watch`

| Key | Type | Default | Read by |
|---|---|---|---|
| `watch.enabled` | boolean | `false` | watch hook: records the session's events for the live view, and its `SessionStart` starts the server and opens the tab. Off, the hook exits at once |
| `watch.port` | integer from 1025 to 65535 | `47173` | watch server and `stickler watch`: the port on `127.0.0.1` that one server, shared by every session of the machine, listens on |
| `watch.language` | `en`, `es` | `"en"` | watch view: the language of its sentences and labels |
| `watch.retentionDays` | integer >= 1 | `30` | watch server: days a recorded session is kept after its last line; the server deletes older ones when it starts and once a day. One server serves every repository, so the value of the session that started it applies to all |

## `messages`

| Key | Type | Default | Read by |
|---|---|---|---|
| `messages.tools` | regex[] | `[]` | external-message guard: tool names whose call is refused with `checklist` (with `evidenceHeader` and a transcript it can read, every call until a table is found and none after; otherwise the first with a given input only), each tested unanchored against the name; only MCP tools (`mcp__*`) reach the hook, because a plugin's hook matcher is static; empty means off |
| `messages.evidenceHeader` | regex | `""` | external-message guard: what passes it is evidence. A regular expression, tried with the flags `i` and `u`, both it and the text in Unicode NFC, against the header row of a Markdown table (a line starting `\|` with its `---` row under it). When, since the last user prompt of the session's transcript (`transcript_path`), an assistant text or the input of an earlier tool call that ran (its result is no error: a Write of a file, say) holds one, the call passes at the first attempt. When the transcript was read and holds none, every call is refused with `checklist` and what is missing, which asks for the table through a tool, since reply text written before a call may not reach the transcript (harness fact 24). A transcript that is absent, unreadable or not in that fact's shape proves nothing: the refusal is then once per input, the first call with a given input refused with `checklist`, the identical resend passing, a changed input refused again. Empty means that refusal once per input alone |
| `messages.checklist` | string | a generic claims check | external-message guard: the text of that refusal |

## `prompts`

| Key | Type | Default | Read by |
|---|---|---|---|
| `prompts.context` | `{match: regex, file: path}[]` | `[]` | prompt context: when a submitted prompt matches `match`, tried with the flags `i` and `u` against the whole prompt, the text of `file` is added as context beside it. `file` is relative to the repository root and stays inside it: the loader refuses an absolute path or one above the root, and a file that resolves outside it through a link is skipped; several matches add each file once, in order. A file that cannot be read adds nothing, and an invalid config, nothing at all: it never blocks a prompt. The hook also fires for a background agent reporting back, so anchor `match` at the start of the prompt (`^`) to answer only what a person opens with. Empty means off |

## `reap`

| Key | Type | Default | Read by |
|---|---|---|---|
| `reap.enabled` | boolean | `false` | reaper, at session start and end: stops the process groups sessions left running in the repository. At start, a group goes only when a member's working directory is in one of the repository's checkouts or in a removed one inside the main checkout (`.claude/worktrees/<name>`) or, for those made before that location, beside it (`<main>-<name>`), every such member carries a `CLAUDE_PID` naming a session no longer alive, and its leader is gone or adopted by PID 1. At end (unless the reason is `clear` or `resume`), every group a member of which carries the ending session's `CLAUDE_PID` goes, held or not. A process with no `CLAUDE_PID`, or whose environment cannot be read, is never stopped; neither is stickler's watch server, nor a group holding the hook, the ending session's own process or an ancestor of either. `CLAUDE_PID` is inherited: anything launched from a session's shell carries it, a tmux server, a build daemon or an editor started there included, and is stopped like a server once its session is gone; `reap.keep` is what protects it. SIGTERM, then SIGKILL after five seconds to a group still there. Reads `ps`, and on macOS `lsof` and `python3` (not run when `xcode-select -p` fails, where `python3` is only the installer's stub), each given five seconds: a read missing or out of time stops nothing |
| `reap.keep` | regex[] | `[]` | reaper: a group with a member whose command line matches one, tried with the flag `u`, is never stopped, at start or at end. The protection for what a session launched on purpose to outlive it: a development server kept across sessions, an environment held for a reviewer, a tmux server, a build daemon, an editor |

## `plans`

| Key | Type | Default | Read by |
|---|---|---|---|
| `plans.atStart` | boolean | `false` | plans at session start, on every source, `compact` included: each `*.md` of the checkout's `ship.plansDir` but its `README.md`, by name, with its checked items over all of them (`- [x]` over `- [ ]` and `- [x]`; "no checklist" when it has none) and `§ Handoff` when it has a heading named Handoff; a box or a heading inside a fenced code block is not counted. Nothing when the directory holds no plan |

## Example: guarding a local database

`guard.extraDeny` is where a repository states what is irreversible for it. This
one keeps a session from removing the volume of the shared development
database:

```json
{
  "guard": {
    "extraDeny": [
      {
        "pattern": "docker[ \\t]+volume[ \\t]+rm\\b[^|&;]*\\bapp_pgdata\\b",
        "reason": "that volume holds the development database every session shares. Ask the user to remove it."
      }
    ]
  }
}
```

## Example: refusing a statement whatever its case

A SQL statement reaches the database through a client, and its keywords may be
written in any case. `flags` makes the entry case-insensitive; the lookahead asks
for the statement anywhere in the command, and the client must stand at a
command position, so a search for the words in a file passes:

```json
{
  "guard": {
    "extraDeny": [
      {
        "pattern": "(?=[\\s\\S]*\\b(?:drop[ \\t]+(?:database|table|schema)|truncate[ \\t]+(?:table[ \\t]+)?[a-z_\"]))(?:^|[;&|(])[ \\t]*(?:psql|pgcli)\\b",
        "flags": "im",
        "reason": "a DROP or a TRUNCATE through a SQL client erases data. Ask the user to run it."
      }
    ]
  }
}
```

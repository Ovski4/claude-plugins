# pr-tree — plan a story as a tree of small PRs, then follow the agents that write them

A story is cut into **leaves**: one clear purpose, one agent, one worktree, one branch, one
draft PR each. `pr-tree` keeps, for each leaf, the checklist of what its agent did, with
the proof of each step, so that the developer and the session that orchestrates the agents
know what happened without rebuilding it by hand.

The full design is in [SPEC.md](SPEC.md). **Only its first step is built: the core**
(SPEC § 18, M1). An agent can record its steps from its worktree, a gate refuses the PR
while a step is missing, and `status` prints each leaf's checklist. Planning a story,
reading GitHub, the local page and the orchestrator's loop are not built yet; the last
section lists what that means in practice.

Two rules run through everything:

- **A step is done when a script has seen its proof**, never because an agent said so.
- **Two levels of proof are never shown alike.** _Observed_: a script saw it in Git, or
  ran the command itself. _Attested_: a model wrote a file whose form a script checked,
  and whose fields are cross-checked wherever a script can compute them.

## What it needs

| Needed                          | Why                                                             |
| ------------------------------- | --------------------------------------------------------------- |
| Node 20 or later                | To run the command. It uses Node's standard library only.       |
| Git                             | Every state of a leaf's code is read from its branch.           |
| `.pr-tree/settings.json`        | The repo's packages and their setup and check commands.         |
| `.pr-tree/local/` in .gitignore | The plans and the proofs live there, in the main checkout only. |

The command is `bin/pr-tree.mjs`. It runs from anywhere inside the clone or one of its
worktrees, and always reads and writes the plans in the **main checkout**.

## Try it

```
plugins/pr-tree/tests/demo/core-demo.sh
```

builds a throwaway repo in a temporary folder and plays an agent's whole journey in it,
printing each command and its answer: the gate that lists the missing steps, the setup,
the captures, the checks refused on an uncommitted edit, the findings, the gate that
refuses stale checks then opens, a report refused for a wrong size, and the checklist.

## Commands

Exit codes: `0` done; `1` unexpected error; `2` not usable or not allowed now; `3` a file
breaks a rule; `4` a setup or check command of the settings failed. Codes 2 and 3 list
every reason.

| Command                              | Run by | Does                                                                                                                                              |
| ------------------------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings check`                     | anyone | lists every problem of the settings and of the developer's preferences                                                                            |
| `run <setup\|checks\|smoke>`         | agent  | runs the commands the settings give for the leaf's package, or the smoke command the plan gives for the leaf, and records the run with its commit |
| `capture before <folder or image>…`  | agent  | copies the "before" captures of a `ui` leaf; refused once the leaf changed a file                                                                 |
| `lines [--moved <n>]`                | agent  | prints the leaf's size against the plan's target and limit; `--moved` declares the lines the agent only moved, which are taken off the size       |
| `step <id> start`                    | agent  | marks the start of a step whose proof is a file, so that it shows as running                                                                      |
| `findings <simplify\|review> <file>` | agent  | checks a findings file and keeps it as the step's proof                                                                                           |
| `gate`                               | agent  | exits with 0 only when every step before the PR is done for the current commit                                                                    |
| `report <file>`                      | agent  | checks the final report against the diff and the findings, and keeps it                                                                           |
| `status <story> [--json]`            | anyone | prints each leaf with its checklist; `--json` prints the computed state                                                                           |

Agent commands take no story and no leaf: both come from the current branch, looked up in
the launch register of each plan. A branch no launch recorded is refused.

## Settings

`.pr-tree/settings.json`, versioned. `{}` is valid; a leaf needs its package declared.
The fields and their defaults are the `Settings` type of `scripts/lib/settings.mjs`, and
`pr-tree settings check` lists what is wrong. What the core uses:

```json
{
  "lineCap": {
    "target": 300,
    "limit": 400,
    "excluded": ["**/*.css", "pnpm-lock.yaml"]
  },
  "packages": {
    "frontend": {
      "path": "services/frontend",
      "setup": [
        "pnpm install",
        "cp {mainCheckout}/services/frontend/next-env.d.ts services/frontend/"
      ],
      "checks": [
        "pnpm --filter frontend exec vitest run {testFiles}",
        "pnpm exec oxlint {files}"
      ]
    }
  },
  "agentSlots": { "ports": { "storybook": 6008 } },
  "steps": { "captures-pr": { "enabled": false } }
}
```

- **Commands run from the worktree's root**, in order, and stop at the first failure.
- **Placeholders**, each quoted for the shell: `{mainCheckout}`; `{package}` (the
  package's name); `{files}` (the files the leaf changed that still exist); `{testFiles}`
  (the test files it changed, and those named after a file it changed and sitting beside
  it: `day.test.tsx`, `day.spec.ts`); `{slot}`; `{port.<name>}` (the port of the settings
  plus the agent's slot). A command with a placeholder that resolves to nothing is
  recorded as skipped, not as passed.
- **`lineCap.excluded`** globs match a whole path from the repo's root: `**/` is any
  number of folders, `**` any depth, `*` anything but a slash.
- **`steps.<id>`**: `enabled: false` removes a step from every checklist (not `code`,
  `pr`, `developer-review`, `merged`); `label` renames it.
- **The settings are read in the main checkout**, never in the worktree: an agent that
  edits its own copy does not change the commands that prove its work.

The developer's preferences (line target, line limit, agents per wave, tool, language,
the size under which a review is called quick, the size under which a leaf is left to
the orchestrator) come from `.pr-tree/local/preferences.json`, then
`~/.config/pr-tree/preferences.json`, then the settings, then the defaults. They only
seed new plans.

## Files

Under `.pr-tree/local/plans/<story>/` of the main checkout:

| File                                 | Written by                        | Content                                                           |
| ------------------------------------ | --------------------------------- | ----------------------------------------------------------------- |
| `plan.json`                          | by hand for now                   | the plan (type `Plan` of `scripts/lib/plan.mjs`)                  |
| `launches.jsonl`                     | by hand for now                   | one line per launch (type `Launch` of `scripts/lib/launches.mjs`) |
| `leaves/<leaf>/runs.jsonl`           | `run`, `step`                     | one line per command run or start marker                          |
| `leaves/<leaf>/captures/before/`     | `capture before`                  | the images, and `captures.json` with their hash and commit        |
| `leaves/<leaf>/findings-<step>.json` | `findings`, from the agent's file | the accepted findings (type `FindingsFile`)                       |
| `leaves/<leaf>/report.json`          | `report`, from the agent's file   | the accepted report (type `Report`)                               |
| `leaves/<leaf>/moved-lines.json`     | `lines --moved`                   | the lines the agent declared as only moved (attested)             |

A launch line carries `base`, the ref the leaf's branch was created from: the leaf's diff
and its size are measured from the merge base of the branch and that ref.

## The steps

| #   | Id                   | Proof             | When it is done                                                                                                                            |
| --- | -------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | `setup`              | command, observed | every command of the last run ended with 0, skipped ones aside                                                                             |
| 2   | `captures-before`    | file, observed    | `ui` leaves: at least one capture registered                                                                                               |
| 3   | `code`               | git, observed     | a commit, a size not over the limit, and checks run on one of the leaf's commits; failed over the limit                                    |
| 4   | `checks`             | command, observed | the last run passed **on the branch's last commit**; a later commit makes it wait again, and so does a run whose every command was skipped |
| 5   | `smoke`              | command, observed | leaves whose plan gives a smoke command (`smokeRun`): its last run passed on the branch's last commit                                      |
| 6–7 | `simplify`, `review` | file, attested    | a findings file is accepted; fails if a kept finding's commit leaves the branch                                                            |
| 10  | `report`             | file, attested    | a report is accepted                                                                                                                       |

Steps 8, 9 and 11 to 14 (PR, captures in the PR, CI, orchestrator's check, the developer's
review, merge) are in the checklist and wait: they are read from GitHub, which is not
built.

The gate waits for steps 1 to 7. It also refuses the commits no review saw (those that
came after the last reviewed commit and are no kept finding's commit) and a tracked file
left with an uncommitted edit; once open, it names the files Git does not track, which
the PR will not hold.

What `findings` checks: the reviewed diff starts at the leaf's merge base and ends on one
of its commits (a review run from the main checkout sees nothing of the leaf); each kept
finding has its own commit on the branch, that the other findings step did not keep,
looked up by its hash, then by its subject,
which survives a branch brought up to date; a skipped finding has a reason. What `report`
checks: its size equals the computed one, and its moved lines are those declared with
`lines --moved`; its files are those of the diff; every existing
file changed outside what the plan gives the leaf is in `sharedFilesTouched`; its
findings counts equal the accepted files'.

## Code

```
bin/pr-tree.mjs           the command
scripts/
  cli.mjs                 finds the command asked, turns how it stops into an exit code
  commands/               one file per command: reads, calls lib, writes, prints
  lib/                    one module per job
    settings.mjs            the repo's settings and the developer's preferences
    mainCheckout.mjs        the main checkout, and the leaf of the current branch
    plan.mjs                the plan's types and shape; where plans and leaves are kept
    launches.mjs            the launch register (read)
    gitFacts.mjs            the only module that runs Git
    countLeafLines.mjs      a leaf's size, and where it stands against the target and the limit
    commandPlaceholders.mjs the placeholders of setup and check commands
    runs.mjs                runs.jsonl; runs the configured commands
    captures.mjs            the "before" captures
    findings.mjs            checks a findings file
    report.mjs              checks a report
    stepCatalog.mjs         the 14 steps, declared once
    steps/                  the rule of each step
    leafFacts.mjs           everything known of one leaf, read once
    computeState.mjs        facts in, state out: pure
    statusText.mjs          the state as text
    gate.mjs                what the gate waits for
    shape.mjs               checks the shape of a JSON file, lists every problem by its field
    jsonFiles.mjs           reads checked JSON files and JSON-lines files
    commandFailure.mjs      how a command stops, with the exit code that tells why
tests/
  *.test.mjs              unit tests of the pure modules; functional tests that run each
                          command as a process in a Git repo built in a temporary folder
  support/                the temporary repo, the plan fixtures, a real leaf (NC-1435)
  coverage/               istanbul on ES modules: a loader hook, and the run under nyc
  demo/core-demo.sh       the journey of "Try it"
```

```
npm install           # development dependencies only: nyc, istanbul's instrumenter, typescript
npm test              # node --test
npm run coverage      # the tests under nyc; fails under 100 % of statements, branches, functions, lines
npm run typecheck     # tsc on the JSDoc types
```

## Not built yet

- **`plan.json` and `launches.jsonl` are written by hand** (the demo does it): `plan`,
  `launch` and `init` come next. A plan is only checked for its shape, and counts as
  approved as soon as it holds an `approval`.
- **GitHub is not read**: steps 7, 8 and 10 to 13 wait, a report's `prUrl` is only
  checked for its form, and its `lockfileChanges` not at all.
- **A report's questions are not registered** for the developer.
- **The state has no groups, no queues, no drift**, and no page shows it.

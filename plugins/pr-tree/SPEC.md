# Spec — pr-tree: plan a story as a tree of small PRs, then follow the agents that write them

Written 2026-11-27. Name: `pr-tree`, confirmed by the developer. Every decision of § 19 was validated by the developer on 2026-11-27; § 21 has no open question left.

> **Edited after the implementation started.** Every edit made once M1 was built is listed in § 26, the changelog, with its date and the sections it touches. The open questions are now in § 25.2. Where the code of M2 and M3 departs from the sections above is in § 27.

Sources this spec is built on:

- `parallel-pr-workflow-spec.md`, second version (the workflow as run on NC-1499, NC-1394, NC-1434). Called **the workflow spec** below. Section numbers written "WF § x" point to it.
- Two real orchestrator sessions (NC-1499 on 2026-11-26, NC-1394 on 2026-11-27): 22 agent briefs, the tree file, the questions asked and the agents' notifications. § 23 says what they changed here, and appendix A is the brief template drawn from them.
- `dev-workflow-plan.md` of 2026-11-24, an older and wider plan. Where it disagrees with the workflow spec, the workflow spec wins; § 23 lists what was taken from it.
- The plugin `figma-component-inventory` 0.4.0 (skills `figma-component-inventory` and `figma-component-specs`). Called **the two skills** below.
- The design canvas "Arbre des PRs" (two artboards: Plan, Suivi). Called **the mock-up** below. § 16.9 says what was corrected in it to match this spec, and what it still lacks.
- The decisions taken with the developer while designing. They are numbered D1… in § 19, and each rule that comes from one cites it.

Words used as in RFC 2119: **must**, **must not**, **should**, **may**.

---

## 1. Goal

One rule decides what goes in: **the app must add value to development**, as the two skills do. A screen or a field that only repeats what GitHub already shows well is left out.

`pr-tree` does three things:

1. **Plan.** From a Jira ticket (story or sub-task), from an approved `specs.md`, or from both, it proposes the breakdown of a story into leaves (one small PR each), with what each leaf owns, what it needs, and its size. Scripts check the breakdown against the workflow's rules. The developer corrects and approves it. Nothing starts from a plan that is not approved.
2. **Follow.** While agents write the leaves, a local app shows the tree of PRs, the progress of each agent as a checklist of steps with the proof of each step, and above all **what waits for the developer**: a question to answer, a PR to review, a PR to merge, a wave to pick.
3. **Tell the orchestrator what to do next.** The same state that feeds the page feeds the session that orchestrates, through one command, so that the orchestrator stops rebuilding the state by hand (`gh pr view`, the tree file).

What limits the workflow is the developer's review time, then tokens (WF § 8). The app is judged on that: less time to know what to look at, fewer wrong PRs reaching review, no question lost.

### 1.1 Non-goals

- It does not write code, review code or launch agents. The orchestrator launches agents with its own tool (D6).
- It does not merge, rebase, relaunch or reorder from the page (D4). The developer acts on GitHub; the page links there.
- It does not replace GitHub's diff or review screens.
- It is not a multi-user service. One developer, one clone, one machine (§ 20, R7).
- Version 1 supports one hand-over mode: each leaf is committed, pushed and opened as a draft PR (WF § 4.1, step 4). "Uncommitted" and "no parallel work" are out of scope: without PRs there is no tree to follow.
- Version 1 supports GitHub only, through the `gh` command. Jira is optional, and when used it is read and moved by scripts only (D42).

---

## 2. Principles

Carried over from the two skills, and binding here:

| #   | Principle                                                                         | What it means here                                                                                                                                                            |
| --- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | Scripts read, compute and draw. A model judges.                                   | Scripts read Jira, git and GitHub, compute every state, and draw. A model proposes the breakdown and writes reports and findings. No model is in the refresh loop of the app. |
| P2  | A model writes one file per job, and a script checks it before anything is drawn. | `plan.json` (orchestrator), `report.json` and the findings files (agent), `check.json` (orchestrator). Each has a checker that lists every broken rule.                       |
| P3  | Draft, corrections, approval, then a Markdown file the next step reads.           | The plan is a draft until approved; approval writes `plan.md` and stamps a hash; any later change cancels the approval.                                                       |
| P4  | Fingerprint.                                                                      | Every deliverable records what it was built on (commit, Jira versions, specs approval), so that staleness can be told.                                                        |
| P5  | The developer's words are never rewritten by a model.                             | `developerDecisions`, answers and corrections are stored as the developer gave them.                                                                                          |
| P6  | One look.                                                                         | The page reuses the visual base of the two skills (§ 16.1).                                                                                                                   |
| P7  | Node 20 or later, no runtime dependency.                                          | The CLI, the server and the page use Node's standard library and the browser only. `git` and `gh` are the only external programs required.                                    |
| P8  | Pages in French or English; files that the next steps read are in English.        | Same rule and same mechanism as the two skills.                                                                                                                               |

New principles, specific to this app:

| #   | Principle                                                                                                                                                                                         | Why                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| P9  | **A step is done when a script has seen its proof**, never because an agent said so (D7).                                                                                                         | An agent can believe it finished.                                                                             |
| P10 | **Two levels of proof are never shown alike** (D15): _observed_ (a script saw it in git, in GitHub, or ran the command itself) and _attested_ (a model wrote a file whose form a script checked). | A findings file written by a model is not an observation. Hiding the difference would make the checklist lie. |
| P11 | **No dependency on one AI tool** (D10). The core knows steps by neutral ids; a mapping gives each tool's name for a step.                                                                         | The team may use Claude Code, Codex, opencode, or another tool.                                               |
| P12 | **Nothing that weakens a proof is set from the page** (D13).                                                                                                                                      | A switch that hides a step would void the checklist.                                                          |
| P13 | **The app works with the server stopped.** Agents and the orchestrator write files through the CLI; the server only reads them and serves the page.                                               | An agent must never fail because a web server is down.                                                        |

---

## 3. Vocabulary

| Word               | Meaning                                                                                                                                                                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Story**          | The Jira story being delivered (NC-1499). One plan per story.                                                                                                                                                                                  |
| **Sub-task**       | A Jira sub-task of the story (NC-1520). A leaf belongs to the story or to one sub-task: its **ticket**.                                                                                                                                        |
| **Leaf**           | The unit of work: one clear purpose, one agent, one worktree, one branch, one draft PR, of a size the developer can review (§ 8.7).                                                                                                            |
| **Kind** of a leaf | `contract` (types, props, signatures: goes first, alone), `logic`, `ui`. Decides which steps apply.                                                                                                                                            |
| **Lane**           | A group of leaves that share no file with the other lanes (WF § 4.1). Leaves of two lanes can run at the same time.                                                                                                                            |
| **Target branch**  | The branch a leaf's PR targets: `main`, or a feature branch (§ 9.4). The group row of the tree.                                                                                                                                                |
| **Integration PR** | The single PR that takes a feature branch to `main` once its leaves are merged into it. A node of the tree, with its own steps (§ 8.6).                                                                                                        |
| **Wave**           | The leaves launched together: their needs are met. A wave may hold more leaves than agents may work at the same time (`agentsAtATime`): the others wait for a free slot. The plan _proposes_ waves; the developer _picks_ each one (WF § 4.2). |
| **Orchestrator**   | The main AI session: plans, briefs, launches, checks, relays. Never writes a leaf's code while an agent owns it.                                                                                                                               |
| **Agent**          | One per leaf. Its brief is its only context. It cannot ask a question mid-way.                                                                                                                                                                 |
| **Developer**      | The person: agrees on the plan, picks waves, answers questions, reviews and merges. "You" in the page.                                                                                                                                         |
| **Tool**           | The program that runs the orchestrator and the agents (Claude Code, Codex, opencode…). **One tool per plan** (D17). Not the model's provider: DeepSeek or OpenAI behind the same tool changes nothing here.                                    |
| **Step**           | One line of a node's checklist, with a neutral id (`simplify`), a proof, and a state.                                                                                                                                                          |
| **Proof**          | What a script reads to decide a step's state. Kinds: `git`, `github`, `command`, `file` (§ 8.2).                                                                                                                                               |
| **Brief**          | The text an agent receives: fixed parts, the same for every leaf, and slots filled from the plan (§ 10).                                                                                                                                       |
| **Inbox**          | Where what the developer does in the page is written, for the orchestrator to read (§ 12).                                                                                                                                                     |
| **Drift**          | A difference between the approved plan and what really happened (§ 13.5).                                                                                                                                                                      |

---

## 4. Architecture

### 4.1 Components

```
                 ┌──────────────────────────────────────────────────────────────┐
                 │ main checkout of the repo                                    │
                 │                                                              │
 developer ──────┤  page (browser)  ◄── SSE ──  server (pr-tree serve)          │
   │   ▲         │        │ POST answers,           │  reads: plan files,       │
   │   │         │        │ picks, approval         │  leaf files, git, gh      │
   │   │         │        ▼                         │  writes: inbox, cache     │
   │   │         │  .pr-tree/local/plans/<story>/ ◄─┘                           │
   │   │         │        ▲               ▲                                     │
   │   │         │        │ CLI           │ CLI (from each worktree)            │
   │   └─ chat ──┤  orchestrator       agents (one per leaf, one worktree each) │
   │             │   (AI session)                                               │
   └─ GitHub ────┤  review, mark ready, merge                                   │
                 └──────────────────────────────────────────────────────────────┘
```

| Component                  | What it is                                                                                                                                                  | Model inside? |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| **CLI** `pr-tree`          | Node scripts. Every write to the plan folder goes through it. Used by the orchestrator, by agents, and by the developer.                                    | No            |
| **Core library**           | One module per job (§ 17): reading git, reading GitHub, reading Jira, checking each file, computing the state. Used by the CLI and by the server.           | No            |
| **Server** `pr-tree serve` | A local HTTP server. Serves the page, pushes the state, receives what the developer does in the page. Optional (P13).                                       | No            |
| **Page**                   | One HTML file, pasted together by a script as in the two skills, with two views: Plan and Follow.                                                           | No            |
| **Instructions**           | Neutral Markdown that tells an orchestrator how to plan and how to run a wave.                                                                              | Read by one   |
| **Tool adapters**          | Per tool: how to load the instructions (a Claude Code skill, an `AGENTS.md` section…), how to launch a background agent, and the tool's name for each step. | —             |

### 4.2 Who writes what

The single-writer rule of the two skills is kept: each file has one writer.

| File (under the plan folder, § 5.2)                 | Written by                                              | Through                                                                       |
| --------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `sources/*`                                         | script                                                  | `pr-tree plan init`, `pr-tree plan refresh`                                   |
| `plan-brief.md`                                     | script                                                  | same                                                                          |
| `plan.json`                                         | orchestrator (model)                                    | its file tool; the only file it edits by hand                                 |
| `plan-review-brief.md`                              | script                                                  | `pr-tree plan review`                                                         |
| `plan-review-<round>.json`                          | reviewer (a fresh agent), then accepted by a script     | `pr-tree plan review --file`                                                  |
| `plan-review-responses.json`                        | script, on the orchestrator's call                      | `pr-tree plan respond`                                                        |
| `plan.html` data, `plan.md`, `briefs/*.md`          | script                                                  | `pr-tree plan render`, `--approve`, `pr-tree brief`                           |
| `leaves/<leaf>/runs.jsonl`, `captures/`             | script, on the agent's call                             | `pr-tree run`, `pr-tree capture`, `pr-tree step`                              |
| `leaves/<leaf>/findings-<step>.json`, `report.json` | agent (model), then accepted by a script                | written in the worktree, registered with `pr-tree findings`, `pr-tree report` |
| `leaves/<leaf>/check.json`                          | orchestrator (model), then accepted by a script         | `pr-tree check`                                                               |
| `inbox/*.json`                                      | server (the developer's actions) or CLI (chat fallback) | page, or `pr-tree inbox add`                                                  |
| `launches.jsonl`, `questions.json`                  | script, on the orchestrator's call                      | `pr-tree launch`, `pr-tree question`                                          |
| `state.json`                                        | script                                                  | computed; a cache, never an input                                             |

An agent **must not** write in the main checkout by hand. Its brief forbids it (WF § 5, "Authorization"). The one exception is the `pr-tree` command, which resolves the main checkout itself (§ 5.3) and writes only inside the leaf's own folder.

### 4.3 What depends on what

- The plan phase needs: git, Node, and Jira access **or** a `specs.md` path. It needs no GitHub access.
- The follow phase needs: git, `gh` signed in with read access to the repo.
- The server needs nothing more. Without it, the page is not live, and the developer's inputs go through the chat (§ 12.4).
- The two skills are **not** required (D2). When a leaf is `ui`, an approved specs file is required as an input, wherever it comes from (§ 9.3).

---

## 5. Files and folders

### 5.1 In the repo

```
.pr-tree/
  settings.json            versioned: the repo's settings (§ 6.1)
  prompts/                 versioned: the repo's prompts for steps a tool has no command for (§ 7.3)
    simplify.md
    review.md
  brief-fixed.md           versioned: the fixed parts of the agent brief (§ 10.2)
  local/                   git-ignored: everything below
    preferences.json       this clone's override of the developer's preferences (§ 6.2)
    index.md               one line per plan: story, status, commit; rewritten at each render
    server.json            the server's port, pid and token; kept between starts (§ 12.5)
    plans/<story>/         one folder per plan (§ 5.2)
    worktrees/             default place of the worktrees (settings: worktreesFolder)
```

`pr-tree init` writes `settings.json` with defaults, adds `.pr-tree/local/` to `.gitignore`, and creates the empty folders. It never overwrites an existing file.

### 5.2 One plan folder

`<story>` is the story's Jira key, or a slug when the plan has no Jira story.

```
plans/NC-1499/
  sources/
    jira.json              the story and its sub-tasks as read from Jira, with each issue's `updated`
    specs/<name>.md        a copy of each approved specs file given as input, with its approval line
  plan-brief.md            what the orchestrator reads to write plan.json
  plan.json                the plan (§ 9.2); the only file the orchestrator edits
  plan-review-brief.md     what the reviewing agent reads (§ 9.9)
  plan-review-1.json       its findings, per round (two at most)
  plan-review-responses.json  the orchestrator's answer to each finding
  plan.md                  written at approval: what briefs and later steps read
  briefs/<leaf>.md         the brief of each leaf, rewritten at render and frozen at launch (§ 10)
  launches.jsonl           one line per launch of an agent: leaf, time, slot, brief hash, kind (first run, follow-up)
  questions.json           every question, with its status and its answer (§ 11.4)
  inbox/                   what the developer did in the page, one file per item (§ 12)
  github-review-threads.json  cache of the review threads of the leaves' open PRs (§ 28.12)
  review-comments.json     when those threads were first read, and the comments marked handled (§ 28.12)
  leaves/<leaf>/
    runs.jsonl             one line per command run or step marker (§ 8.3)
    captures/before/       the "before" screenshots, with captures.json (names, hashes, time, HEAD)
    captures/questions/    the images the agent shows with its questions (§ 11.4)
    findings-simplify.json accepted findings of the simplify step (§ 8.4)
    findings-review.json   accepted findings of the review step
    report.json            the agent's final report (§ 8.5)
    check.json             the orchestrator's check of the report and the risky diffs (§ 8.5)
  state.json               cache of the last computed state (§ 13)
```

Leaf ids are short and stable: `1`, `2`, `4.2`, `4.2.5`. They are used in branch names, folder names and the page, so they **must** match `[0-9]+(\.[0-9]+)*`.

### 5.3 Finding the main checkout from a worktree

`.pr-tree/local/` is git-ignored, so it does not exist in a worktree. The CLI resolves the main checkout with `git rev-parse --path-format=absolute --git-common-dir` (the parent of the common `.git` folder) and reads and writes the plan folder **there**, whatever directory it is run from.

It finds the leaf from the **launch register**: `launches.jsonl` records the branch and the worktree of each launch, and the CLI matches the current branch against it (D33). A branch name is never parsed. A leaf command run from a branch that no launch of an approved plan recorded is refused (exit code 2).

### 5.4 Naming of branches and worktrees

Kept from WF § 4.2, with patterns in the settings:

| Thing                        | Default pattern                    | Example                                               |
| ---------------------------- | ---------------------------------- | ----------------------------------------------------- |
| Feature branch of a sub-task | `feature/<ticket>`                 | `feature/NC-1520`                                     |
| Feature branch of a story    | `feature/<story>`                  | `feature/NC-1394`                                     |
| Leaf branch                  | `<ticket>-<slug>`                  | `NC-1436-influxdb-leftovers`                          |
| Worktree                     | `<worktreesFolder>/<story>-<slug>` | `.pr-tree/local/worktrees/NC-1394-influxdb-leftovers` |

A repo that keeps `.claude/worktrees` sets `worktreesFolder` to it. The default is neutral (P11).

---

## 6. Settings

Three levels (D12, D16). Each setting lives at exactly one level, decided by **who it describes**: the code, the person, or this story.

### 6.1 The repo's settings — `.pr-tree/settings.json`, versioned

Describes the code and the team. Never edited from the page.

```jsonc
{
  "language": "fr", // "fr" | "en": pages until the developer picks another; default "en"
  "mainBranch": "main",
  "worktreesFolder": ".pr-tree/local/worktrees",
  "branchPatterns": {
    "feature": "feature/<ticket>",
    "leaf": "<ticket>-<slug>",
  },

  "lineCap": {
    "target": 300, // fallbacks when the developer set no preference (§ 6.2)
    "limit": 400,
    "excluded": ["**/*.css", "**/*.snap", "pnpm-lock.yaml", "**/*.config.json"], // globs left out of the count (§ 8.7)
    "weights": [{ "glob": "**/*.test.*", "weight": 0.5 }], // what a line of these files counts, 0 to 1; first match wins (§ 8.7)
  },

  "exclusiveResources": ["e2e-stack", "local-test-databases"], // things only one agent may use at a time on this machine (§ 9.5, X1)

  "packages": {
    // what a leaf's "package" can be, and its commands
    "frontend": {
      "path": "services/frontend",
      "setup": [
        "pnpm install",
        "pnpm turbo run build --filter=frontend^...",
        "cp {mainCheckout}/services/frontend/next-env.d.ts services/frontend/next-env.d.ts",
      ],
      "checks": [
        "pnpm --filter frontend exec vitest run {testFiles}",
        "pnpm --filter frontend exec tsc --noEmit",
        "pnpm exec oxlint {files}",
        "pnpm exec prettier --check {files}",
      ],
      "ciJobs": ["lint", "test", "storybook"], // the CI jobs that cover this package (§ 8.5, lockfile)
    },
  },
  "lockfile": "pnpm-lock.yaml",

  "planReview": "required", // "required" | "optional" | "off": the review of the plan by a fresh agent (§ 9.9)

  "agentSlots": {
    // one set of values per agent running at the same time
    "ports": { "storybook": 6008 }, // slot 0 gets 6008, slot 1 gets 6009… as {port.storybook}
  },

  "tools": {
    // § 7: the tools this repo can run a plan with
    "claude-code": {
      "label": "Claude Code",
      "models": { "orchestrator": "opus", "agent": "opus" },
      "steps": { "simplify": "/simplify", "review": "/code-review medium" },
      "openPr": "navixis-create-and-review-pr",
      "screenshots": "github-pr-screenshots",
    },
  },
  "defaultTool": "claude-code",

  "steps": {/* overrides of the default catalog, § 8.1 */},

  "jira": {
    // optional; absent = no Jira
    "baseUrl": "https://example.atlassian.net",
    "statuses": {
      // per issue type: the name or the id of the transition to apply
      "story": { "started": "In Progress", "inReview": "18" },
      "subtask": { "started": "En cours", "inReview": "En Review" },
    },
  },

  "github": { "pollSeconds": 30, "reviewCommentPollSeconds": 30 }, // reviewCommentPollSeconds: the review threads' own pace (§ 28.12); default 30
  "server": { "port": 4777 },
}
```

Placeholders in commands: `{mainCheckout}`, `{package}`, `{files}` (the files the leaf changed that still exist, space-separated, shell-quoted), `{testFiles}` (the test files of the touched area: the changed test files plus the existing test files beside a changed file), `{port.<name>}`, `{slot}`. A command with a placeholder that resolves to nothing is skipped and recorded as skipped, not as passed.

`pr-tree settings check` lists every problem of the file (unknown key, missing package path, a tool without `steps`). Every other command runs this check first and stops with exit code 2 on a problem.

Secrets are never in this file. Jira credentials come from the environment: `JIRA_EMAIL`, `JIRA_TOKEN`.

### 6.2 The developer's preferences

Describes the person. Read by scripts, so **not** kept in the browser (D16).

Looked up in this order, first found wins, per key:

1. `.pr-tree/local/preferences.json` (this clone)
2. `~/.config/pr-tree/preferences.json` (this developer, every repo)
3. the repo's settings (`lineCap.target`, `lineCap.limit`, `defaultTool`)
4. built-in defaults

```jsonc
{
  "lineTarget": 300, // the size the developer wants a leaf to stay under (D16)
  "lineLimit": 400, // the size above which a leaf must be cut (D38)
  "agentsAtATime": 2, // how many agents may work at the same time on any plan of the clone, read each time the state is computed (D89)
  "tool": "claude-code", // default for new plans
  "language": "fr", // default page language for this developer
}
```

A preference is only a **default for new plans**. It never changes a plan that exists.

### 6.3 The plan's settings — inside `plan.json`, frozen at approval

Describes this story. Shown and edited in the Plan view while the plan is a draft.

| Setting                   | Meaning                                                                                                                                     | Source of its default |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `tool`                    | The one tool that runs this plan (D17). Decides step names (§ 7).                                                                           | preferences           |
| `lineTarget`, `lineLimit` | The size a leaf aims at, and the size it may never pass, for this plan (D16, D38).                                                          | preferences           |
| `handover`                | `"draft-pr"` only in version 1.                                                                                                             | fixed                 |
| `authorization`           | The developer's explicit authorization that agents commit, push and open draft PRs, for this plan only (WF § 2). Given at approval (§ 9.6). | none: never assumed   |

Changing any of them after approval cancels the approval (P3). This answers WF § 9, first open point: **per plan, with a default per developer** (D12).

### 6.4 The page's display settings

Kept by the browser (`localStorage`), per developer, per plan. They change what is shown, never what is true (P12).

| Setting                    | Effect                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Language                   | French or English.                                                                                            |
| "Only what waits for me"   | Fades every leaf that has nothing for the developer.                                                          |
| "Without merged leaves"    | Removes merged leaves from the tree.                                                                          |
| "Drift from the plan only" | Keeps in colour only what differs from the approved plan (§ 13.5).                                            |
| "Notify me"                | A browser notification when an item enters the developer's queue. Asks the browser's permission on first use. |

The settings panel also shows, read-only: the table "step × tool" (§ 7) and where each of the three other levels is stored.

---

## 7. Tools: one neutral core, one mapping

### 7.1 What is tool-specific

The workflow spec was written for Claude Code. These parts of it are tool-specific and are abstracted:

| In the workflow spec                                                                                              | Here                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `/simplify`, `/code-review medium`                                                                                | Steps `simplify` and `review`; the tool's name for each comes from the mapping (D11).                                                 |
| `AskUserQuestion`                                                                                                 | The developer's queue in the page, or a question in the chat. The instructions say "ask the developer", never name a tool's function. |
| "Launch the agents in one message, in the background, `model: opus`"                                              | The adapter of the plan's tool says how to launch a background agent and which model (§ 7.4).                                         |
| Skills `navixis-create-and-review-pr`, `github-pr-screenshots`, `navixis-figma-integration`, `frontend-component` | Named by the repo in `tools.<tool>.openPr`, `.screenshots`, and in `brief-fixed.md`. The core never names them.                       |
| `.claude/worktrees`, `.claude/local`                                                                              | `worktreesFolder`, `.pr-tree/local`.                                                                                                  |
| Hooks                                                                                                             | Not used. Steps are recorded by the CLI (§ 8.3), which any tool can call from a shell.                                                |

### 7.2 The mapping

`settings.tools.<tool>.steps` maps a step id to what the agent types or runs in that tool. Only steps whose name differs per tool need an entry; the others keep the catalog's label.

| Step id    | Claude Code           | Another tool without such a command              |
| ---------- | --------------------- | ------------------------------------------------ |
| `simplify` | `/simplify`           | the repo's prompt `.pr-tree/prompts/simplify.md` |
| `review`   | `/code-review medium` | the repo's prompt `.pr-tree/prompts/review.md`   |

Rules:

- A step id is the same for every tool. It is what aligns the marks of the tree from one plan to another.
- When the plan's tool has no entry for a step, and `.pr-tree/prompts/<step>.md` exists, the brief tells the agent to follow that prompt. When neither exists, `pr-tree plan render` reports a problem: the plan cannot be approved with a step nobody knows how to do.
- The page shows the tool's own name for the step in the panel ("/simplify") and the neutral label in tooltips and in the legend of the settings.
- The names for tools other than Claude Code are **not** specified here: they are filled in by whoever adds the tool. The mock-up's Codex and opencode values were examples.

### 7.3 Proof does not depend on the tool

Whatever the tool, `simplify` and `review` are proven the same way: a findings file in the same format (§ 8.4). The tool only changes how the agent produces it.

### 7.4 Adapters

One folder per tool under `adapters/` of the plugin (§ 17). An adapter holds:

- how the tool loads the instructions (Claude Code: two skills whose `SKILL.md` point to the neutral instructions; others: a section to paste in `AGENTS.md`, or the tool's own mechanism);
- how the orchestrator launches N background agents and how it learns that one finished;
- the default models;
- the default `steps` mapping.

The Claude Code adapter is the only one specified and delivered in version 1 (§ 18). The core must not import anything from an adapter.

---

## 8. Steps and proofs

### 8.1 The step catalog

A node of the tree has an ordered list of steps. The default catalog for a **leaf** has 13 steps: the nine things every agent does (WF § 4.3), then four that happen after the agent.

| #   | Id                   | Label (en / fr)                                            | Who          | Applies to | Proof     | Level    |
| --- | -------------------- | ---------------------------------------------------------- | ------------ | ---------- | --------- | -------- |
| 1   | `setup`              | Worktree setup / Préparation du worktree                   | agent        | all        | `command` | observed |
| 2   | `captures-before`    | "Before" captures / Captures « avant »                     | agent        | `ui`       | `file`    | observed |
| 3   | `code`               | Code and tests / Code et tests                             | agent        | all        | `git`     | observed |
| 4   | `checks`             | Checks / Vérifications                                     | agent        | all        | `command` | observed |
| 5   | `simplify`           | Simplification                                             | agent        | all        | `file`    | attested |
| 6   | `review`             | Code review / Revue de code                                | agent        | all        | `file`    | attested |
| 7   | `pr`                 | Draft PR and self-review / PR brouillon et auto-relecture  | agent        | all        | `github`  | observed |
| 8   | `captures-pr`        | Captures in the PR / Captures dans la PR                   | agent        | `ui`       | `github`  | observed |
| 9   | `report`             | Final report / Rapport final                               | agent        | all        | `file`    | attested |
| 10  | `ci`                 | PR checks / CI de la PR                                    | CI           | all        | `github`  | observed |
| 11  | `orchestrator-check` | Checked by the orchestrator / Vérifiée par l'orchestrateur | orchestrator | all        | `file`    | attested |
| 12  | `developer-review`   | Reviewed by you / Relue par toi                            | developer    | all        | `github`  | observed |
| 13  | `merged`             | Merged / Mergée                                            | developer    | all        | `github`  | observed |

The tree shows steps 1–9 as one group of marks and 10–13 as a second group.

A repo may override the catalog in `settings.steps`: turn a step off, change its label, add a step with one of the four proof kinds. It may not change the proof kind of a default step, nor remove steps 3, 7, 12, 13, which the tree's logic relies on. Adding a step is out of scope for version 1; the catalog is read from one module so that it can come later.

Step options of the default catalog, in `settings.steps.<id>`:

| Option                   | Default      | Meaning                                                                                                                                                                                                                                                             |
| ------------------------ | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `code.commitPattern`     | none         | A regular expression every commit subject of the leaf must match (WF § 4.3 step 6: `type(scope): what \| <ticket>`). A commit that does not match is a drift item, not a failure.                                                                                   |
| `code.forbiddenTrailers` | `[]`         | Trailers no commit may carry (`Co-Authored-By`). Same treatment.                                                                                                                                                                                                    |
| `pr.selfReview`          | `"required"` | Whether the `pr` step needs a review submitted by the PR's author.                                                                                                                                                                                                  |
| `review.byOrchestrator`  | `false`      | When true, the review is run by the orchestrator on each PR instead of by the agent (WF § 9, second open point): the `review` step moves after `report`, its findings file is registered by the orchestrator. Left configurable; default keeps the workflow as run. |

### 8.2 Proof kinds

| Kind      | What the script reads                                                                                                                                                                            | Level                |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------- |
| `git`     | The leaf's branch in the main checkout's git database: commits, diff against its base.                                                                                                           | observed             |
| `github`  | The PR through `gh`: existence, base, draft or ready, reviews, review threads, body, checks, merge.                                                                                              | observed             |
| `command` | A command **the CLI ran itself** (`pr-tree run <step>`), with its exit code and the HEAD it ran on.                                                                                              | observed             |
| `file`    | A file in the leaf's folder, accepted by a checker. Captures are observed (the script copied them and stamped the time). Findings, report and check are **attested**: a model wrote the content. | observed or attested |

An attested proof is strengthened wherever a script can cross-check a field: a findings entry "kept" must name a commit that exists on the branch; the report's diff size must equal the computed one. The page marks attested steps (§ 16.5) and says, in the panel, which fields were cross-checked.

### 8.3 Recording: `runs.jsonl`

One JSON object per line, appended by the CLI only.

```ts
type Run =
  | {
      kind: "command"
      step: "setup" | "checks"
      startedAt: string
      endedAt: string
      head: string | null
      commands: {
        command: string
        exitCode: number | null
        skipped: boolean
        seconds: number
      }[]
    }
  | {
      kind: "marker"
      step: StepId
      mark: "start"
      at: string
      head: string | null
    }
```

- `pr-tree run setup` and `pr-tree run checks` resolve the leaf's package, run each configured command in order from the worktree's root, stream the output to the agent's terminal, stop at the first failure, and append one line. The agent cannot pass its own command: that is what makes the proof an observation.
- `pr-tree step <id> start` appends a marker. It only lets the page say "running" for a step whose proof is a file; it proves nothing.
- Times are ISO 8601 in UTC. `head` is the worktree's HEAD commit.

### 8.4 Findings files (steps `simplify` and `review`)

The agent writes the file in its worktree, then registers it: `pr-tree findings simplify <path>`. The command checks it, copies it to `leaves/<leaf>/findings-simplify.json`, and lists every broken rule otherwise (exit code 3).

```ts
type FindingsFile = {
  step: "simplify" | "review"
  target: { base: string; head: string } // the diff that was reviewed, as commits
  findings: {
    title: string // one sentence
    decision: "kept" | "skipped" | "question"
    commit?: { sha: string; subject: string } // required when kept
    reason?: string // required when skipped
    decidedInBrief?: boolean // skipped because the brief decided it (WF § 5, "Decided, don't reopen")
    questionId?: string // required when question: the id of a question of the report
  }[]
  note?: string // e.g. "review angles merged for a 19-line diff" (WF § 7, last row)
}
```

Rules checked:

- `target.base` is the merge base of the leaf's branch and its target; `target.head` is on the leaf's branch. This is the guard against a review run from the main checkout, which finds nothing (WF § 7).
- Each `kept` finding names a commit that is on the branch and is named by no other finding (one commit per kept finding, WF § 4.3 step 5). The commit is looked up by `sha`, and **by `subject` when the sha is gone** (D35): a stacked branch that is brought up to date gets new shas, not new titles. Two commits of a leaf must therefore not share a subject; the checker says so.
- Each `skipped` finding has a `reason`, or `decidedInBrief: true`, in which case one line is enough.
- A finding that departs from the drawing is never `kept` on a `ui` leaf without a question: the checker cannot see that, so it is the orchestrator's check (§ 8.5, `orchestrator-check`).
- An empty `findings` list is valid.

### 8.5 The rule of each step

For each step: when it is **done**, **failed**, and what the panel shows as proof. A step that is neither is `running` or `waiting` by the general rule of § 8.8.

**1. `setup`** — Done: the last `setup` run has every command at exit code 0 (skipped commands aside). Failed: the last run has a non-zero exit code. Proof shown: the commands and their time.

**2. `captures-before`** — `pr-tree capture before <files or folder>` copies the images to `captures/before/`, and writes `captures.json` (file names, SHA-256, time, HEAD). It **refuses** when the worktree has a commit beyond its base or a modified tracked file: "before" means before editing any file (WF § 4.3 step 2). Done: at least one capture is registered. Not applicable: the leaf is not `ui`. Proof shown: the count, and "taken before the first changed file".

**3. `code`** — Running from the moment `setup` is done; the panel shows the live count "96 / 300". Three zones (D38): up to the **target**, nothing to say. Between the target and the **limit**, the leaf is accepted only when no cut is evident: the agent cuts by itself when the cut is evident, and otherwise says in its report why it did not (`overTarget`); the page shows a drift item `over-target`. Over the limit: **failed**; the agent stops and reports (WF § 4.3 step 3). Done: at least one commit beyond the base, the count is not over the limit, and a `checks` run exists on a commit of the branch. Proof shown: number of commits, the count against the target and the limit, what the count excludes.

**4. `checks`** — Done: the last `checks` run has every command at exit code 0 **and ran on the branch's current HEAD**. When commits were added since (the findings' commits), the step goes back to `waiting` with the note "to run again: 2 commits since". Failed: the last run on the current HEAD has a non-zero exit code. Proof shown: each command and its result.

> Addition to the workflow spec: checks must pass on the final HEAD, not only before the reviews. `pr-tree gate` (§ 8.9) enforces it before the PR is opened. Logged as D19.

**5. `simplify`**, **6. `review`** — Running: a start marker exists and no findings file is accepted. Done: the findings file is accepted (§ 8.4). Proof shown: "2 kept, one commit each · 1 skipped with its reason", the reviewed range, and "attested by the agent; commits cross-checked".

**7. `pr`** — Done when all hold: a PR exists whose head is the leaf's branch; its base is the leaf's target branch (or, for a stacked leaf, its parent's branch, § 9.5 rule S1); it was opened as a draft; and, when `pr.selfReview` is `required`, at least one review was submitted by the PR's author. Failed: the PR's base is wrong, or the PR was closed without merge. Proof shown: number, base, counts of resolved and open threads.

Open threads: a thread stays open only when it holds a question for the developer (WF § 4.3 step 7). The script cannot tell a question from a remark by reading GitHub, because the developer's own review comments open threads too (D20). So: every open thread **should** be linked from a question of the report (`thread` field, § 8.5 step 9). An open thread that no question links, on a PR that is still a draft and that the developer has not commented in, is an item for the orchestrator (`unlinked-thread`), never a failure.

**8. `captures-pr`** — Done: the PR's body contains at least one image. Not applicable: the leaf is not `ui`. For a leaf with `regressionProof: true` in the plan (it changes a shared component, WF § 6), also: the report holds a `regression` entry (pairs, differing pixels). Proof shown: number of images; for a regression proof, "34 pairs, 0 differing pixel (attested)".

> Version 1 does not compute the pixel diff itself: it would need a PNG decoder, which Node does not ship. The number is attested by the report. A later version may compute it (R4).

**9. `report`** — The agent writes `report.json` in its worktree and registers it with `pr-tree report <path>`.

```ts
type Report = {
  prUrl: string
  diffLines: number // the weighted size, cross-checked against § 8.7, tolerance 0
  exports: { name: string; signature: string; file: string }[] // what later briefs quote
  tests: string[] // test names
  checks: { command: string; result: "passed" | "failed" | "skipped" }[]
  findings: {
    simplify: { kept: number; skipped: number }
    review: { kept: number; skipped: number }
  }
  questions: {
    id: string // "q1"
    text: string // one question, readable alone
    title?: string // a few words that name what is to decide: what the page lists the question under (§ 16.4)
    options: string[] // 2 to 4
    recommended?: number // the option the agent recommends; shown first and marked (D39)
    context?: string // why the agent could not decide
    thread?: string // URL of the PR thread left open for it
    designerDraft?: string // for a case the drawing does not show: a draft comment for the designer (WF § 6)
    // What the agent shows for the developer to decide (§ 11.4). `option`: the index of the
    // option an item illustrates, absent for what describes the situation.
    links?: { label: string; url: string; kind?: "design" }[] // `design`: the design the question is about
    excerpts?: { label: string; text: string; option?: number }[] // texts shown as they are
    images?: { label: string; file: string; option?: number }[] // `file`: the name of an image registered with `pr-tree capture question`
  }[]
  lockfileChanges: {
    package: string
    dependency: string
    from: string
    to: string
  }[] // outside the leaf's package only
  sharedFilesTouched: { path: string; why: string }[] // existing files it changed outside what it owns
  regression?: { pairs: number; differingPixels: number }
  heldBack?: { what: string; command: string }[] // something a skill refused without the developer's OK (WF § 6): the exact command for the orchestrator
  filesTouched: string[] // cross-checked against the diff
  overTarget?: string // why no cut was evident, when the size is between the target and the limit
  movedLines?: number // lines only moved, as the agent counts them (§ 8.7)
  overLimitAcceptance?: string // the developer's words accepting a size over the limit, as recorded with `pr-tree lines --accepted` (§ 8.7)
  unsettledChoices: { choice: string; taken: string; why: string }[] // what the brief did not settle and the agent decided
  briefProblems: string[] // what the brief got wrong or what slowed the agent down: feeds the retrospective (§ 11.8)
  note?: string
}
```

Done: the file is accepted. Cross-checks, each listed as a problem when it fails: `prUrl` is the leaf's PR; `diffLines` equals the computed count; `findings` counts equal the findings files; every `question` linked by a findings entry exists; `lockfileChanges` equals what the script computes from the lockfile's diff (§ below); `sharedFilesTouched` lists every changed file that existed on the base and that the plan does not give to the leaf; every question shows what its leaf's kind asks for (§ 11.4), names only images registered for the leaf, and ties what it shows to options it has.

`pr-tree capture question <files or folder>` copies the images an agent shows with its questions to `captures/questions/` of the leaf's folder, beside those registered earlier: an image of a name registered already takes its place. The report names each by its file name.

Registering a report ends the agent's launch (§ 11.2) and creates its questions in `questions.json`.

**10. `ci`** — Read from the check runs of the PR's head commit, each with its conclusion. Done: every check succeeded (skipped and neutral count as success). Running: at least one is queued or in progress. Failed: at least one check has a failing conclusion (failure, timed out, action required, startup failure). **Cancelled**: no check failed and at least one was cancelled. GitHub reports "cancelled" as its own conclusion, and `gh pr checks --json bucket` as its own bucket (`cancel`, beside `pass`, `fail`, `pending`, `skipping`); it is only the plain text of `gh pr checks` that shows a cancelled job like a failed one (WF § 4.2 step 5, PR #2101). So no second call is needed to tell the two apart. A cancelled CI is an item for the orchestrator (`rerun-ci`), not a failure, and never enters the developer's queue. Proof shown: each check and its result.

Lockfile: the script diffs `settings.lockfile` between the leaf's base and head, and lists the version changes that concern a package other than the leaf's. For each such package, the jobs of `packages.<name>.ciJobs` must be among the green checks. When a package has no `ciJobs` in the settings, or a job is missing from the run, it is an item for the orchestrator (`lockfile-uncovered`) and a line in the panel. This replaces "check that the CI jobs covering that package ran green" (WF § 4.2 step 5) by a computation.

**11. `orchestrator-check`** — `pr-tree check <leaf>` prints what the orchestrator has to look at, computed by the script: the report's problems if any, each existing file the leaf changed (the risky diffs, with the command to read each), the lockfile changes, the open questions, the open threads without a question. The orchestrator then registers `check.json` with `pr-tree check <leaf> --file <path>`:

```ts
type Check = {
  head: string // the PR head it checked
  riskyDiffsRead: string[] // must equal the computed list of existing files changed
  drawingDepartures: "none" | { what: string; questionId: string }[] // ui leaves: a choice the design does not draw must be a question (WF § 6)
  note?: string
}
```

Done: the file is accepted and `head` is the PR's current head. A new commit on the PR sends the step back to `waiting`. A check accepted while a follow-up is at work on the leaf ends that launch (§ 28.14). Proof shown: "report and 2 risky diffs read · attested by the orchestrator".

**12. `developer-review`** — Done: the PR is no longer a draft, **and no commit reached it after it was last marked ready** (D18, D32). The developer reviews on GitHub and marks the PR "ready for review" when satisfied. A commit that arrives afterwards sends the step back to `yours`: what was reviewed is no longer what would be merged. How "afterwards" is told: the time of the last `ReadyForReviewEvent` of the PR's timeline is compared with the time of the last push to the leaf's branch, read from the repository's activity list (`GET /repos/{owner}/{repo}/activity?ref=<branch>`, whose entries carry `timestamp`, `before`, `after` and the type `push` or `force_push`). A commit's own date cannot be used: it is when the commit was written, not when it reached GitHub, and GitHub removed the field that gave the push time of a commit. When the activity list cannot be read, the app falls back on what it saw itself: the head commit it recorded when it first saw the PR ready. To review again, the developer converts the PR back to a draft and marks it ready once more; a follow-up launch does the conversion itself (§ 11.4), so that in the normal case the developer only ever marks ready. State `question`: a question of the leaf is open or answered but not applied (§ 11.4). State `yours`: steps 9 and 11 are done, no question is pending, no review comment or request for changes of the developer waits for the orchestrator (§ 28.12, § 28.13), and the PR is a draft. Agents are forbidden to mark a PR ready (fixed brief, § 10.2).

> Limit, logged as R2: agents open PRs with the developer's GitHub account, so GitHub cannot tell who marked the PR ready. The proof is "the PR is ready", attributed to the developer by rule.

**13. `merged`** — Done: the PR is merged. State `yours` (mergeable): the developer reviewed it (`developer-review` done), and nothing else is under way on the leaf: no agent at work, no question waiting, no review comment or request for changes of the developer waiting for the orchestrator (§ 28.12), no report waiting for the orchestrator's check at the PR's last commit, `ci` neither running, failed nor cancelled, every leaf it needs merged, and its base the leaf's own target branch (for a stacked leaf: its parent is merged and its PR was retargeted). The other steps before the review do not hold the merge: those not done are listed in the step's facts (`stepsNotDone`) and on the merge card, so that the developer merges knowing them (D70). A reviewed PR with nothing else under way whose last commit failed a check is the developer's move too, though not a merge: it cannot be merged as it is, so the step is not `yours`, and its facts say `isFailedCiTheDevelopersMove`. The leaf's status is then `ci-failed` (§ 13.2), and the developer asks for changes on the PR. A leaf it needs not merged, or its base, do not change that: its CI is about this PR alone. So a leaf that is not stacked and whose reviewed PR targets another branch than its own, its step `pr` failed, is `ci-failed` when its CI failed too. A draft is never the developer's to merge: GitHub merges no draft, and a `github.reviewedLabel` put on a draft signs the review without making the PR ready.

### 8.6 The integration PR's steps

A feature branch is a node with five steps. Its leaves hang under it.

| #   | Id              | Label                 | Who          | Proof                                                                                                        |
| --- | --------------- | --------------------- | ------------ | ------------------------------------------------------------------------------------------------------------ |
| 1   | `branch`        | Feature branch pushed | orchestrator | `git`: the remote branch exists. Created before the first agent of the branch is launched (WF § 4.2 step 2). |
| 2   | `leaves-merged` | Its leaves are merged | —            | `github`: every leaf targeting it is merged. Shows "3 / 5".                                                  |
| 3   | `pr`            | PR to main            | orchestrator | `github`: a PR from the feature branch to the main branch exists. Opened through the repo's PR procedure.    |
| 4   | `ci`            | PR checks             | CI           | as § 8.5 step 10                                                                                             |
| 5   | `merged`        | Merged                | developer    | `github`. `yours` when `ci` is done.                                                                         |

There is no review step: its leaves are already reviewed (WF § 4.2 step 2). Leaves that target the main branch directly have no integration node; they hang under a group row "To main".

### 8.7 Counting the lines of a leaf

`git diff --numstat -M <merge base of target and HEAD>..HEAD`, the **added** column only, summed over the files that match none of `lineCap.excluded`. A modified line shows there as one added line, so this counts "lines added or modified", as the briefs have always said (D21). Deleted lines do not count. Binary files count for 0. A renamed file counts only for what changed in it (`-M`).

Tests count, at a **weight** (D69): 200 lines of tests are not worth 200 lines of code. `lineCap.weights` is a list of `{ glob, weight }`, a weight from 0 to 1, with the globs of `excluded`. Each file's added lines are multiplied by the weight of the first glob that matches it; a file no glob matches counts 1, and an excluded file stays out. The weighted total, rounded to a whole number, is **the leaf's size**: the target, the limit, the three zones, the gate, the drift, the developer's queue, `pr-tree lines` and the report's `diffLines` all use it. Default: `**/*.test.*`, `**/*.spec.*`, `**/tests/**`, `**/__tests__/**`, `**/test/**` and `**/__mocks__/**` at 0.5; a repo that sets the list replaces the default (`[]` counts every line 1). Wherever a size is shown (`lines`, `status`, the report's summary, the page's proof line and the tooltip of the tree's Lines column), the raw count and the split by weight come with it: "335 weighted added or modified lines (445 raw, of which 223 at weight 0.5)"; on the page, « 335 lignes pondérées sur 300 (limite 400) · 445 brutes, dont 223 à 0,5 ». When every counted file weighs 1, only the count is shown. A size GitHub gives (D63) has no per-file split: it counts every line 1.

A plan estimates a leaf the same way (`estimateLines`, rule L3): the plan's brief says which files are left out and which are weighed, so that an estimate and a count can be compared.

What the count cannot see: lines **moved** inside a file or from one file to another, which are not hard to review and which the older plan leaves out of the size. Git reports them as added. The agent may declare them in its report (`movedLines`, attested), each counted at the weight of its file, as the size is; the page then shows both numbers, "274, of which 60 moved", and the three zones above apply to the count without the declared moves.

A size over the limit fails the `code` step, so the gate stays closed. When the developer accepts the size as it is, the orchestrator or the agent records it from the leaf's worktree, with the developer's own words: `pr-tree lines --accepted "<their words>"`. It is kept in `leaves/<leaf>/size-acceptance.json` (attested): the size compared with the limit at that moment (the declared moved lines taken off), `lineKind: "weighted"`, the words as they were given, the time and the commit. A later size is compared with the accepted one counted the same way: weighted for `lineKind: "weighted"`, raw (every line 1, the moved lines taken off) for a file without `lineKind`, written before the count had weights; the texts then say "raw lines". It is refused when the size is not over the limit, and a later one replaces it. While the size stays at or under the accepted one, the `code` step does not fail on it and the gate passes on size; once the leaf grows past it, the step fails again and the gate says how many lines the acceptance covered. The size is still a drift item `over-limit`, which then carries the developer's words: the page and `status` show it as accepted, not as a failure. The report repeats the words in `overLimitAcceptance`, and its check refuses a report whose words differ from those recorded, or that gives words when none were recorded.

### 8.8 States

One vocabulary for every step of every node.

| State            | Means                                    | Mark                  | Colour                     |
| ---------------- | ---------------------------------------- | --------------------- | -------------------------- |
| `done`           | The proof is there.                      | filled square, check  | `#15803d`                  |
| `running`        | Being done now.                          | outlined square, dot  | `#0369a1`                  |
| `waiting`        | Not yet, nothing wrong.                  | empty outlined square | `#64748b` (text `#5b6676`) |
| `question`       | A question for the developer blocks it.  | filled square, "?"    | `#7c3aed`                  |
| `yours`          | The developer's move.                    | filled square, arrow  | `#0f172a`                  |
| `cancelled`      | Cancelled with no failure; to run again. | outlined square, "↻"  | `#a16207`                  |
| `failed`         | The proof says no.                       | filled square, "!"    | `#dc2626` (text `#b91c1c`) |
| `not-applicable` | The step does not exist for this node.   | dash, no box          | `#5b6676`                  |

States differ by shape as well as colour (accessibility, § 16.8).

General rule for a step that its own rule (§ 8.5) leaves undecided:

- `running` when the leaf has a live launch (§ 11.2) and the step is the first applicable agent step that is not done, or has a start marker; for `ci`, when checks are in progress.
- `waiting` otherwise.

A later step done while an earlier one is not (the agent skipped a step) leaves the earlier one `waiting` and adds a drift item `step-out-of-order`. The gate (§ 8.9) is what prevents it.

### 8.9 The gate

`pr-tree gate` is run by the agent right before it opens the PR. It exits 0 only when steps 1 to 6 are done for the current HEAD (2 when applicable), and otherwise lists what is missing (exit code 3). A size over the limit leaves step 3 failed, unless the developer accepted a size at least as large (§ 8.7). The fixed brief says: no PR without a passing gate. This is the answer to "a step is only visible if the agent calls the CLI" (R1): an agent that skipped the recording cannot reach the PR step by the book.

The gate cannot stop an agent that ignores its brief. In that case the PR appears with earlier steps `waiting`, the drift item is raised, and the orchestrator's check lists it.

---

## 9. The plan

### 9.1 Flow

```
pr-tree plan init <story> [--jira <key>] [--specs <path>]…   # 1. script: reads the sources, writes plan-brief.md and an empty plan.json
#                                                              2. orchestrator: reads plan-brief.md and the code, fills plan.json
pr-tree plan render <story>                                   # 3. script: checks plan.json, writes the briefs, makes the Plan view available
pr-tree plan review <story>                                   # 4. a fresh agent reviews the plan; the orchestrator answers each finding; two rounds at most (§ 9.9)
#                                                              5. developer: corrections in the page (or pasted in the chat); the orchestrator applies them, then 3 again
pr-tree plan approve <story>                                  # 6. approval: stamp + plan.md (see § 9.6 for who triggers it)
```

Exit codes follow the two skills: 2 when an input is not usable (sources missing, settings invalid), 3 when `plan.json` breaks a rule; each lists every reason.

### 9.2 `plan.json`

```ts
type Plan = {
  story: { key: string; title: string }
  settings: {
    tool: string // a key of settings.tools (D17)
    lineTarget: number
    lineLimit: number
    handover: "draft-pr"
  }
  leaves: Leaf[]
  questions: PlanQuestion[] // what neither the sources nor the code decide
  developerDecisions: string[] // one sentence each; never rewritten by a model
  approval?: Approval // written by `plan approve` only
}

type Leaf = {
  id: string // "4.2"
  slug: string // "influxdb-leftovers": used in the branch and worktree names
  title: string // "Day header"
  ticket: string // the story's key or a sub-task's key
  kind: "contract" | "logic" | "ui"
  package: string // a key of settings.packages
  lane: string // "Week view"
  purpose: string // one sentence: the one clear purpose of the leaf
  owns: { path: string; change: "create" | "modify" }[]
  needs: string[] // ids of leaves
  stackedOn?: string // id of the one leaf whose open PR it is stacked on (§ 9.5, S1)
  estimateLines: number
  wave: number // the proposed wave, 1-based
  doneWhen: string // the Jira done-when, or the plan's own; one point per line, drawn as a list in the page
  tests: string[] // tests expected
  context: string // the domain in a few lines, and the traps (WF § 5, "Context")
  sourceToCopy?: {
    // an unmerged branch or old draft (WF § 5)
    ref: string
    leaveOut: string[]
    knownDefects: { defect: string; fix: string }[]
  }
  decided: string[] // choices made on purpose, not to be reopened by a review finding
  regressionProof: boolean // it changes a shared component: before / after captures with a pixel diff
  uses: string[] // exclusive resources of the settings this leaf needs (the e2e stack, the local test databases)
  specs?: {
    // ui leaves only
    file: string // path of the approved specs file, for reading; never linked in a PR
    components: string[] // the sections of it this leaf implements
    designLinks: string[] // e.g. Figma node links
  }
  decidedBy?: "developer" // the entry is a correction the developer gave; no model changes it afterwards
}

type PlanQuestion = {
  id: string
  about: string[] // leaf ids
  text: string
  options: string[] // 2 to 4
  answer?: number // set by a developer's correction
}

type Approval = {
  at: string // date
  hash: string // of everything in plan.json except approval
  via: "page" | "chat"
  authorization: string // the developer's authorization, word for word (§ 9.6)
  fingerprint: {
    gitCommit: string
    jira: { key: string; updated: string }[]
    specs: { file: string; sha256: string }[]
  }
}
```

What the model does not write: `decidedBy`, `developerDecisions`, `answer`, `approval`.

### 9.3 Inputs

At least one of:

- **A Jira ticket** (`--jira NC-1499`). The script reads the issue and its sub-tasks through Jira's REST API (`settings.jira.baseUrl`, `JIRA_EMAIL`, `JIRA_TOKEN`) and writes `sources/jira.json`: key, type, summary, description as text, status, `updated`, parent, sub-tasks. A sub-task key is accepted: the script climbs to its parent story and plans the story, marking the given sub-task as the scope (the other sub-tasks' leaves are not proposed).
- **An approved specs file** (`--specs <path>`), as many times as needed. Each is copied to `sources/specs/`. The script accepts a file only if it carries an approval line; for a `specs.md` written by `figma-component-specs`, that is its line "Approved by the developer on …". A draft is refused (exit code 2). There is **no import of the two skills' code** (D2): the dependency is the file's format, stated here, not a function call.

Without Jira, `<story>` is a slug and the tickets of the leaves are the slug.

`plan-brief.md` is what the orchestrator reads. It holds: the story and each sub-task as read; each specs file's list of components with their verdict (to create, to adapt) and their file; the repo's packages; the rules of § 9.5 in short; the developer's preferences that become the plan's settings; the plans that already exist (`index.md`).

`pr-tree plan refresh <story>` reads the sources again. When a source changed since the approval (a ticket's `updated`, a specs file's hash), the Plan view says so in the fingerprint; it does not cancel the approval by itself, since a comment added in Jira changes `updated`.

### 9.4 Target branches

Computed by the script from the leaves' tickets, never written by the model:

| Case                                                                                        | Target of each leaf       | Integration PR                        |
| ------------------------------------------------------------------------------------------- | ------------------------- | ------------------------------------- |
| A sub-task has two leaves or more                                                           | `feature/<sub-task>`      | one per such sub-task                 |
| Every sub-task of the story has a single leaf                                               | `feature/<story>` for all | one for the story (WF § 4.2, NC-1394) |
| A leaf's ticket is the story itself, and the story has no feature branch by the rules above | the main branch           | none                                  |

Mixed case (some sub-tasks with several leaves, some with one): a sub-task with a single leaf targets the main branch. A branch per single-leaf sub-task would mean two PRs per leaf (WF § 4.2).

A leaf that needs another sub-task's code waits for that feature branch to reach the main branch: `needs` across two feature branches is satisfied only when the needed leaf's integration PR is merged (rule N3 below).

### 9.5 What `plan render` checks

Every problem is listed with its rule id. A problem blocks the approval.

| Id  | Rule                                                                                                                                                                                                                                                                                                                                                                           |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| L1  | Leaf ids are unique and match `[0-9]+(\.[0-9]+)*`. Slugs are unique and match `[a-z0-9]+(-[a-z0-9]+)*`.                                                                                                                                                                                                                                                                        |
| L2  | Each leaf has a `purpose` of one sentence, a `package` of the settings, a `ticket` of the sources.                                                                                                                                                                                                                                                                             |
| L3  | `estimateLines` ≤ `settings.lineTarget`, counted as § 8.7 counts (weighted). Over it, the leaf must be split. The limit is for what happens while coding, never for a plan.                                                                                                                                                                                                    |
| L4  | A `ui` leaf has `specs`, whose `file` is one of `sources/specs/`, and whose `components` are sections of it (WF § 2).                                                                                                                                                                                                                                                          |
| L5  | `tests` is not empty, except for a `contract` leaf.                                                                                                                                                                                                                                                                                                                            |
| F1  | No path is created by two leaves (WF § 4.1 step 2).                                                                                                                                                                                                                                                                                                                            |
| F2  | No path is in `owns` of two leaves of the same wave, nor of two leaves with no `needs` path between them.                                                                                                                                                                                                                                                                      |
| F3  | A `modify` path exists at the fingerprint's commit, or is created by a leaf that this one needs. A `create` path does not exist.                                                                                                                                                                                                                                               |
| N1  | `needs` names existing leaves and has no cycle.                                                                                                                                                                                                                                                                                                                                |
| N2  | When the plan has `contract` leaves, every other leaf needs one of them, directly or not; a contract leaf is alone in its wave (WF § 4.1 step 1).                                                                                                                                                                                                                              |
| N3  | A leaf's wave is after the wave of each leaf it needs. Across two feature branches, the needed leaf's integration PR is counted as one more wave.                                                                                                                                                                                                                              |
| S1  | Stacking. By default a leaf's needs must be merged before it is launched. A leaf may set `stackedOn` to **one** leaf it needs: it is then launched from that leaf's branch while its PR is open. No leaf may be stacked on a stacked leaf: **one level only** (WF § 9, last open point; D22). A leaf that needs two leaves whose PRs would both be open is a problem (WF § 7). |
| X1  | No two leaves of the same wave use the same exclusive resource (`uses`).                                                                                                                                                                                                                                                                                                       |
| T1  | `settings.tool` is a key of `settings.tools`, and every step of the catalog has a name or a prompt for it (§ 7.2).                                                                                                                                                                                                                                                             |
| Q1  | No `PlanQuestion` is without `answer`.                                                                                                                                                                                                                                                                                                                                         |
| V1  | When `settings.planReview` is `required`: a review exists for the plan as it stands, and each of its findings has the orchestrator's response (§ 9.9).                                                                                                                                                                                                                         |
| K1  | An entry with `decidedBy: "developer"` equals what was stored for it at the last render.                                                                                                                                                                                                                                                                                       |
| K2  | A leaf that was launched keeps its `id`, `ticket`, `owns`, `needs`, `kind` and `package` (§ 9.8).                                                                                                                                                                                                                                                                              |

Warnings, shown but not blocking: a leaf estimated under 20 lines that is not a contract (maybe merge it with another); a lane with a single leaf; a `modify` on a file outside the leaf's package.

### 9.6 Approval

Refused while any rule of § 9.5 is broken, and when `plan.json` changed since the last render.

Two ways, one stamp:

1. **In the page** (the normal way, with the server): the developer presses "Approve the plan". A dialog shows the authorization sentence, which the developer must tick:
   > "For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves. Nothing else: no merge, no edit of Jira, no Figma comment."
   > The server writes an inbox item `plan-approved` carrying the sentence. The orchestrator, on reading it, runs `pr-tree plan approve <story> --inbox <item>`.
2. **In the chat** (without the server): the developer says they approve and gives the authorization in their own message. The orchestrator runs `pr-tree plan approve <story> --via chat --authorization "<the developer's words>"`.

In both cases the stamp is written by the CLI, and `authorization` holds the developer's words. Briefs quote them (§ 10.2). This keeps the workflow's rule that the authorization is explicit and never assumed (WF § 2), and that a subagent's message is not the developer's approval (WF § 6).

D23, confirmed by the developer: both ways are kept. The page's button is a departure from the two skills, where approval is always said in the chat; it is consistent with the rest of this app, where the page already carries the developer's answers.

### 9.7 `plan.md`

Written at approval, in English, for briefs and later steps. Sections: a header (story, approval date, fingerprint, the plan's settings, the authorization), the developer's decisions, then one section per target branch with its leaves, each with every field of § 9.2 in prose and tables. It ends with the waves as proposed.

### 9.8 Changing an approved plan

Reality diverges: a leaf turns out too big, a question's answer adds a leaf. The orchestrator edits `plan.json`; the plan is a draft again; the developer approves again.

- While the plan is a draft, **no new agent may be launched** (`pr-tree launch` refuses). Agents already running continue: their brief was frozen at launch.
- A leaf that was launched is **locked**: its `id`, `ticket`, `owns`, `needs`, `kind` and `package` cannot change (rule `K2`). Splitting it means adding a new leaf for the remainder.
- The Plan view shows what changed since the last approval, leaf by leaf.
- The authorization is asked again: it was given "for this plan", and the plan changed.

### 9.9 Review of the plan by a fresh agent

Before the developer reads the plan, an agent that did not write it reads it (D41). Its worth is that it is **not anchored on the orchestrator's reasoning**: it receives the plan and its sources, not the conversation that produced them. It costs one agent run on a few files, and it is paid before any leaf is written, where a wrong cut is cheapest to fix.

**What it reads.** `pr-tree plan review <story>` writes `plan-review-brief.md` and prints its path: the sources (`sources/`), `plan.json`, the briefs as rendered, the rules of § 9.5, and what to look for. Nothing else: no summary by the orchestrator, no earlier answer.

**What it looks for** (from the older plan, step 7):

- a specification that is missing or can be read two ways: a leaf whose `purpose`, `doneWhen` or `tests` would leave an agent guessing;
- something more complicated than the need asks for;
- existing code the plan forgot, that a leaf should reuse instead of writing;
- a leaf too big, or two leaves that will fight over a file the plan did not name;
- a `needs` that is missing or one that is not needed and delays a wave.

**What it writes.** One file, registered with `pr-tree plan review <story> --file <path>`:

```ts
type PlanReview = {
  round: 1 | 2
  planHash: string // the plan it read
  findings: {
    id: string // "f1"
    about: string[] // leaf ids; empty for the plan as a whole
    kind:
      | "missing-spec"
      | "ambiguous"
      | "too-complex"
      | "existing-code-forgotten"
      | "too-big"
      | "dependency"
      | "other"
    text: string // what is wrong, readable alone
    suggestion: string // what to change
    evidence?: string // a path, a signature, a line of a source
  }[]
}
```

An empty list is a valid review. The checker refuses a finding about a leaf that does not exist, or one without a suggestion.

**What the orchestrator does.** For each finding, one of:

- `pr-tree plan respond <finding> --accept`: it then changes `plan.json` accordingly and renders again;
- `pr-tree plan respond <finding> --dispute "<reason>"`: it keeps the plan and says why in one or two sentences.

**Rounds.** When round 1 has disputed findings, the reviewer is asked once more: `pr-tree plan review <story> --round 2` writes a brief with the changed plan, the disputed findings and the orchestrator's reasons, and asks, for each, "do you maintain it?". Round 2 may also raise findings about what round 1's changes introduced. **Two rounds at most.** Every finding still disputed after round 2 becomes a `PlanQuestion` for the developer, with two options in the parties' own words (the reviewer's suggestion, the orchestrator's reason), neither marked as recommended. Rule Q1 then holds the approval until the developer picks.

**Staleness.** A review counts for rule V1 when its `planHash` is the current plan's, or when every change since is the application of an accepted finding or of a developer's correction. Any other edit of `plan.json` after the review makes it stale, and the Plan view says "the plan changed after its review".

**Level of proof.** Attested: a model wrote it. The page says so, as for the other attested files (P10).

**Who the reviewer is.** An agent of the plan's tool, started by the orchestrator with the review brief as its only context, on the adapter's default agent model. It writes nothing but its review file and touches no branch.

**Setting.** `settings.planReview`: `required` (default; rule V1), `optional` (shown when done, never blocking), `off`.

---

## 10. The agent brief

### 10.1 What it is made of

`briefs/<leaf>.md` is written by a script from three sources. No model writes a brief freehand: the PR step and the rules were rewritten wrongly when they were (WF § 7, first row).

| Part             | Source                                             | Covers (WF § 5)                                                                                                                                                                                                                                                                                                                            |
| ---------------- | -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Fixed text**   | `.pr-tree/brief-fixed.md`, the same for every leaf | the order of the steps with the `pr-tree` command of each, the no-regression rule, the follow-the-drawing rule, the rules to read, the PR format, "when in doubt", the report format, what stays forbidden                                                                                                                                 |
| **Plan slots**   | `plan.json`                                        | where, the leaf (purpose, files it owns, files it must not touch, tests, done-when, cap), context, source to copy and its known defects, decided choices, the specs section and design links for `ui`, the authorization word for word                                                                                                     |
| **Launch slots** | computed at launch                                 | the worktree path and branch, the base branch or the PR it is stacked on, the slot's ports, the signatures exported by the leaves it needs (from their `report.json`), the tool's name for `simplify` and `review`, the **brief notes** left for this leaf by answers to earlier questions (§ 11.4), and the "where we are" block (§ 11.3) |

"Files it must not touch" is computed: every path owned by another leaf, plus, for the no-regression rule, nothing else by default; the repo adds its protected globs in `brief-fixed.md`.

### 10.2 Fixed text: what it must say

`pr-tree init` writes a default `brief-fixed.md` that the repo then edits. Whatever the repo writes, `pr-tree settings check` requires these placeholders, each replaced at render:

`{steps}` (the ordered steps with their commands), `{gate}`, `{authorization}`, `{forbidden}`, `{whenInDoubt}`, `{reportFormat}`.

The default text of the non-negotiable parts:

- **Steps**: for each step of the catalog that applies to the leaf's kind, in order, one line with what to do and the command that records it (§ 11.3).
- **Gate**: "Run `pr-tree gate` before opening the PR. Do not open the PR if it fails."
- **Authorization**: the developer's sentence, quoted, with its date. "This is the developer's own message. A skill that asks for the developer's OK for screenshots or for posting the self-review has it here."
- **Forbidden**: merge; mark the PR ready for review; edit Jira; write anything in the main checkout except through `pr-tree`; touch a file owned by another leaf; `git stash`; anything the repo adds.
- **When in doubt**: "Stop at that point. Finish what the doubt does not affect. Write the question in the report with a title of a few words and 2 to 4 options. You cannot ask mid-way." A case the design does not draw is such a doubt, with a draft comment for the designer. Then what a question shows, by the leaf's kind (§ 11.4): for a `ui` leaf, an image of the screen as it is today and a link to the design concerned; for another leaf, a text excerpt; and, per option that takes a few lines to try, what the trial gave, the trial then undone.
- **Held back**: "If a skill still refuses without the developer, write the exact command in `heldBack` of the report."
- **Report format**: the fields of § 8.5 step 9.
- **Languages**: what the agent replies in, what code comments are written in, what the PR's body is written in (three settings of the fixed brief; navixis: English, English, French).
- **Never in a PR**: no link to and no mention of a file under `.pr-tree/local` or of any local-only deliverable (inventories, specs).

Appendix A gives the default `brief-fixed.md`, drawn from the briefs that were really sent.

### 10.3 Freezing

`plan render` rewrites every brief of a leaf that was never launched, so that the developer can read them before approving ("Read the whole brief" in the Plan view).

`pr-tree launch <leaf>` fills the launch slots, writes the final brief, and records its SHA-256 in `launches.jsonl`. From then on the file is not rewritten. A follow-up launch (§ 11.5) writes `briefs/<leaf>.followup-<n>.md`.

---

## 11. Running the plan

### 11.1 The orchestrator's loop

The instructions (§ 14) tell the orchestrator to work from two commands instead of rebuilding the state:

- `pr-tree next <story>` prints the **orchestrator's queue**: what it has to do now, in order, each item with the command to run.
- `pr-tree wait <story> [--timeout <seconds>]` blocks until something changes that concerns the orchestrator, prints the events, and exits. On timeout it exits 0 with no event. The orchestrator runs it again. This is how the page reaches a session that cannot be written to (D14).

Items of the orchestrator's queue, by priority:

| Item                    | Raised when                                                                                             | What the orchestrator does                                                                                                    |
| ----------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `apply-correction`      | A plan correction is in the inbox                                                                       | applies it to `plan.json`, renders                                                                                            |
| `review-plan`           | The plan renders with no broken rule but V1                                                             | `pr-tree plan review`, starts the reviewing agent                                                                             |
| `respond-review`        | A review is accepted and a finding has no response                                                      | `pr-tree plan respond` for each                                                                                               |
| `approve-plan`          | A `plan-approved` item is in the inbox                                                                  | `pr-tree plan approve`                                                                                                        |
| `apply-answer`          | A question is answered and not applied                                                                  | § 11.4                                                                                                                        |
| `review-comment`        | The developer submitted review comments on a leaf's open PR that are not handled yet (§ 28.12, § 28.14) | one item per PR: answers in the threads, one follow-up for the changes (§ 28.14)                                              |
| `check-report`          | A report is accepted and `orchestrator-check` is not done                                               | `pr-tree check <leaf>`                                                                                                        |
| `run-held-back`         | A report has `heldBack` commands                                                                        | runs each, then records it                                                                                                    |
| `rerun-ci`              | A leaf's CI is `cancelled`                                                                              | `gh run rerun <run>`                                                                                                          |
| `lockfile-uncovered`    | § 8.5 step 10                                                                                           | checks the jobs by hand, records the result in `check.json`'s note                                                            |
| `unlinked-thread`       | § 8.5 step 7                                                                                            | reads the thread; resolves it or turns it into a question                                                                     |
| `launch`                | A wave was picked and a slot is free                                                                    | § 11.2                                                                                                                        |
| `offer-wave`            | A slot is free, no wave is picked, and leaves are launchable                                            | asks the developer, or waits for the page's pick                                                                              |
| `open-integration-pr`   | Every leaf of a feature branch is merged and it has no PR                                               | opens it through the settings' `openPr`, as a draft (§ 29.7)                                                                  |
| `integration-ci-failed` | A check of an open integration PR's last commit failed                                                  | reads the failed run and tells the developer; a defect is a new leaf (§ 29.7)                                                 |
| `integration-conflicts` | GitHub says an open integration PR conflicts with the main branch                                       | tells the developer; merges the main branch into the feature branch on their word (§ 29.7)                                    |
| `sync-jira`             | A ticket's Jira status is behind the computed one                                                       | `pr-tree jira sync` (§ 11.6)                                                                                                  |
| `cleanup`               | A leaf is merged and its worktree or local branch still exists                                          | `pr-tree cleanup <leaf>` (§ 11.7), which refuses while processes run from the worktree: stopping them is the developer's call |
| `retrospective`         | Every leaf is merged and no retrospective was written                                                   | `pr-tree retrospective <story>` (§ 11.8)                                                                                      |
| `stalled`               | A live launch shows no commit and no run for 20 minutes                                                 | looks at the agent; ends the launch if it died                                                                                |
| `retarget`              | The PR a stacked leaf is based on is merged, and the stacked PR's base is not the target branch yet     | retargets it (`gh pr edit --base`)                                                                                            |
| `update-stacked`        | Commits reached a PR that another leaf is stacked on                                                    | brings the stacked branch up to date, by resuming its agent or by itself                                                      |

### 11.2 Launching a wave

A leaf is **launchable** when the plan is approved, it was never launched, and each leaf it needs is merged into a branch its own target contains — or is the open PR it is stacked on (S1).

1. The developer picks the leaves (page: `wave-picked` in the inbox; or chat). The pick may differ from the proposed wave; the pick is what counts (WF § 4.2 step 1). The script refuses a pick larger than the free slots or holding a leaf that is not launchable.
2. For each feature branch that does not exist yet: `pr-tree branch <ticket>` runs `git push origin origin/<main>:refs/heads/feature/<ticket>` then `git fetch origin feature/<ticket>` (WF § 4.2 step 2).
3. For each leaf: `pr-tree launch <leaf>` creates the worktree and the branch (`git worktree add <worktree> -b <branch> origin/<base>`), assigns a free slot, writes the final brief, appends to `launches.jsonl`, and prints the brief's path.
4. The orchestrator launches the agents the way the plan's tool does it (adapter), all at once, each with its brief as only context.
5. `pr-tree jira sync`.

`pr-tree launch` refuses a leaf whose `uses` names an exclusive resource that a live launch already holds. Before it refuses a leaf because a leaf it needs is not merged, and before `inbox add --type wave-picked` refuses a pick for the same reason, the command asks GitHub at once for the PR of each such needed leaf: a merge is younger than the last poll for up to `github.pollSeconds` (D73, § 28.15). After starting an agent, the orchestrator records the tool's own reference to it, `pr-tree launch <leaf> --agent <ref>`, which is what a follow-up resumes. When the tool reports what an agent cost (Claude Code gives tokens, tool uses and duration when a background agent stops), the orchestrator records it: `pr-tree launch <leaf> --usage tokens=120302,seconds=346`. The panel shows it; the retrospective sums it.

A **launch is live** from its line in `launches.jsonl` until a report is accepted for it, the orchestrator's check of a follow-up's work is accepted (§ 28.14), or the orchestrator ends it: `pr-tree launch <leaf> --end "<reason>"`. Live launches count against the developer's `agentsAtATime` (D89). Catch-up work waits for a free slot (WF § 6).

### 11.3 What an agent does, with the command that records each step

| #   | Step              | The agent                                                                                                                                                                                                                                                                                  | Records it with                                                                         |
| --- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| 1   | `setup`           | nothing by hand                                                                                                                                                                                                                                                                            | `pr-tree run setup`                                                                     |
| 2   | `captures-before` | takes the "before" captures of the existing stories, before editing any file                                                                                                                                                                                                               | `pr-tree capture before <folder>`                                                       |
| 3   | `code`            | writes code and tests, commits per task                                                                                                                                                                                                                                                    | nothing: git is read. `pr-tree lines` prints the count against the target and the limit |
| 4   | `checks`          | nothing by hand                                                                                                                                                                                                                                                                            | `pr-tree run checks`                                                                    |
| 5   | `simplify`        | runs the tool's simplify on the worktree diff; one commit per kept finding                                                                                                                                                                                                                 | `pr-tree step simplify start`, then `pr-tree findings simplify <file>`                  |
| 6   | `review`          | runs the tool's review with the worktree diff as explicit target; same                                                                                                                                                                                                                     | `pr-tree step review start`, then `pr-tree findings review <file>`                      |
| —   | —                 | runs the checks again if it committed since                                                                                                                                                                                                                                                | `pr-tree run checks`, then `pr-tree gate`                                               |
| 7   | `pr`              | runs `pr-tree pr-context` and pastes its block at the top of the PR's description; opens the draft PR through the repo's PR procedure; posts the self-review; fixes valid findings (one commit each); replies in and resolves each thread; leaves open only a thread that holds a question | nothing: GitHub is read                                                                 |
| 8   | `captures-pr`     | adds the captures to the PR's description                                                                                                                                                                                                                                                  | nothing: GitHub is read                                                                 |
| 9   | `report`          | writes the report; registers first the images its questions show                                                                                                                                                                                                                           | `pr-tree capture question <images>`, then `pr-tree report <file>`                       |

**The "where we are" block** (D36). `pr-tree pr-context` prints, for the current leaf, what a reviewer needs before reading the diff, computed from the plan and the state: the ticket and its link; the leaf's place ("leaf 3 of 8 of NC-1499, lane Week view"); what the leaves it needs brought, one line each, from their purpose and their exported names; what comes after it; and, for a stacked PR, "stacked on #2101: its diff shows only this leaf; it will be retargeted to `feature/NC-1394` once #2101 is merged". The agent pastes it as is. It is written in the PR body's language.

### 11.4 Questions

A question has one life, kept in `questions.json`:

```ts
type Question = {
  id: string // "<leaf>/q1", or "plan/<id>" for a plan question
  leaf: string | null
  text: string
  title?: string // a few words that name what is to decide
  options: string[]
  context?: string
  thread?: string
  designerDraft?: string
  links?: { label: string; url: string; kind?: "design" }[]
  excerpts?: { label: string; text: string; option?: number }[]
  images?: { label: string; file: string; option?: number }[]
  status: "open" | "answered" | "applied"
  answer?: {
    option: number | null
    words?: string
    at: string
    via: "page" | "chat"
  } // the developer's choice, or their own words
  applied?: {
    at: string
    how:
      | "commit"
      | "no-change"
      | "new-leaf"
      | "designer-asked"
      | "brief-note"
      | "asked-back"
    ref?: string
  }
}
```

1. **Open**: created when a report is accepted. Enters the developer's queue as "Answer".
2. **Answered**: the developer picks an option in the page, or writes their own words. The server writes an inbox item; `pr-tree wait` returns it; the orchestrator runs `pr-tree question answer` if the answer came through the chat instead. The developer's words are stored as given (P5).
3. **Applied**: the orchestrator acts on it, then records how: `pr-tree question apply <id> --how commit --ref <sha>`. It also replies in and resolves the PR thread.

How an answer is applied: the agent that owned the leaf has finished, so the work goes to a **follow-up**: `pr-tree launch <leaf> --follow-up`. When the plan's tool can **resume a finished agent**, the adapter does that (D34): the agent keeps its context, which a new agent would have to rebuild at full price (WF § 8). Otherwise a new agent gets a short brief: the question, the answer, the files concerned, the same rules. Either way it takes a slot. When the leaf's PR is already ready, the launch first converts it back to a draft, so that the review is asked again once the follow-up's work is checked (D32, § 28.14). For a change of a few lines in files the leaf owns, the orchestrator may do it itself (D43): the rule "never write a leaf's code while an agent owns it" (WF § 3) no longer applies once the agent has reported. Either way the checks run again on the new HEAD, and `orchestrator-check` goes back to `waiting`.

An answer that concerns **a later leaf** rather than the one that asked (NC-1434's question about the command of NC-1437) is applied with `brief-note`: `pr-tree question apply <id> --how brief-note --leaf <id>` stores the question and the developer's answer for that leaf, and its brief carries them at launch. The plan is not changed, so its approval stands.

A question answered "ask the designer" is applied with `designer-asked`: the orchestrator gives the developer the draft comment to post; the leaf's `developer-review` stays in `question` state until a second answer comes. The app does not post to the design tool.

An answer that picks no option and asks the orchestrator something is replied to where the developer wrote, then applied with `asked-back`: the question is open again, for the option they pick (§ 29.7).

**What a question shows.** The developer decides from the page, without leaving it nor asking back, so a question comes with what it is about, in three lists the report gives (§ 8.5 step 9) and `questions.json` keeps: `links` (a label and a web address), `excerpts` (a label and a text shown as it is: code, a route's answer, the output of a test or of a command) and `images` (a label and the name of an image registered with `pr-tree capture question`, which copies it into the leaf's folder, where it outlives the worktree). An excerpt or an image with `option` illustrates that option; without, it describes the situation. `pr-tree report` refuses a report whose question lacks what its leaf's kind asks for, and says what to add:

- **a `ui` leaf**, which has a screen: at least one image that describes the situation, the screen as it is today, and at least one link with `kind: "design"`, the design the question is about;
- **any other leaf**: at least one excerpt that describes the situation, the agent's pick: the code concerned, a route's answer before and after, the output of a test or of a command.

Other links (a code line, a PR thread, a ticket) are optional everywhere. What illustrates an option is never required: the brief asks for it when the option takes a few lines to try (§ 10.2). The agent tries it on its branch, attaches an image of the screen it gives, or an excerpt for a leaf without a screen, then undoes the trial: none of it stays in its commits. A question kept without any of these lists is read and shown as it is.

### 11.5 Reviews and merges

- When `developer-review` is `yours`, the page's item links to the PR. The developer reviews on GitHub.
  - Satisfied: they mark the PR ready. The step is done.
  - Not satisfied: they comment on GitHub. The app sees new open threads on a draft PR that the developer commented in; it shows the count in the leaf's panel and raises nothing by itself. The developer tells the orchestrator in the chat, or uses "Ask for changes" in the page, which writes an inbox item `changes-requested` with their words; the orchestrator launches a follow-up agent.
- When `merged` is `yours`, the item links to the PR. The developer merges. The app sees it at the next poll: no "the PRs are merged" message is needed, and the orchestrator does not verify by hand (WF § 4.2 step 6 becomes automatic).

### 11.6 Jira

Statuses follow progress without asking (WF § 4.4). The computed status of a ticket:

- `started` when its first leaf has a launch;
- `inReview` when every leaf of the ticket has an open or merged PR.

`pr-tree jira sync <story>` moves each ticket whose Jira status is behind, with the transition that `settings.jira.statuses` names for its issue type (a name or an id: on NC-1394 the story needed the transition "In Progress" where the sub-tasks took "En cours"). It never moves a ticket backwards, never edits a description or a comment, and prints what it did. It is run by the orchestrator (item `sync-jira`), **not by the server**: the server never writes outside `.pr-tree/local` (D24).

Without `settings.jira`, the command does nothing and the item is never raised.

### 11.7 Cleaning up

`pr-tree cleanup <leaf>` removes the worktree and the local branch of a merged leaf, after checking that the PR is merged and the worktree has no uncommitted change (otherwise it refuses and says why). It removes nothing while a process runs from the worktree (its working directory is inside it, or its command line names it): it lists them, and ends them first only with `--stop-processes` (D74, § 28.15). It does not delete remote branches: the repo's GitHub setting does. It keeps the leaf's folder in the plan folder: the proofs stay readable. This answers WF § 9, fourth open point.

### 11.8 The retrospective

Ideas for improving the workflow are collected while the story runs and shown **once, at its end**, never as questions mid-work (the developer's rule of 2026-11-27).

- The orchestrator notes an idea with its evidence: `pr-tree note "<idea>" [--leaf <id>]`.
- `pr-tree retrospective <story>` writes `retrospective.md` from what the plan folder already holds: per leaf, the estimate against the real size, the tokens and the duration, the findings kept and skipped, the questions and how long each waited, the drift items, the agent's `briefProblems`; then the orchestrator's notes. It is offered as an orchestrator item once every leaf is merged.

---

## 12. The server and the inbox

### 12.1 The server

`pr-tree serve [--port <n>] [--new-token] [--open]`, run by the developer from the main checkout. One server per clone; it serves every plan of `.pr-tree/local/plans`.

- Binds `127.0.0.1` only. Port from `--port`, else `settings.server.port`, else the first free port above it.
- Writes `.pr-tree/local/server.json` (`port`, `pid`, `token`, `startedAt`) and keeps it on exit: the next start takes its token again, so the address stays the same from one start to the next (D75). `--new-token` draws another one. A second `serve` that finds a live pid prints the running server's URL and exits.
- Prints the URL to open: `http://127.0.0.1:<port>/?t=<token>`. `--open` opens it in the default browser.
- Holds no state of its own: everything it shows is computed from the plan folders, git and GitHub (§ 13). Killing it loses nothing.
- Runs no model, launches no agent, and never writes outside `.pr-tree/local` (D24).

### 12.2 Endpoints

All under the token (§ 12.5).

| Method and path                                           | Answer                                                                                                         |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `GET /`                                                   | the page                                                                                                       |
| `GET /api/plans`                                          | the list of plans: story, title, plan status, counts, last change                                              |
| `GET /api/plans/<story>/state`                            | the computed state (§ 13.1)                                                                                    |
| `GET /api/plans/<story>/events`                           | a server-sent event stream: one `state` event each time the state's hash changes, and a `heartbeat` every 15 s |
| `GET /api/plans/<story>/plan`                             | `plan.json`, the problems of § 9.5, and the diff against the last approved version                             |
| `GET /api/plans/<story>/briefs/<leaf>`                    | the brief as text                                                                                              |
| `GET /api/plans/<story>/captures/<leaf>/<file>`           | a registered "before" capture                                                                                  |
| `GET /api/plans/<story>/captures/<leaf>/questions/<file>` | an image registered for the leaf's questions (§ 11.4)                                                          |
| `POST /api/plans/<story>/inbox`                           | writes one or several inbox items (§ 12.3); answers with their ids                                             |
| `GET /api/settings`                                       | the repo's settings and the developer's preferences, read-only, without anything from the environment          |

### 12.3 Inbox items

One file per item, `inbox/<UTC time>-<type>-<random>.json`. Written by the server from a `POST`, or by `pr-tree inbox add` (chat fallback). Never edited afterwards, except for `consumedAt`.

```ts
type InboxItem = {
  id: string
  at: string
  via: "page" | "chat"
  consumedAt?: string
} & (
  | { type: "plan-correction"; leaf?: string; words: string } // free words about a leaf or the plan
  | {
      type: "plan-setting"
      setting: "tool" | "lineTarget" | "lineLimit"
      value: string | number
    }
  | {
      type: "plan-answer"
      question: string
      option: number | null
      words?: string
    }
  | { type: "plan-approved"; authorization: string; planHash: string } // the hash the page showed when approving
  | { type: "wave-picked"; leaves: string[] }
  | { type: "answer"; question: string; option: number | null; words?: string }
  | { type: "changes-requested"; leaf: string; words: string }
)
```

The server validates each item against the current state before writing it, and refuses with a readable reason otherwise: an answer to a question that is not open; a pick that exceeds the free slots or names a leaf that is not launchable; an approval while a rule is broken or with a `planHash` that is no longer the plan's.

An item is consumed by the command that acts on it (`plan approve --inbox`, `question apply`, `launch`), or by `pr-tree inbox done <id>`. An item that is not consumed keeps the matching entry in the orchestrator's queue.

Two exceptions are applied by the server itself, without waiting for the orchestrator, because they are the developer's facts and need no judgement: `answer` and `plan-answer` set the question's status to `answered` at once, so that the page shows "answer sent" immediately. Everything else changes only when the orchestrator acts.

### 12.4 Without the server

`pr-tree snapshot <story>` writes `plans/<story>/snapshot.html`: the same page as one self-contained file with the state embedded, as the two skills write theirs. It is not live. Its bottom bar does not send: it writes a text to paste in the chat, one line per item, which the orchestrator turns into `pr-tree inbox add` calls. This is the fallback named by D14, and the only mode for a developer who does not want a server.

### 12.5 Security

The server exposes a repo's state and accepts writes, on a developer's machine.

- Every request must carry the token of `server.json`: in the query for `GET /`, then in a header for `/api`. The address of an image (`…/captures/…`) may carry it in the query instead, as the page's does: the page shows an image in an `<img>` and opens it in a tab of its own, and neither can send a header. The token is random, drawn at the first start and kept in `server.json` for the next ones (D75): it lasts until that file is deleted or `pr-tree serve --new-token` replaces it. Its purpose is unchanged: it keeps the other web pages open in the developer's browser from reading the plans or writing to the inbox, since they cannot read `server.json`. It protects from nothing that runs on the machine with the developer's account, which can read the file. What a longer life costs: an address that leaked (a screen shared, a history synced) stays valid until a new token is drawn.
- Requests whose `Host` is not `127.0.0.1:<port>` or `localhost:<port>` are refused (DNS rebinding). `POST` requests whose `Origin` is not the server's own are refused.
- No request value ever reaches a shell. Leaf ids and story keys are matched against their patterns before being used in a path. Bodies are size-limited (64 kB) and validated against § 12.3.
- The server serves files only from the plan folder, by the routes of § 12.2.
- Tokens and credentials of the environment are never sent to the page.

### 12.6 Refreshing

| Source                | How                                                                                                                                                                                                                                                                                                                                                                                                                                       | When                                                                                           |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Plan folder           | file watching, with a re-scan every 5 s as a safety net                                                                                                                                                                                                                                                                                                                                                                                   | always                                                                                         |
| Local git             | re-read of the refs of the plan's branches, every 5 s                                                                                                                                                                                                                                                                                                                                                                                     | always                                                                                         |
| Remote git            | `git fetch origin` of the plan's branches                                                                                                                                                                                                                                                                                                                                                                                                 | with each GitHub poll                                                                          |
| GitHub                | one GraphQL query through `gh api graphql` for every PR whose head is one of the plan's branches: number, URL, base, draft, state, merged, reviews, review threads (resolved or not, author, URL), body, head commit, check runs. The timeline is asked for `ReadyForReviewEvent`, `ConvertToDraftEvent` and `BaseRefChangedEvent` only. One REST call per PR that is ready and not merged, for the pushes of its branch (§ 8.5 step 12). | every `github.pollSeconds` (default 30), only while a page is connected or a `wait` is running |
| GitHub review threads | one GraphQL query through `gh api graphql` for the review threads of the leaves' open PRs: per PR its author's login, per thread whether it is resolved, its file and line, its first comment and its last 10 (id, URL, author, date, text), without the comments of a review not submitted (§ 28.12, § 28.14)                                                                                                                            | every `github.reviewCommentPollSeconds` (default 30), whenever the state is read               |
| Jira                  | the tickets' statuses                                                                                                                                                                                                                                                                                                                                                                                                                     | every 5 minutes, and after `jira sync`                                                         |

The result of each GitHub poll is cached in `state.json` with its time. The server, `pr-tree wait`, `pr-tree next` and `pr-tree status` all reuse a cache younger than `pollSeconds`, so that two of them running together do not double the calls.

On a GitHub error (not signed in, rate limit, network), the state keeps the last good values, marks them with their age, and the page shows a banner with the error and the retry time. Back-off doubles up to 5 minutes.

---

## 13. The computed state

One function, `computeState(planFolder, gitFacts, githubFacts, jiraFacts)`, pure, used by everything that shows or decides. It is the heart of the app and the most tested module.

### 13.1 Shape

```ts
type State = {
  story: { key: string; title: string }
  generatedAt: string
  sources: { github: SourceHealth; jira: SourceHealth | null }
  plan: {
    status: "draft" | "approved"
    approvedAt?: string
    changedSinceApproval: boolean
    problems: Problem[]
    tool: string
    review: {
      round: 0 | 1 | 2
      stale: boolean
      accepted: number
      disputed: number
      asked: number
    }
  }
  slots: { total: number; used: number }
  groups: Group[]
  developerQueue: QueueItem[]
  pullRequestsWaitingOnOthers: PullRequestWaitingOnOthers[] // § 13.3
  orchestratorQueue: QueueItem[]
  drift: DriftItem[]
  counts: { leaves: number; merged: number; running: number; yours: number }
}

type Group = {
  kind: "main" | "feature"
  branch: string
  ticket: string | null
  integration: { pr: PrFacts | null; steps: StepState[] } | null // feature groups only
  leaves: LeafState[]
}

type LeafState = {
  id: string
  title: string
  ticket: string
  kind: "contract" | "logic" | "ui"
  lane: string
  status: LeafStatus // § 13.2
  pr: PrFacts | null
  lines: {
    count: number | null
    rawCount: number | null
    weightedShares: { weight: number; rawLines: number }[]
    estimate: number
    cap: number
  } // count: the weighted size (§ 8.7)
  steps: StepState[]
  needs: { leaf: string; met: boolean }[]
  stackedOn: string | null
  questions: string[] // ids
  launch: {
    live: boolean
    slot: number | null
    since: string | null
    lastActivityAt: string | null
    followUps: number
  }
  sharedFilesTouched: string[]
  lockfileChanges: {
    package: string
    dependency: string
    from: string
    to: string
    covered: boolean | null
  }[]
  openThreads: { total: number; linkedToQuestions: number; byDeveloper: number }
}

type StepState = {
  id: string
  state:
    | "done"
    | "running"
    | "waiting"
    | "question"
    | "yours"
    | "cancelled"
    | "failed"
    | "not-applicable"
  proof: "git" | "github" | "command" | "file"
  level: "observed" | "attested"
  at: string | null // when it reached its state
  facts: Record<string, string | number | boolean | string[]> // what the page composes its proof line from
}
```

The state holds **facts, not sentences**: the page composes every text from its dictionaries, in the developer's language (P8). `facts` keys per step are fixed in the step's module and covered by tests.

### 13.2 A leaf's status

One word per leaf, for the tree's last column. First match wins:

| Status       | When                                              | Shown as (fr)               |
| ------------ | ------------------------------------------------- | --------------------------- |
| `cancelled`  | the developer gave the leaf up (`pr-tree cancel`) | Annulée                     |
| `merged`     | step 13 done                                      | Mergée                      |
| `mergeable`  | step 13 `yours`                                   | Prête à merger              |
| `ci-failed`  | step 13's facts: `isFailedCiTheDevelopersMove`    | Relue · CI en échec         |
| `to-review`  | step 12 `yours`                                   | À relire                    |
| `question`   | a question open, and no agent at work             | Question pour toi           |
| `failed`     | any step `failed`                                 | Échec : _step_              |
| `question`   | a question answered-not-applied, no agent at work | Réponse envoyée             |
| `ready`      | step 12 done, step 13 not `yours`                 | Relue · attend _what_       |
| `reported`   | step 9 done, steps 10–11 not all done             | Rapport reçu                |
| `running`    | a live launch                                     | _the running step_ en cours |
| `launchable` | never launched, needs met, plan approved          | Prête à lancer              |
| `blocked`    | never launched, a need not met                    | Besoin de _leaves_          |
| `planned`    | the plan is a draft                               | —                           |

A move of the developer comes before a failed step: the rule of step 13 already weighs what holds a merge, and a failed step on a PR to review is what the developer sees when they review it and ask for changes. Counted nowhere, such a PR would wait for nobody. `ci-failed` is such a move: the developer reviewed the PR, nothing else is under way on the leaf, and its CI failed, so they ask for changes. So is a question open: the developer answers it, failed step or not. A question answered and not applied waits for the orchestrator: it comes after `failed`. `counts.yours` counts the distinct leaves an item of the developer's queue is about (§ 13.3), so that the count and the queue cannot disagree: the leaves `mergeable`, `ci-failed` and `to-review`, and those with an open question, an agent at work on the leaf or not. The plan's items (`decide`, `approve`, `pick-wave`) and the merge of a feature branch's PR are not leaves: they are not counted.

### 13.3 The developer's queue

What the page puts first (D3). An item has a type, the node it is about, one line of context, and a link or an action.

| Type        | Raised when                                                 | The developer's action                |
| ----------- | ----------------------------------------------------------- | ------------------------------------- |
| `decide`    | Plan view: a plan question has no answer                    | picks an option in the page           |
| `approve`   | Plan view: no rule is broken, the plan is a draft           | approves in the page or in the chat   |
| `answer`    | a leaf's question is `open`                                 | picks an option or writes their words |
| `pick-wave` | a slot is free, launchable leaves exist, no pick is pending | picks the leaves to launch (D27)      |
| `ci-failed` | a leaf's status is `ci-failed`                              | asks for changes in the leaf's panel  |
| `merge`     | a leaf's or an integration PR's `merged` step is `yours`    | merges on GitHub                      |
| `review`    | a leaf's `developer-review` step is `yours`                 | reviews on GitHub, marks the PR ready |

Order: `decide`, `approve`, `answer`, `pick-wave`, `ci-failed`, `merge`, `review`. The reasoning: an unanswered question and an idle slot waste agents' time, and so does a failed CI until the developer asks for changes; a merge is quick and unblocks other leaves; a review is the long task, and comes once nothing quick is left. Within a type, the item that unblocks the most leaves comes first, then the oldest.

"Mergeable now" replaces any notion of a merge rank (D26): leaves form a graph, not a line. The page shows, on a leaf that is not mergeable yet, what it waits for.

**Every open PR of the plan is told** (D70, § 28.13): the ones that are the developer's move by the queue, the others by `pullRequestsWaitingOnOthers`, each with the reason it is not ready and since when. These are not items of the queue: they are not counted, not sorted with it, and nothing that notifies or wakes reads them. A PR on which the developer's review comment or request for changes waits for the orchestrator is not the developer's move: its `developer-review` and `merged` steps are not `yours` until the orchestrator acted on it. A `merge` item of a leaf carries `stepsNotDone`, the steps before the review that are not done (§ 8.5, step 13). A `ci-failed` item is dated by the review, the failure of a check not being dated.

### 13.4 The orchestrator's queue

The items of § 11.1, computed the same way, printed by `pr-tree next`.

### 13.5 Drift from the approved plan

Each item names its leaf, its kind, and the facts. Shown in the leaf's panel, counted in the header, and isolated by the display setting "Drift from the plan only".

| Kind                   | When                                                                                                                   |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `file-outside-plan`    | the leaf changed a file that the plan does not give it (existing file: also in `sharedFilesTouched`)                   |
| `file-of-another-leaf` | the leaf changed a file another leaf owns                                                                              |
| `over-estimate`        | the count is over 1.5 × the estimate while under the target                                                            |
| `over-target`          | the count is between the target and the limit; shows the agent's reason (`overTarget`), or "no reason given"           |
| `over-limit`           | the count is over the limit                                                                                            |
| `wrong-base`           | the PR's base is not the leaf's target                                                                                 |
| `not-a-draft`          | the PR was opened ready                                                                                                |
| `step-out-of-order`    | a later step is done while an earlier one is not                                                                       |
| `commit-format`        | a commit breaks `code.commitPattern` or carries a forbidden trailer                                                    |
| `changed-after-ready`  | commits reached the PR while it was ready, without it going back to a draft first; `developer-review` is `yours` again |
| `plan-changed`         | the leaf's entry differs from the approved plan (plan is a draft again)                                                |
| `unplanned-pr`         | a PR exists on a branch that matches the leaf pattern of this story but no leaf                                        |
| `stack-too-deep`       | a PR's base is the branch of a stacked leaf                                                                            |

Drift is information for the developer and the orchestrator. Only `over-limit` and `wrong-base` make a step fail.

---

## 14. Instructions, skills and adapters

### 14.1 The neutral instructions

Two Markdown files, written for any orchestrator, in English. Each is **all the orchestrator reads** for its job, as `SKILL.md` is in the two skills: no rule lives only in a README.

**`instructions/plan.md`** — how to fill `plan.json`:

1. Run `pr-tree plan init`, read `plan-brief.md`, read the code the leaves will touch.
2. How to cut: one clear purpose per leaf; the contract leaf first and alone; lanes that share no file; name every file a leaf creates; estimate honestly, split over the target.
3. Each field of § 9.2 with its rule, and the rules of § 9.5 as the checker words them.
4. What it must not write (§ 9.2).
5. When neither the sources nor the code decide: a `PlanQuestion` with 2 to 4 options, never a guess.
6. Run `pr-tree plan render`; fix every problem listed.
   6b. Have the plan reviewed (§ 9.9): start a fresh agent on the review brief, give it nothing else, answer each finding honestly — accept what is right, dispute with a reason what is not, never accept to be done sooner. Then tell the developer the page is ready.
7. Applying corrections: the developer's words go to `developerDecisions` unchanged; an entry they decided gets `decidedBy: "developer"`.
8. Approval: never run `plan approve` unless an inbox item says so or the developer said so in their own message, with the authorization.

**`instructions/run.md`** — how to run the plan:

1. The loop: `pr-tree next`, do the first item, `pr-tree wait`, again.
2. Each item of § 11.1 with the exact commands.
3. Launching: § 11.2, then "launch the agents as your tool's adapter says".
4. Checking a report: § 8.5 step 11. Read every risky diff yourself. For a `ui` leaf, look in the report and the findings for a choice the design does not draw: it must be a question, never applied (WF § 6).
5. Relaying: questions reach the developer through the page; do not re-ask them in the chat unless the developer is there and the server is not running.
6. What the orchestrator never does: write a leaf's code while its launch is live; merge; mark a PR ready; approve; answer a question in the developer's place; launch one follow-up per review comment (§ 28.14: one per submitted review).

### 14.2 The plugin

Delivered as a plugin of the same repository as the two skills (`plugins/pr-tree`), version 0.1.0. It shares no code with `figma-component-inventory`: the base stylesheet is copied (§ 16.1), so that neither plugin breaks when the other changes (D2).

```
plugins/pr-tree/
  .claude-plugin/plugin.json
  README.md                     for people: what it is, what it needs, the flow, the files, the code
  bin/pr-tree.mjs               the CLI's entry
  instructions/plan.md
  instructions/run.md
  adapters/
    claude-code/
      skills/pr-tree-plan/SKILL.md     frontmatter + "follow instructions/plan.md", with what is specific to Claude Code
      skills/pr-tree-run/SKILL.md      same for run.md: how to launch background agents, which model
      settings.tools.json              the default mapping of § 7.2 for this tool
    README.md                   how to write an adapter for another tool
  scripts/                      § 17
  tests/
```

Calls, in Claude Code: `/pr-tree:pr-tree-plan <story> [specs path]…` and `/pr-tree:pr-tree-run <story>`.

### 14.3 What the Claude Code adapter says

- Orchestrator and agents run on the models of `settings.tools.claude-code.models` (default: Opus for both, WF § 8). One agent per leaf does everything; it may start its own helpers for plain searches.
- Agents of a wave are launched in one message, in the background, one per leaf, each with the content of its brief file as its only prompt.
- `simplify` is `/simplify`; `review` is `/code-review medium` with the worktree diff as explicit target.
- Where the instructions say "ask the developer" and the server is not running, use the tool's question function, with the recommended option first.
- A background agent's end reaches the orchestrator by itself, as a notification that carries its tokens, tool uses and duration: record them with `pr-tree launch <leaf> --usage`. So `pr-tree wait` is needed only for what the developer does in the page and for what changes on GitHub (R6).
- A follow-up resumes the leaf's agent by sending it a message, with the reference recorded by `pr-tree launch <leaf> --agent`. A running agent can be sent a message too: use it for a correction the developer asks for mid-way, never to answer a question in the developer's place.
- The navixis repo's build writes an untracked `AGENTS.md` at the worktree root, which its briefs tell agents to delete. An adapter for a tool that reads `AGENTS.md` must not rely on that file in this repo.

---

## 15. CLI reference

`pr-tree <command>`. Every command runs from anywhere inside the clone or one of its worktrees (§ 5.3). Exit codes: `0` done; `1` unexpected error; `2` not usable or not allowed now (missing input, invalid settings, plan not approved, leaf not launchable), every reason listed; `3` a file breaks a rule, every broken rule listed.

| Command                                                                       | Run by       | Does                                                                                                                                                                                 |
| ----------------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `init`                                                                        | developer    | writes default settings, fixed brief, prompts folder; updates `.gitignore`                                                                                                           |
| `settings check`                                                              | anyone       | lists the problems of the settings and the fixed brief                                                                                                                               |
| `plan init <story> [--jira <key>] [--specs <path>]…`                          | orchestrator | reads the sources, writes `plan-brief.md` and an empty `plan.json` (keeps a filled one; `--reset` empties it)                                                                        |
| `plan refresh <story>`                                                        | orchestrator | reads the sources again                                                                                                                                                              |
| `plan render <story>`                                                         | orchestrator | checks `plan.json`, writes the briefs and `index.md`                                                                                                                                 |
| `plan review <story> [--round 2] [--file <path>]`                             | orchestrator | writes the reviewer's brief; with `--file`, checks and accepts its findings                                                                                                          |
| `plan respond <finding> (--accept \| --dispute "<reason>")`                   | orchestrator | records the answer to a finding                                                                                                                                                      |
| `plan approve <story> (--inbox <id> \| --via chat --authorization "<words>")` | orchestrator | stamps the approval, writes `plan.md`                                                                                                                                                |
| `branch <ticket>`                                                             | orchestrator | creates and pushes the feature branch from the main branch                                                                                                                           |
| `launch <leaf> [--follow-up] [--story <story>]`                               | orchestrator | worktree, branch, slot, final brief, `launches.jsonl`; with `--follow-up`, reuses the worktree and converts a ready PR back to a draft                                               |
| `launch <leaf> --end "<reason>"`                                              | orchestrator | ends a live launch that will not report                                                                                                                                              |
| `run <setup\|checks>`                                                         | agent        | runs the package's configured commands, records the run                                                                                                                              |
| `step <id> start`                                                             | agent        | records a start marker                                                                                                                                                               |
| `capture before <folder or files>`                                            | agent        | registers the "before" captures                                                                                                                                                      |
| `capture question <folder or files>`                                          | agent        | registers the images its questions show (§ 11.4)                                                                                                                                     |
| `lines [--moved <n>] [--accepted "<words>"]`                                  | agent        | prints the leaf's weighted size, its raw count and the split by weight, against the target and the limit; records moved lines (`--moved`), the developer's acceptance (`--accepted`) |
| `findings <simplify\|review> <file>`                                          | agent        | checks and accepts a findings file                                                                                                                                                   |
| `gate`                                                                        | agent        | exit 0 only when steps 1–6 are done for the current HEAD; a size over the limit passes only within the developer's acceptance                                                        |
| `pr-context`                                                                  | agent        | prints the "where we are" block for the PR's description                                                                                                                             |
| `report <file>`                                                               | agent        | checks and accepts the report; ends the launch; creates the questions                                                                                                                |
| `check <leaf> [--file <path> [--usage <name>=<number>,…]]`                    | orchestrator | prints what to check; with `--file`, accepts `check.json`, ends a follow-up at work on the leaf and notes what its agent cost (§ 28.14)                                              |
| `question answer <id> (--option <n> \| --words "<words>")`                    | orchestrator | records an answer the developer gave in the chat                                                                                                                                     |
| `question apply <id> --how <how> [--ref <ref>]`                               | orchestrator | records how an answer was applied                                                                                                                                                    |
| `review-comment done <story> <comment id>…`                                   | orchestrator | marks the developer's review comments handled (§ 28.12)                                                                                                                              |
| `inbox list [--all]`                                                          | orchestrator | prints the items not consumed                                                                                                                                                        |
| `inbox add --type <type> …`                                                   | orchestrator | writes an item from the chat fallback                                                                                                                                                |
| `inbox done <id>`                                                             | orchestrator | marks an item consumed                                                                                                                                                               |
| `next <story>`                                                                | orchestrator | prints the orchestrator's queue, each item with its command                                                                                                                          |
| `wait <story> [--timeout <s>]`                                                | orchestrator | blocks until the orchestrator's queue gains an item, then prints it as `next` does; default timeout 540 s                                                                            |
| `status <story> [--json]`                                                     | anyone       | prints the tree with each leaf's status and steps; `--json` prints the state                                                                                                         |
| `jira sync <story>`                                                           | orchestrator | moves the tickets that are behind                                                                                                                                                    |
| `cleanup <leaf> [--stop-processes]`                                           | orchestrator | removes a merged leaf's worktree and local branch; refuses while processes run from the worktree, or ends them first when asked                                                      |
| `launch <leaf> --agent <ref>` / `--usage <k=v,…>`                             | orchestrator | records the tool's reference to the agent, and what it cost                                                                                                                          |
| `note "<idea>" [--leaf <id>]`                                                 | orchestrator | keeps an improvement idea for the retrospective                                                                                                                                      |
| `retrospective <story>`                                                       | orchestrator | writes `retrospective.md`                                                                                                                                                            |
| `snapshot <story>`                                                            | developer    | writes the self-contained page                                                                                                                                                       |
| `serve [--port <n>] [--new-token] [--open]`                                   | developer    | starts the server; `--new-token` replaces the token of the address                                                                                                                   |

Agent commands take no story or leaf argument: both come from the current branch. Every command prints plain text meant to be read by a model and a person alike: what it did, then what to do next.

The default `wait` timeout, 540 s, stays under the longest a shell command may run in Claude Code (600 s per call, and only when the call asks for it: the default is 120 s). The Claude Code adapter therefore tells the orchestrator to run `pr-tree wait` with the tool's maximum timeout, or in the background. The instructions tell the orchestrator to run it again on timeout.

---

## 16. The page

One page, two views, the look of the two skills. The mock-up shows the intent; where it and this section disagree, this section wins (§ 16.9).

### 16.1 Visual base

`scripts/page/pageBase.css` is a **copy** of the inventory skill's file at version 0.4.0, with its origin and version in a header comment. A test fails when a token below differs from this table, so that a drift is a decision.

| Token                                     | Value                                                               | Use                                                        |
| ----------------------------------------- | ------------------------------------------------------------------- | ---------------------------------------------------------- |
| `--page-background`                       | `#f8fafc`                                                           | the page                                                   |
| `--surface`                               | `#ffffff`                                                           | cards, bars                                                |
| `--border`                                | `#e2e8f0`                                                           | card borders, dividers                                     |
| `--text`                                  | `#0f172a`                                                           | text; selected tab; "yours"                                |
| `--text-muted`                            | `#5b6676`                                                           | secondary text, small caps headings                        |
| `--approval-given` / `--approval-missing` | `#15803d` / `#dc2626`                                               | the approval pill                                          |
| font                                      | `14px/1.45 system-ui, sans-serif`                                   | everything; `ui-monospace` for branches, paths, PR numbers |
| radius                                    | 8 px cards, 6 px buttons and tabs, 4 px inputs and rows, 3 px marks |                                                            |

Reused as they are: the header (title, subject, approval pill, the round "i" and its fingerprint bubble, the round cog and its settings panel), the tabs, the cards, the small-caps section headings, the tree drawn "as in the file tree of a code editor", the picked row, the checkbox "checked" that takes the text colour, the bar at the bottom of the window, the quiet underlined action for what throws work away.

State colours are those of § 8.8. They reuse the two skills' palette on purpose: green "reused" for done, blue "to adapt" for running, violet "to create" for a question, red "to decide" for failed.

### 16.2 Frame

- **Header**: "Arbre des PRs" / "PR tree"; under it the story's key and title. On the right: the approval pill ("Brouillon" in red, or "Plan approuvé le …" in green); in the Follow view a pill "En direct · relevé il y a 12 s" with a dot (green live, amber stale, red in error; the pill's text says which, never the colour alone); the "i"; the cog. Its panel holds the language and, in a page given by a server, the field "Agents en même temps", which sets `agentsAtATime` for every plan of the clone (D89).
- **Fingerprint bubble** ("i"): the commit the plan was built on, each Jira ticket with its `updated`, each specs file with its approval date, the plan's tool, and whether a source changed since the approval.
- **Views**: two tabs, **Plan first, then Suivi** (D30: one plans before one follows). The page opens on Plan while the plan is a draft, on Suivi once approved. The view is in the URL hash.
- **Index**: with several plans, `/` lists them (story, title, status, counts, what waits for the developer in each) and links to each. With one plan, `/` opens it.
- **Banner**: under the header, only when something is wrong with a source (§ 12.6) or when the plan changed since its approval ("no new agent can be launched until you approve again").

### 16.3 Plan view

The same three zones as the mock-up: the breakdown, the panel of the picked leaf, the bar.

**Breakdown** (a card, scrolls sideways when narrow). Columns: Leaf and its lane; File it owns (first path, "+2" when more); Needs; Lines (estimate); Wave; State; Checked.

- Once a leaf is picked, the rows it is linked to are tinted and say the link in words: one colour for the leaves it needs ("2.4 needs it"), another for the leaves that need it ("needs 2.4"). Only direct needs count. Each leaf named in the Needs column, and in the panel's "Needs" and "Needed by" fields, is a button that picks it, so that a chain of needs is followed click by click.
- Rows are grouped by target branch (§ 9.4). The group row shows the branch in monospace and **why this target**: "Branch of sub-task NC-1520, which has several leaves", "Story branch: every sub-task has a single leaf", "To main".
- State of a leaf in the plan: "Prête" (no problem), "À décider" (a plan question about it has no answer), or the first problem's short name in red ("Specs en brouillon", "Au-dessus du plafond").
- "Checked" is a box the developer ticks once they have read the leaf, kept by the browser, disabled while the leaf has a problem. As in the two skills, ticked boxes are the developer's own progress: they are not a condition of approval.
- A stacked leaf shows "empilée sur 4.2" under its name.
- Once approved and then changed, changed leaves show a "modifiée" tag and the panel shows before → after.

**Panel** of the picked leaf: title and state; the plan question about it with its options as buttons (picked = filled violet); its problems, each with the rule's sentence; its fields (purpose, ticket, kind, package, files it owns with create or modify, needs, tests, done-when); **the brief**, in two blocks — "specific to this leaf" (where, owns, must not touch, source to copy and known defects, no-regression proof, decided choices, specs section) and "fixed text, the same for all" (one line naming its parts) — with a button "Read the whole brief" that opens the brief's text in a dialog; a field for free words about this leaf ("Correction").

Under the leaf, always visible: **the review of the plan by a fresh agent** (the round, "attested", then counts: findings accepted, disputed, turned into questions for the developer; a finding about the picked leaf is shown in full with the orchestrator's response; "the plan changed after its review" when stale); **what the script checked** (each rule group of § 9.5 with a done, question or failed mark and a count), then **the plan's settings**: source, tool (a list, D17), hand-over (fixed), line target and line limit (two number fields, with "Your default preference. Frozen at approval: changing it afterwards makes the plan a draft again", D16), authorization ("given at approval").

**Bar**: "5 / 8 vérifiées"; "Suivante à vérifier" (scrolls to the next unticked leaf, as in the two skills); the pending corrections, one line each, with "Tout effacer"; then either "Envoyer les corrections" (corrections pending) or "Approuver le plan" (no problem, no correction pending). While a rule is broken the bar says why approval is not offered.

"Approuver le plan" opens the dialog of § 9.6 with the authorization sentence and its checkbox.

### 16.4 Follow view

**Summary line**, right of the tabs: slots ("2 agents sur 2"), merged count ("2 PRs mergées sur 8"), drift count when not zero.

**Legend**: the eight states of § 8.8 with their marks, then the mark of an attested step (§ 16.5).

**"À toi"** — the developer's queue (§ 13.3), above everything. One card per item, but for the questions of a leaf (below): a tag with the type (Choisir la vague, CI en échec, Merger, Relire), the node's name, one line of context, and, when other leaves wait on it, how many ("bloque 2 feuilles"): a small contract leaf whose merge holds the next wave must be seen as such. A click picks the node in the tree and scrolls its panel into view; for `merge` and `review` the panel's button opens the PR. The heading carries the count, each question of a leaf counted. Empty: "Rien ne t'attend. 2 agents travaillent." or what the tree is waiting for.

**The questions of one leaf share one card**, at the place of the leaf's first question in the queue: the leaf's name, how many questions it asks (« 4 questions »), how many leaves wait on it, a numbered list of the questions, and one button, « Répondre » for one question, « Répondre aux 4 » for several, that opens the questions of that leaf (below). A question is listed under its name: its `title` when its agent gave one, else its text; a name longer than two lines is cut. The card is wide enough for two such lines per question, so two leaves with questions sit side by side in a wide window.

A `merge` card of a leaf whose steps before the review are not all done adds one line that names them: « étapes non faites : Captures dans la PR, Vérifications ».

A `ci-failed` card says, in the colour of a problem, that the PR is not to merge now: « sa CI a échoué sur son dernier commit : elle ne peut pas être mergée telle quelle, demande des changements » / "its CI failed on its last commit: it cannot be merged as it is, ask for changes". Its panel's button is « Ouvrir #2104 pour voir sa CI en échec » / "Open #2104 to see its failed CI", with the hint « Elle ne peut pas être mergée telle quelle : demande des changements ci-dessous pour qu'un agent corrige sa CI. » / "It cannot be merged as it is: ask for changes below, so that an agent fixes its CI.", above the field that asks for changes.

Under the cards, **the other open PRs of the plan**, greyed, one card each with a tag that names what the PR waits for ("Agent au travail", "Commentaire en attente", "Changements demandés", "Réponse envoyée", "Vérification en attente", "CI en échec" for a feature branch's PR, "CI en cours", "CI à relancer", "Attend un merge", "À recibler", or the leaf's status) and, under it, since when when it is known (§ 28.13): the section alone says where every open PR stands. They are left out of the heading's count and of the page's title. A PR to review or to merge on which the developer's review comment or request for changes waits for the orchestrator is one of them, not a card of the queue.

The `pick-wave` card is different: it lists the launchable leaves with a checkbox each, pre-ticked with the plan's proposed wave up to the free slots, and a button "Lancer ces feuilles" that adds a `wave-picked` item to the bar.

**Tree** (a card). Columns: Leaf; PR; Lines; Steps; State.

- Group rows: "Vers main", or the feature branch in monospace with its ticket. A feature group **ends with a row for its integration PR** ("feature/NC-1520 → main"), which carries its five marks (§ 8.6) and its state: it comes last because it happens last.
- A leaf row is a button. Name with its tree connector; PR number in monospace or "—"; lines as "162" (count), "≈ 220" (estimate, not launched), amber over the target, red over the limit; the 13 marks in two groups (9, a gap, 4); the status of § 13.2 in its state's colour.
- Each mark has a tooltip: the step's label and its state.
- The picked row: page-grey background and a 2 px dark ring.
- Under a leaf's name, when it applies: "empilée sur 4.2", a drift tag with its count.
- Display settings fade or remove rows (§ 6.4).

**Panel** of the picked leaf, in this order:

1. Title; a link "Show in the plan", which opens the Plan view with the leaf picked and its row of the breakdown in view (none for a leaf the plan this page was drawn from does not hold); status.
2. Facts: ticket, PR (number, draft or ready or merged, link), branch → base, worktree, needs (each with met or not), "mergeable now" or what it waits for, launch (slot, since when, last activity; "silent for 25 min" when stalled), and its cost when the tool reported it (tokens, duration).
3. **The developer's move**, when there is one: « 4 questions pour toi », the numbered list of their names and the same button as the queue's card, which opens the questions of the leaf (below); then one line per question whose answer waits for the orchestrator, with the answer given; or "Open #2066 on GitHub" with one line saying what marks the review as done ("Mark it ready for review when you are satisfied"); or "Open #2063 to merge it".
4. **Steps of the agent** (1–9) then **After the agent** (10–13): per step its mark, the step's name **in the plan's tool** (§ 7.2), its state in words, and its proof line (§ 16.5).
5. **Drift**, when there is any: one line per item.
6. **No regression**: the existing files it changed outside what it owns, and the regression proof when the plan asks for one.
7. **Lockfile**: version changes outside the leaf's package, each with whether the CI jobs of that package are green.

Picking a group row shows the integration PR's panel: its five steps and the leaves it waits for.

**The questions of a leaf** are answered in a wide dialog, about 1080 px, over the Follow view, which stays visible behind a veil; Tab stays inside it, a long question scrolls inside it, and the page behind a dialog does not scroll. It opens on a leaf, which it picks in the tree, and closes on its button « Fermer », on a click on the veil, on Escape (before Escape lets go of the picked leaf), and by itself once the leaf has no question left to answer.

- Header: the leaf's name, then « 4 questions pour toi · 1 répondue », which counts the questions with an answer prepared.
- On the left, the leaf's questions to answer, numbered, each under its name, with a ring that is filled and ticked once an answer is prepared; the one shown is filled dark, as a picked leaf is.
- On the right, one question: « Question 2 sur 4 »; its whole text, larger than the rest; a tinted block « Pourquoi l'agent demande » with its context when it has one; « Ta réponse »: its options, each a card as wide as the question under a letter from A to D, « Recommandée par l'agent » on the one the agent recommends, filled once picked (radio buttons, for the keyboard and screen readers); a field for the developer's own words, « Ou avec tes mots », which can stand alone or add to an option; the designer draft, folded, when there is one.
- Under « Pourquoi l'agent demande », « Ce que l'agent te montre » when the question shows something of the situation (§ 11.4): its images side by side, each over its label, a click opening the image whole in another tab; its excerpts, each under its label in a fixed-width block that scrolls inside itself when long; then its links, a row of chips that open in another tab. In an option's card, what the agent's trial of that option gave: the images beside the option's text, the excerpts under it; and, under the options, one line that says what an option shows is a trial of the agent on its branch, not delivered code. A question that shows nothing has none of this. An image already shown is put back as it is when a state received draws the dialog again. A page written as a file has no server to give it images: it shows each image's label under « Image visible dans la page que donne pr-tree serve ».
- Footer: « Précédente » and « Suivante », which do nothing at an end of the list, and the button that sends.
- **One button sends every answer prepared for the leaf**, as one `answer` item per question, in the questions' order, in one request the inbox keeps whole or not at all. It says how many: « Envoyer les 4 réponses », « Envoyer 2 réponses sur 4 » while some questions have no answer, « Envoyer la réponse » for a leaf's only question; it cannot be pressed while none is prepared. A question left without an answer stays to answer.
- Once the inbox kept them, the answers prepared are forgotten and the questions sent leave the queue's card, the panel's list and the dialog, which says how many were sent (« 2 réponses envoyées : l'orchestrateur les applique. »); the panel says of each « Réponse envoyée » until a state computed after the inbox kept it arrives. A refusal shows the server's reason and keeps what was prepared.
- In a page written as a file, the button copies one text to paste in the conversation, a block per answer.
- What the developer prepares (the option picked, the words typed) is kept per question: it is found again from one question to the other, after the dialog was closed, and when a state received draws it again, with the caret where it was and the designer draft unfolded if it was.

**Bar**: the items the developer prepared and has not sent (answers, a wave pick, a request for changes), one line each; "Envoyer à l'orchestrateur" (server) or "Copier pour le chat" (snapshot); "Tout effacer". Empty, it says how to use it. Sending writes the inbox items; the page then shows "answer sent" on the question until the orchestrator applies it.

### 16.5 Proof lines

Under each step: `<how it is proven> · <what was seen>`.

- How: "Preuve par commande", "par git", "par GitHub", "par fichier".
- An **attested** step adds "attesté par l'agent" or "attesté par l'orchestrateur", and its mark carries a small notch or a dotted border, also shown in the legend. A waiting step shows only how it will be proven.
- What was seen is composed from `facts` (§ 13.1): "3 commits · 162 lignes sur 300, CSS exclu"; "tests, tsc, oxlint, Prettier : verts, sur le dernier commit"; "2 constats retenus, un commit chacun · 1 écarté avec sa raison · commits recoupés"; "#2067 en brouillon · 5 fils résolus, 1 ouvert lié à une question"; "storybook annulé, aucune étape en échec · l'orchestrateur le relance".

### 16.6 Notifications

With "Notify me" on: one browser notification when an item **enters** the developer's queue, titled with its type and node. Never for an item already shown, never for the orchestrator's items, never for an open PR listed under the queue as not the developer's move (§ 28.13). The page's title carries the queue's count, which leaves those PRs out: "(3) Arbre des PRs".

### 16.7 Empty and error states

| Situation                             | The page shows                                                                                  |
| ------------------------------------- | ----------------------------------------------------------------------------------------------- |
| No plan                               | how to start one (`/pr-tree-plan` or `pr-tree plan init`)                                       |
| Plan not filled yet                   | "The orchestrator is writing the breakdown"                                                     |
| Plan has problems                     | the Plan view, problems listed in the panel, approval not offered                               |
| Approved, nothing launched            | the tree with every leaf `launchable` or `blocked`; the queue offers the first wave             |
| GitHub unreachable                    | the banner; last values greyed with their age                                                   |
| Server stopped while the page is open | the "live" pill turns red: "Déconnecté"; the page retries; the bar offers "Copier pour le chat" |
| Everything merged                     | the tree, all green; the queue: "Tout est mergé." and what is left to clean up                  |

### 16.8 Accessibility, language, sizes

- Every control is a real `button`, `a`, `input` or `select` with a label; the tree's rows are buttons with `aria-pressed`; marks are decorative and each row and step carries its state in words.
- States differ by shape and by word, never by colour alone. Text contrast is at least 4.5:1, including the 11 px headings.
- Keyboard: Tab through the queue, the tree, the panel; up and down arrows move in the tree; Escape closes the settings, the dialog, and clears the pick, as in the two skills.
- Texts live in dictionaries, French and English, with the two skills' mechanism (a shared dictionary and the page's own). Dates are shown in the developer's locale; the state holds ISO dates.
- Layout: three zones side by side from 1280 px; under that the panel goes below the tree; the tree scrolls sideways in its card under 900 px. The queue's cards wrap.

### 16.9 The mock-up against this spec

The mock-up was brought in line with this spec on 2026-11-27, and can be used as a reference for the layout and the look. Its leaf names, file names, branch names, sizes, costs and states are invented.

What it shows, with the decision behind it:

1. One tool per plan (D17): the tool is named on the story's row and in the plan's settings; the "step × tool" table marks the plan's column.
2. "Mergeable now", or what the leaf waits for, in place of a merge rank (D26).
3. The question state on `developer-review`; the recommended option first and marked (D39).
4. "Reviewed by you" proven by "moved from draft to ready" (D18).
5. The queue in its order (answer, pick a wave, merge, review), with "Choisir la vague" (D27) and "bloque 1 feuille" on the items that hold other leaves.
6. Attested steps (5, 6, 9, 11) with a round mark, in the legend too; the proof line says who attested (D15).
7. The integration PR as the last row of its group, with its five marks (D28).
8. Data that obeys § 9.4 and rule N3; leaf 4.2.5 stacked on 4.2, one level (D22).
9. Branches and worktrees named with slugs (D33).
10. The size against a target and a limit (D38): leaf 4.1 is over the target and under the limit, and its panel has the "Écarts avec le plan" section with the agent's reason.
11. The cost of a leaf (tokens, duration) in its facts.
12. Plan view: two size fields; the review by a fresh agent with one accepted group and one disputed finding (D41); "Envoyer les corrections"; the tool in the plan's settings; exclusive resources in the brief's preview (D37).

Still missing from the mock-up, to build from this section alone:

- the approval dialog with the authorization sentence, and the bar's "Approuver le plan" state (the Plan artboard shows a plan with problems, where approval is not offered);
- the dialog "Read the whole brief";
- the `pick-wave` card with one checkbox per launchable leaf (the mock-up has a single launchable leaf and a button in its panel);
- the fingerprint bubble, the banner, the index of plans, the empty and error states of § 16.7;
- the display setting that isolates drift;
- a finding of the plan's review shown in full on its leaf;
- the English texts.

---

## 17. Code

Same conventions as the two skills: ES modules, JSDoc types checked with `tsc -p jsconfig.json`, `node --test`, one module per job, one test file per module, comments that say what a thing is for. § 24 adds the developer's rules for this plugin: full coverage, the kinds of tests, the size of a file.

```
scripts/
  cli.mjs                    parses the command, calls one function of commands/, maps failures to exit codes
  commands/                  one file per command of § 15; each reads, calls lib, writes, prints
  server/
    server.mjs               http server, routes of § 12.2, token and origin checks
    events.mjs               the event stream; one state per plan, pushed when its hash changes
    refresh.mjs              the timers of § 12.6 and the shared cache
  page/
    page.html                structure of the two views
    pageHeader.html          header, fingerprint bubble, settings panel
    favicon.svg              tab icon, pasted in each page as a data link
    pageBase.css             copy of the inventory skill's base (§ 16.1)
    page.css                 this page's own styles
    followQuestions.css      the styles of a leaf's questions in the Follow view, and of what they show
    page/                    the page's script, one module per part, none over 600 lines (§ 24):
      main.js                  wires the parts to the state and the events
      texts.js, compose.js     pure: every sentence the page shows, composed from the state's facts
      queue.js, tree.js, panel.js, bar.js, settings.js, dialogs.js, notifications.js, planView.js   one part of the screen each
      stateStore.js            pure: the last state, what changed, the display settings
    pageTexts.mjs            the texts, French and English
    stateTypes.d.ts          tells the type check what page.js receives
  lib/
    settings.mjs             reads and checks settings.json, resolves the developer's preferences
    mainCheckout.mjs         finds the main checkout and the leaf from a worktree (§ 5.3)
    gitFacts.mjs             branches, merge bases, commits, numstat, lockfile diff, worktrees
    githubFacts.mjs          the GraphQL query and the jobs call through gh; turns answers into PrFacts
    jiraFacts.mjs            reads issues and transitions; moves a ticket
    countLeafLines.mjs       § 8.7
    stepCatalog.mjs          the default catalog, the repo's overrides, which steps apply to a kind
    steps/                   one module per step id: its rule (§ 8.5), its facts, its checker when it has a file
    runs.mjs                 appends to and reads runs.jsonl; runs the configured commands
    findings.mjs             checks a findings file
    report.mjs               checks a report and cross-checks it
    orchestratorCheck.mjs    computes what to check; checks check.json
    plan.mjs                 the types of § 9.2 and the rules of § 9.5
    targetBranches.mjs       § 9.4
    planSources.mjs          reads Jira and specs files into sources/, writes plan-brief.md
    planSummary.mjs          the content of plan.md
    approval.mjs             the stamp, its hash, whether it stands
    brief.mjs                assembles a brief from the fixed text, the plan and the launch
    launches.mjs             launches.jsonl, slots, live launches
    questions.mjs            questions.json and its transitions
    questionEvidence.mjs     what a question shows (links, excerpts, images), and what its leaf's kind asks for
    inbox.mjs                the item types, their validation against the state, consumption
    computeState.mjs         § 13: groups, leaves, steps, statuses
    developerQueue.mjs       § 13.3
    developerMoveOfLeafStatus.mjs  § 13.2, the statuses that are the developer's move; the page takes it too
    pullRequestsWaitingOnOthers.mjs  § 13.3, the open PRs that are not the developer's move
    orchestratorQueue.mjs    § 13.4
    drift.mjs                § 13.5
    planIndex.mjs            writes local/index.md
    standalonePage.mjs       pastes the page's parts into one file; embeds a state for the snapshot
    commandFailure.mjs       how a command stops, with the exit code that tells why
tests/
  fixtures/                  recorded gh answers, git repos built in a temp folder, plan files
  <one test file per module of lib>
```

Rules for the code:

- `computeState` and everything it calls are **pure**: facts in, state out. `gitFacts`, `githubFacts`, `jiraFacts` and `processesOfFolder` (§ 28.15) are the only modules that run a program or call a network.
- A step's rule is declared once, in its module; the page takes labels from the dictionaries and colours from `stepCatalog` (as verdicts are declared once in the inventory skill).
- No module of `lib` imports from `server` or `page`.

Tests that must exist, beyond one per module:

- every rule of § 9.5, with a plan that breaks only that rule;
- every step's states, including: checks stale after a new commit; a findings file whose kept commit is not on the branch; a review whose target is not the worktree diff; a CI with a cancelled job and no failed step (the PR #2101 case); a lockfile change outside the leaf's package, covered and not covered;
- target branches: the three cases of § 9.4 and the mixed case;
- the developer's queue order;
- the inbox: each refusal of § 12.3;
- the security checks of § 12.5: wrong token, wrong host, wrong origin, a leaf id with `..`;
- the base stylesheet's tokens (§ 16.1).

---

## 18. Delivery

Six steps, each usable on its own. A step is done when its acceptance holds on a real story.

| Step                                              | Delivers                                                                                                                                                                                 | Accepted when                                                                                                                                                                |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **M1 — Core**                                     | settings, main-checkout resolution, `run`, `step`, `capture`, `lines`, `findings`, `gate`, `report`; git facts; `computeState` on fixtures                                               | from a worktree, an agent can record steps 1–6 and 9, `gate` refuses a missing step, `status` prints the leaf's checklist                                                    |
| **M2 — Plan**                                     | `plan init`, `render`, `approve`, target branches, briefs, `plan.md`, `snapshot` with the Plan view                                                                                      | the NC-1499 breakdown, re-entered as `plan.json`, renders; each rule of § 9.5 is seen to block; the snapshot's corrections are pasted and applied; approval writes `plan.md` |
| **M3 — Follow, read-only**                        | GitHub facts, steps 7–8 and 10–13, statuses, drift; the server, the event stream, the Follow view without the bar                                                                        | with real PRs open, the tree is right within one poll after each change on GitHub: a PR opened, marked ready, merged; a cancelled CI is shown as cancelled                   |
| **M4 — The loop**                                 | inbox, questions, `next`, `wait`, `launch`, `branch`, `check`, `cleanup`, `jira sync`; the bar; the developer's queue with `pick-wave`; approval in the page                             | a wave is picked in the page and launched by the orchestrator through `wait`; a question is answered in the page and applied; no state is rebuilt by hand in the session     |
| **M5 — Instructions and the Claude Code adapter** | `instructions/`, the two skills, `brief-fixed.md` for the navixis repo, the README                                                                                                       | a story is delivered end to end with `/pr-tree-plan` and `/pr-tree-run`; each row of the workflow spec's § 7 is shown not to recur                                           |
| **M6 — Finish**                                   | the review of the plan by a fresh agent (§ 9.9), the retrospective, notifications, the display settings, the index of plans, English texts, keyboard, the adapter README for other tools | the page passes § 16.8; a second tool's mapping can be added without touching `lib`                                                                                          |

Checked against documentation on 2026-11-27:

| Point                                                                              | Result                                                                                                                                                   | Effect                                                                                         |
| ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Draft flag, review threads with their resolved flag, check runs of the head commit | Available in GitHub's GraphQL API                                                                                                                        | as specified                                                                                   |
| When a PR was marked ready                                                         | `ReadyForReviewEvent` in the PR's timeline; `ConvertToDraftEvent` and `BaseRefChangedEvent` exist too                                                    | § 8.5 step 12; a retarget can be observed                                                      |
| When a commit was pushed                                                           | **Not available on a commit**: GitHub removed `Commit.pushedDate` from GraphQL. The repository's activity list gives each push to a branch with its time | § 8.5 step 12 rewritten around it                                                              |
| Cancelled against failed                                                           | "cancelled" is a conclusion of its own; `gh pr checks --json` has the bucket `cancel`                                                                    | § 8.5 step 10 simplified: no second call                                                       |
| Converting a ready PR back to a draft                                              | `gh pr ready --undo`. The manual says "if supported by your plan": draft PRs are a feature of the repository's plan                                      | follow-up launch (D32); `pr-tree settings check` should fail early on a repo without draft PRs |
| Longest shell command in Claude Code                                               | 120 s by default, 600 s at most per call; reports that the environment variables meant to raise it do not always work                                    | § 15: `wait` at 540 s, asked with the maximum timeout                                          |

Not checked by a search, stated from knowledge that is unlikely to have changed; one real call at the start of the step concerned settles each:

- Jira Cloud's REST API: reading an issue with its sub-tasks, listing and applying transitions, basic authentication with an email and an API token (M2, M4).
- `git rev-parse --path-format=absolute --git-common-dir` needs git 2.31 or later; the fallback is to resolve the relative answer against the current directory (M1).
- Recursive file watching on Linux exists in Node 20; the 5 s re-scan stays as a safety net (M3).
- The exact shape of the activity list's answer for a branch that was force-pushed, and whether a token with read access to a private repo may call it (M3).

---

## 19. Decisions

Each was taken with the developer during the design, or proposed here and then validated by the developer on 2026-11-27.

| #   | Decision                                                                                                                                                                                                        |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D1  | One app with two moments, plan then follow, on one tree. Not two apps: the value is the gap between the approved plan and what happened.                                                                        |
| D2  | No strong dependency on the two skills: a `specs.md` is an input by its format; no code is shared; the base stylesheet is copied.                                                                               |
| D3  | In the tree, what waits for the developer comes first; then, equally, each PR's state and the dependencies; the link with Jira and the specs last.                                                              |
| D4  | The developer approves, follows and acts on GitHub. No relaunch, rebase or reorder from the page.                                                                                                               |
| D5  | Each agent's progress is a checklist of steps.                                                                                                                                                                  |
| D6  | The app does not launch agents; the orchestrator does, with its tool.                                                                                                                                           |
| D7  | A script decides that a step is done. An agent's word is not enough.                                                                                                                                            |
| D8  | A real local app with a small server, because of the exchanges with GitHub and the orchestrator.                                                                                                                |
| D9  | The developer's answers go to the orchestrator, not to the agent, which cannot be asked mid-way.                                                                                                                |
| D10 | Works with any AI tool; nothing depends on Claude alone.                                                                                                                                                        |
| D11 | A mapping of step names per tool, rather than neutral names only.                                                                                                                                               |
| D12 | Settings at three levels: repo, developer, plan. Hand-over is stored per plan, with a default per developer. Agents at a time: see D89.                                                                         |
| D13 | Nothing that weakens a proof is set from the page.                                                                                                                                                              |
| D14 | The page reaches the orchestrator through files and a blocking `wait` command; copy and paste in the chat is the fallback.                                                                                      |
| D15 | Observed and attested proofs are shown differently.                                                                                                                                                             |
| D16 | The size of a leaf is the developer's preference, copied into the plan and frozen at approval.                                                                                                                  |
| D17 | One tool per plan.                                                                                                                                                                                              |
| D18 | "Reviewed by you" is observed as: the PR was moved from draft to ready.                                                                                                                                         |
| D19 | Checks must pass on the final HEAD; a gate refuses the PR step otherwise.                                                                                                                                       |
| D20 | Questions come from the agent's report, not from open threads.                                                                                                                                                  |
| D21 | A leaf's size is its added or modified lines (the added column of the diff), excluded globs aside. Revised on 2026-11-27 after reading the real briefs: "added plus deleted" counted a modified line twice.     |
| D22 | Stacked PRs: one level only.                                                                                                                                                                                    |
| D23 | The plan can be approved with a button in the page, which carries the authorization sentence, or in the chat.                                                                                                   |
| D24 | The server never writes outside `.pr-tree/local`. Jira is moved by a CLI command the orchestrator runs.                                                                                                         |
| D25 | `plan.json` and the computed state replace the session's tree file. "Everything goes in the tree file" (WF § 6) becomes "everything is in the plan folder".                                                     |
| D26 | "Mergeable now" replaces a merge rank.                                                                                                                                                                          |
| D27 | Picking the next wave is an item of the developer's queue.                                                                                                                                                      |
| D28 | The integration PR is a node with its own steps.                                                                                                                                                                |
| D29 | The PR's CI is a step of its own; "cancelled" is a state, distinct from "failed".                                                                                                                               |
| D30 | The Plan tab comes before the Follow tab.                                                                                                                                                                       |
| D31 | This spec, like the files the next steps read, is in English.                                                                                                                                                   |
| D32 | Commits that reach a PR after it was marked ready send the review back to the developer. A follow-up converts the PR to a draft first.                                                                          |
| D33 | A leaf is found from the launch register, never by parsing a branch name. Branches are `<ticket>-<slug>`.                                                                                                       |
| D34 | A follow-up resumes the leaf's agent when the tool allows it.                                                                                                                                                   |
| D35 | Commits are cited by sha and by title; the title is what survives a stacked branch being brought up to date.                                                                                                    |
| D36 | The "where we are" block of a PR is generated from the plan.                                                                                                                                                    |
| D37 | Exclusive resources of the machine: one leaf at a time.                                                                                                                                                         |
| D38 | The size has a target and a limit (300 and 400 by default): between the two, accepted when no cut is evident; above, cut.                                                                                       |
| D39 | A question's recommended option is shown first and marked.                                                                                                                                                      |
| D40 | Improvement ideas are kept for a retrospective at the end of the story.                                                                                                                                         |
| D41 | The plan is reviewed by a fresh agent before the developer reads it: two rounds at most, and what is still disputed becomes a question for the developer. Required by default.                                  |
| D42 | Jira is read and moved by scripts only, with credentials from the environment. No use of an AI tool's Jira connector: measured on NC-1499, the connector put about 56,000 tokens in the orchestrator's context. |
| D43 | Once an agent has reported, the orchestrator may apply an answer itself when the change is a few lines in files the leaf owns; otherwise the leaf's agent is resumed.                                           |
| D44 | The agent reviews its own work before the developer's review. `review.byOrchestrator` stays an option, off.                                                                                                     |
| D45 | The developer's queue is ordered: answer, pick a wave, merge, review.                                                                                                                                           |
| D46 | In a story where some sub-tasks have several leaves and others one, a single-leaf sub-task targets the main branch.                                                                                             |
| D47 | The developer's preferences live in `~/.config/pr-tree/preferences.json`, overridden per clone.                                                                                                                 |

---

## 20. Is the app coherent?

### 20.1 Inconsistencies found, and how each is settled

| #   | Inconsistency                                                                                                                           | Settled by                                                                       |
| --- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| I1  | Two sources of truth: the workflow's tree file and the app's plan.                                                                      | D25: one, the plan folder.                                                       |
| I2  | "A script observes" (D7), but four steps rest on a file a model writes.                                                                 | D15: two levels, shown; cross-checks wherever a field can be recomputed (§ 8.2). |
| I3  | "Answer from the page" (D9), but nothing wakes an AI session when a file changes.                                                       | D14: `wait`.                                                                     |
| I4  | "Works with any tool" (D10), but the workflow names Claude Code's commands, functions, folders and skills.                              | § 7.1: each is abstracted or moved to the repo's settings.                       |
| I5  | Mixed tools per leaf in the mock-up, but one orchestrator cannot launch another tool's agents the same way.                             | D17: one tool per plan.                                                          |
| I6  | "Reviewed by you: approved" in the mock-up, but one cannot approve one's own PR, and agents use the developer's account.                | D18: draft → ready.                                                              |
| I7  | A merge rank ("3 of 8"), but leaves form a graph.                                                                                       | D26.                                                                             |
| I8  | The workflow says the developer picks each wave; the mock-up's queue had no such item.                                                  | D27.                                                                             |
| I9  | A thread left open means "a question" (workflow), but the developer's own review comments open threads.                                 | D20; unlinked threads go to the orchestrator.                                    |
| I10 | The feature branch's PR to main was a grey note; it has a branch to push, a PR to open, a CI, a merge.                                  | D28.                                                                             |
| I11 | The line cap was a repo setting, then a preference; a plan and its briefs need one fixed value.                                         | D16 and § 6.3.                                                                   |
| I12 | The app must not depend on a server (agents must not fail), but it is "a real app with a server".                                       | P13: files are the interface; the server only reads them and writes the inbox.   |
| I13 | Agents may not write in the main checkout, but their proofs must be visible from it, and `.pr-tree/local` does not exist in a worktree. | § 5.3: the CLI is the only door, and writes only in the leaf's folder.           |
| I14 | The approval "is said in the chat" (two skills) versus an app whose page carries the developer's inputs.                                | D23, with the chat as second way; one stamp.                                     |
| I15 | Checks run before the reviews (workflow), but the reviews add commits.                                                                  | D19.                                                                             |
| I16 | An approved plan cannot change (P3), but reality changes it.                                                                            | § 9.8: draft again, launched leaves locked, no new launch until approved.        |
| I17 | "Verify the merges with gh when the user says they are merged" versus an app that sees merges.                                          | § 11.5: observed; the message is no longer needed.                               |
| I18 | Jira statuses "follow progress without asking", but who knows the progress?                                                             | § 11.6: computed; the orchestrator runs one command.                             |
| I19 | The mock-up's data broke the target-branch and needs rules.                                                                             | Corrected in the mock-up (§ 16.9, item 8).                                       |

### 20.2 What remains weak

| #   | Risk                                                                                                                                                                                                                                                          | What limits it                                                                 | What would remove it                                                 |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------------- |
| R1  | The checklist needs the agent to call the CLI. An agent that ignores its brief leaves steps `waiting`.                                                                                                                                                        | the gate; the fixed brief; drift `step-out-of-order`; the orchestrator's check | hooks of the tool, per adapter, later                                |
| R2  | GitHub cannot tell the developer from an agent: same account. "Ready" is attributed to the developer by rule.                                                                                                                                                 | the brief forbids it; drift `changed-after-ready`                              | a bot account for agents                                             |
| R3  | Attested steps, and the plan's review, can be written to please the checker.                                                                                                                                                                                  | cross-checks; the marks say "attested"                                         | the orchestrator running the review itself (`review.byOrchestrator`) |
| R4  | The regression proof (pixel diff) is a number in a report.                                                                                                                                                                                                    | the developer sees the captures in the PR                                      | computing the diff in the CLI                                        |
| R5  | Polling GitHub every 30 s.                                                                                                                                                                                                                                    | one query per plan; only while someone watches; shared cache; back-off         | webhooks, out of reach for a local app                               |
| R6  | `wait` needs the orchestrator's session to be alive and able to run a command for several minutes. Smaller than first thought: in Claude Code an agent's end already reaches the orchestrator, so `wait` only carries the page's inputs and GitHub's changes. | timeout and re-run; the inbox keeps everything until consumed                  | the tool's own notification mechanism, per adapter                   |
| R7  | One developer, one clone. Two developers on one story would each have their own plan folder.                                                                                                                                                                  | out of scope, stated                                                           | a shared plan folder; not planned                                    |
| R8  | Estimates are a model's guesses; rule L3 checks a guess.                                                                                                                                                                                                      | `over-estimate` drift; the target and the limit are checked on the real diff   | nothing: it is an estimate                                           |
| R9  | The base stylesheet is copied from another plugin and can drift.                                                                                                                                                                                              | the token test (§ 16.1)                                                        | a shared package, against D2                                         |
| R10 | A lot is built before the first value: no follow without a plan.                                                                                                                                                                                              | M2 delivers the Plan view alone, useful by itself                              | —                                                                    |

### 20.3 Verdict

The design holds together around one idea: **one plan folder, one pure function that turns it plus git plus GitHub into a state, and that state read by three readers** — the page for the developer, `next` and `wait` for the orchestrator, `gate` for the agent. Every inconsistency above came from a second place where the truth was kept (a tree file, a browser, a session's memory) or from promising more certainty than the proof gives. Both are settled by naming one place and two levels of proof.

Against the main rule — it must add value to development — what GitHub does not give, and this does:

1. what waits for the developer, across every PR of a story, in one list;
2. a plan that was checked by rules before any agent ran, and the gap between that plan and what happened;
3. proof, step by step, of what each agent did before its PR reached review;
4. questions that cannot be lost, with their answers kept as given.

What it must not become: a second GitHub. § 1.1 and D4 are the guard.

The two real weaknesses are R1 and R2. Neither breaks the app; both mean the checklist is evidence, not a guarantee, and the page says so.

---

## 21. Open questions for the developer

None at design time. The questions raised while building M1 are in § 25.2.

Settled on 2026-11-27:

| Question                                   | Answer                                                  | Decision |
| ------------------------------------------ | ------------------------------------------------------- | -------- |
| The name                                   | `pr-tree`, `.pr-tree/`, `/pr-tree-plan`, `/pr-tree-run` | —        |
| The size of a leaf                         | added or modified lines; a target and a limit           | D21, D38 |
| How the plan is approved                   | a button in the page, or in the chat                    | D23      |
| A commit after "ready"                     | the review goes back to the developer                   | D32      |
| Who reads and moves Jira                   | scripts only                                            | D42      |
| Applying an answer                         | the orchestrator may make a small change itself         | D43      |
| Who reviews the code first                 | the agent                                               | D44      |
| Queue order                                | answer, pick a wave, merge, review                      | D45      |
| Single-leaf sub-task among multi-leaf ones | targets main                                            | D46      |
| Where preferences live                     | `~/.config/pr-tree/`, overridden per clone              | D47      |
| The plan's review by a fresh agent         | required by default                                     | D41      |

What remains to settle is not a choice but a check: the list "to verify against documentation before coding" of § 18.

---

## 22. From the workflow spec to this spec

| Workflow spec                                                   | Here                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 1 Goal; when to use it                                        | § 1; rule N2; the plan refuses a single-leaf story only by having nothing to parallelize (a warning)                                                                                                                                                                      |
| § 2 Inputs: breakdown agreed, sizes                             | § 9: the plan and its approval                                                                                                                                                                                                                                            |
| § 2 UI leaves need approved inventory and specs                 | rule L4; § 9.3                                                                                                                                                                                                                                                            |
| § 2 Explicit authorization, never assumed                       | § 9.6; quoted in briefs § 10.2                                                                                                                                                                                                                                            |
| § 3 Roles                                                       | § 3; § 4.2 (who writes what); § 14.1 (what the orchestrator never does); § 10.2 (forbidden)                                                                                                                                                                               |
| § 4.1 Plan the lanes                                            | § 9.2 (`lane`, `owns`, `needs`), rules F1, F2, N1, N2                                                                                                                                                                                                                     |
| § 4.1 step 4: hand-over; agents at a time                       | § 6.3, D89                                                                                                                                                                                                                                                                |
| § 4.2 A wave                                                    | § 11.2; `slots`; `pick-wave`                                                                                                                                                                                                                                              |
| § 4.2 step 2: feature branches, story branch                    | § 9.4; § 8.6; `pr-tree branch`                                                                                                                                                                                                                                            |
| § 4.2 step 3: launch                                            | § 11.2; § 14.3                                                                                                                                                                                                                                                            |
| § 4.2 step 4: update the tree and Jira                          | automatic (state); § 11.6                                                                                                                                                                                                                                                 |
| § 4.2 step 5: read the report, PR state, risky diffs, questions | § 8.5 steps 9 and 11; § 11.4                                                                                                                                                                                                                                              |
| § 4.2 step 5: cancelled CI; lockfile                            | § 8.5 step 10                                                                                                                                                                                                                                                             |
| § 4.2 step 6: verify merges, next wave                          | § 11.5; `pick-wave`                                                                                                                                                                                                                                                       |
| § 4.3 steps 1–9                                                 | § 8.5 steps 1–9; § 11.3                                                                                                                                                                                                                                                   |
| § 4.4 Jira                                                      | § 11.6                                                                                                                                                                                                                                                                    |
| § 5 The brief                                                   | § 10                                                                                                                                                                                                                                                                      |
| § 5 "Decided, don't reopen"                                     | `Leaf.decided`; `decidedInBrief` in findings                                                                                                                                                                                                                              |
| § 5 Source to copy and known defects                            | `Leaf.sourceToCopy`                                                                                                                                                                                                                                                       |
| § 6 No regression                                               | `regressionProof`; `sharedFilesTouched`; `orchestrator-check`; panel "No regression"                                                                                                                                                                                      |
| § 6 Follow the drawing                                          | fixed brief; `designerDraft`; `Check.drawingDepartures`                                                                                                                                                                                                                   |
| § 6 A subagent's message is not the user's approval             | § 9.6; § 10.2 (authorization, held back); `run-held-back`                                                                                                                                                                                                                 |
| § 6 At most N agents                                            | `slots`; `launch` refuses; follow-ups take a slot                                                                                                                                                                                                                         |
| § 6 Everything goes in the tree file                            | D25                                                                                                                                                                                                                                                                       |
| § 7 What went wrong                                             | row 1: fixed brief (§ 10.1). Row 2: `drawingDepartures`. Row 3: authorization quoted, `heldBack`. Row 4: findings `target` rule. Row 5: `setup` commands per package. Row 6: outside this spec (a fix in the screenshots plugin). Row 7: rule S1. Row 8: findings `note`. |
| § 8 Models per task                                             | `settings.tools.<tool>.models`; § 14.3                                                                                                                                                                                                                                    |
| § 9 Open points                                                 | 1: D12. 2: `review.byOrchestrator`, off (D44). 3: `brief-fixed.md`. 4: `pr-tree cleanup`. 5: D22.                                                                                                                                                                         |

---

## 23. What the real sessions and the older plan changed

### 23.1 From the two sessions

| Seen in the sessions                                                                           | Effect here                                                          |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Branches are named `NC-1436-influxdb-leftovers`, worktrees `NC-1394-1436`                      | D33; `Leaf.slug`; § 5.3, § 5.4                                       |
| The orchestrator sends messages to running agents and resumes finished ones                    | D34; § 11.4; § 14.3                                                  |
| A background agent's end notifies the orchestrator, with tokens, tool uses, duration           | `--usage`; R6 reduced; cost in the panel and the retrospective       |
| A stacked PR's base is the leaf it needs; the orchestrator retargets it after the merge        | items `retarget`, `update-stacked`; the "where we are" block says it |
| Reports also list the files touched, the choices the brief left open, what the brief got wrong | `Report` fields                                                      |
| Questions to the developer put the recommended option first                                    | D39                                                                  |
| Jira is used through the tool's connector; a transition by name failed on a story              | `settings.jira.statuses` per issue type; scripts only (D42)          |
| An agent's question concerned a later leaf, and was written into that leaf's tree item         | `brief-note` (§ 11.4)                                                |
| The developer stopped a mid-work quiz about workflow improvements                              | D40; § 11.8                                                          |
| A 60-line contract leaf held two agents while it waited for its merge                          | the queue says how many leaves an item blocks                        |
| The briefs share one skeleton, whatever the leaf                                               | appendix A                                                           |

Seen and deliberately **not** built in: the size of the report (a 5-line summary first) and the depth of the simplify step by diff size are pending ideas of the NC-1394 retrospective; the page already gives the short view of a leaf, and the simplify depth belongs to the repo's prompt or to the tool.

### 23.2 From `dev-workflow-plan.md`

Taken:

| In the older plan                                                                                                                 | Here                                         |
| --------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| § 2: 300 lines aimed at, 400 accepted with no evident cut, cut above; styles, moved lines and big JSON configuration do not count | D38; § 8.7; `lineCap.excluded`; `movedLines` |
| § 4: the commit table cites commits by title, because ids change when a stacked branch is brought up to date                      | D35                                          |
| § 4: a PR's description opens with "where we are"                                                                                 | D36; `pr-tree pr-context`                    |
| § 9 step: a correction is carried to the branches stacked above                                                                   | item `update-stacked`                        |
| § 7: the e2e stack and the local test databases exist once per machine                                                            | D37; rule X1                                 |
| § 2: questions as choices, the recommendation first                                                                               | D39                                          |
| § 2, § 8: a deliverable carries its fingerprint and is never rewritten by a later step                                            | already P3, P4                               |

Not taken, because the workflow spec replaced it: one single line of branches per feature with no parallel work inside it; the agent marking its PR ready after its own review (here the developer does, D18); "Claude does not watch GitHub, you say when it is merged" (here merges are observed).

Not taken, by the developer's choice on 2026-11-27: a cap on the PRs waiting for review.

Taken after a second look: the review of **the plan** by a fresh agent before the developer reads it (older plan, step 7; D41; § 9.9). It is not the PR's self-review, which exists separately (step `pr`).

Outside this app: the steps before the breakdown (understanding the need, the round trip with the designer, the backend catalogue, the backend plan), the test strategy chosen ticket by ticket, the videos of end-to-end tests. The plan's `tests` and `doneWhen` fields are where their results land.

---

## Appendix A — the default `brief-fixed.md`

Drawn from the 22 briefs of the two sessions. Words in `{braces}` are slots filled by `pr-tree brief`. Lines marked _(repo)_ are examples from navixis that each repo rewrites; everything else is the default text.

```markdown
You write ONE leaf of the story {story.key} ({story.title}) and deliver it as a draft PR.
{siblings: "Another agent writes a sibling leaf ({id}, {title}) at the same time in another worktree."}
You cannot ask questions mid-way: when in doubt, stop at that point, finish what the doubt
does not affect, and report the question with its options.
Reply in {language.reply}; code comments in {language.comments}; PR body in {language.prBody}.

## Where

- Worktree: `{worktree}`, branch `{branch}`, created from `{base}`. Work ONLY there.
- Never touch the main checkout `{mainCheckout}`, except through the `pr-tree` command and to
  read the files this brief lists. Never `git stash`.
- {stacked: "Your PR is STACKED: base `{parentBranch}` (PR {parentPr}, not merged yet), so its
  diff shows only your work. The orchestrator retargets it to `{target}` once {parentPr} is
  merged."}
- {notStacked: "The PR targets `{target}`."}

## Context

{leaf.context}

Already on your base branch:
{exports of the leaves it needs: file, names, signatures, traps}

## The leaf: {leaf.ticket} « {leaf.title} »

Done when (verbatim from the ticket): « {leaf.doneWhen} »

{leaf.purpose}

Files you own: {leaf.owns, each with create or modify}
Tests expected: {leaf.tests}

{sourceToCopy: "Source to copy: `{ref}`. Leave out: {leaveOut}.
Fixes versus that source (it has these defects; do not copy them):
{knownDefects, numbered: defect → fix}"}

Files you must NOT create or edit: {paths owned by other leaves}{repo's protected paths}
(if one needs a change, stop and report).

Size: aim under {lineTarget} added or modified lines ({excluded} excluded), weighted:
{weights}; expected ~{leaf.estimateLines}. Between {lineTarget} and {lineLimit}: cut the leaf yourself if the cut
is evident, otherwise go on and say in the report why not. Over {lineLimit}: stop and report.
`pr-tree lines` prints the count.

## Decided, don't reopen

Skip a simplify or review finding against any of these in one line, without weighing it.
{leaf.decided}
{briefNotes: answers the developer gave to earlier questions that concern this leaf}

## No regression (mandatory)

{repo: what must not change, e.g. "Organizations without the flag keep the current editor
exactly: <paths>."}
Prove it in the PR: the existing tests of the untouched area are green, and the description
lists the files you touched. If you touch a file you do not own, say why in the PR.
{regressionProof: "You change a shared component: the PR carries before / after captures with
their pixel diff."}

{ui: "## Design (follow the drawing)

Design links: {leaf.specs.designLinks}
Approved specs, for reading only: `{leaf.specs.file}`, sections {leaf.specs.components}.
A case the drawing does not cover, or a review finding that departs from it: do not apply it.
Report it as a question, with a draft comment for the designer.
{repo: skills to load, departures already approved}"}

## Rules to read first

{repo: rule files and memory files}

## Steps, in order

Each step is recorded by a command or read from git and GitHub. Do them in this order.

1. Setup: `pr-tree run setup`.
2. {ui: "\"Before\" captures of the existing stories, BEFORE editing any file:
   `pr-tree capture before <folder>`."}
3. Code and tests. One commit per task: `{commitPattern}`, the why in the body.
   {forbiddenTrailers: "No `{trailer}` trailer."} No two commits with the same title.
4. Checks: `pr-tree run checks`.
5. Simplify: `pr-tree step simplify start`, then {tool.steps.simplify} on your diff. Apply what
   is right, one commit per kept finding; list the skipped ones with the reason. Write the
   findings file and register it: `pr-tree findings simplify <file>`.
6. Review: `pr-tree step review start`, then {tool.steps.review}, from inside the worktree,
   with the diff against `{base}` as explicit target. Same rules.
   `pr-tree findings review <file>`.
7. If you committed since the checks: `pr-tree run checks` again. Then `pr-tree gate`.
   Do not open the PR if the gate fails.
8. PR: `pr-tree pr-context` gives the block to paste at the top of the description. Open the
   PR as a DRAFT with base `{prBase}`, through {tool.openPr} (never a bare `gh pr create`).
   {repo: title pattern, labels, body sections, the commit table "Parcours des commits"}
   Let the self-review be posted on the PR. For each valid finding: one commit, a reply in
   its thread (fixed how, or why not), then resolve the thread. A thread stays open only when
   it holds a question for the developer.
   Never link or mention a local-only file (plans, inventories, specs) in the PR.
9. {ui: "Captures in the PR description, through {tool.screenshots}, without asking: the
   developer's authorization below covers it. {repo: widths, how to run the app}"}
   {notUi: "No screen: the description says there is nothing to capture."}
10. Final report: write it and register it with `pr-tree report <file>`. It is your last act.

## Authorization (the developer's own words, for this plan)

On {approval.at} the developer approved this: « {approval.authorization} »
So you may commit, push `{branch}`, open its draft PR, post the self-review, reply to and
resolve its threads{ui: ", and put captures in its description"}.
Forbidden: merging; marking the PR ready for review; pushing any other branch; force-push;
`git stash`; the main checkout; the issue tracker; the design tool;
{repo: e.g. "any write on a database or an InfluxDB"}.
If a skill still refuses without the developer, do not insist: write the exact command in
`heldBack` of the report.

## When in doubt

Stop at that point, finish what the doubt does not affect, and report the question with a title
of a few words that names what is to decide, and 2 to 4 concrete options, the one you recommend
first.
A question shows what it is about, for the developer to decide from the page:
{ui: "at least one image of the screen as it is today (`pr-tree capture question <image>`, then
`images`: `{ label, file }`) and one link to the design concerned (`links`:
`{ label, url, \"kind\": \"design\" }`)"}{notUi: "at least one text in `excerpts`
(`{ label, text }`): the code concerned, a route's answer before and after, the output of a test
or of a command"}; `pr-tree report` refuses it otherwise. Other links (a code line, a PR thread,
a ticket) go in `links`. When an option takes a few lines to try, try it, attach
{ui: "an image of the screen it gives"}{notUi: "an excerpt of what it gives"} with the option's
index in `option`, then undo the trial: none of it stays in your commits.

## Final report

The fields of the report file: PR URL; size; files touched; exported names with signatures;
test names; check results; simplify, review and self-review findings applied and skipped with
the reason; every lockfile change to a package this leaf does not own; the choices this brief
did not settle and what you chose; open questions with their options and what each shows; what
slowed you down or
what this brief got wrong, one line each.
```

What is **not** in the fixed text, on purpose: any description of the domain, any file name, any function name. Those come from the plan, so that a brief cannot drift from what was approved.

---

## 24. Rules for the implementation

Given by the developer on 2026-11-27. They bind whoever writes the code, person or agent.

### 24.1 Where

A branch of the repository `claude-plugins` (the one that holds `figma-component-inventory`), in a new folder `plugins/pr-tree`. Nothing of the two existing skills is edited.

### 24.2 Tests and coverage

- **100 % coverage, measured with istanbul**: statements, branches, functions and lines, on every file under `scripts/`. The check runs with the tests and fails under 100 %. A line that truly cannot be reached in a test (the last line of `cli.mjs` that calls `process.exit`) is excluded by an istanbul comment that says why, never by a lower threshold.
- **Backend** (the CLI, the core library, the server):
  - _unit tests_ for every pure module of `lib`, `computeState` first;
  - _functional tests_ that run the real thing: each command of § 15 run as a process against a git repository built in a temporary folder, with `gh` and Jira replaced by recorded answers; the server started on a free port and called over HTTP, the event stream included, and each refusal of § 12.3 and § 12.5.
- **Frontend** (the page):
  - _unit tests_ for its logic, kept in pure modules (`texts.js`, `compose.js`, `stateStore.js`) so that it can be tested without a document;
  - _UI tests with jsdom_ for each part of the screen: given a state, the part draws what § 16 says; a click, a pick, a key does what § 16 says; the bar sends the items of § 12.3.
- **Playwright**, at the implementer's judgement, for what jsdom cannot show: the layout at the three widths of § 16.8, the fixed bar, the focus order, the notification permission. Not part of the coverage figure.

What this changes in § 2, P7: "no runtime dependency" stands. **Development dependencies are allowed**: istanbul's command (`nyc`) and jsdom, and Playwright if used. The two existing skills have none; this plugin gets its own `package.json` for them.

One point to settle on the first day: the code is ES modules run by `node --test`, and istanbul instruments them through a loader hook. If that proves unworkable, the fallback is `c8`, which produces istanbul's reports from Node's own coverage; it is a change of tool, to be agreed with the developer, not taken silently.

### 24.3 Size of a file

No file over 600 lines, tests included. A file that grows past it is split by responsibility (one job per module), not cut in two at an arbitrary line. The exception is a file whose length is not complexity, by the implementer's judgement and said in a comment at its top: the dictionaries of texts, a recorded fixture.

### 24.4 Review rhythm

After about 1,000 changed lines (lines only moved, or files only moved, do not count), run the simplify step and the code review of the tool in use (`/simplify` and `/code-review` in Claude Code), and apply what is right, one commit per kept finding. `pr-tree lines`, once it exists (M1), gives the count.

### 24.5 Order

The six steps of § 18, in order. Each ends with: the tests green at 100 % coverage, the type check clean, no file over the size, a simplify and a review since the last 1,000 lines, and the step's acceptance of § 18 shown on a real story or on the fixtures taken from the two sessions.

---

## 25. M1 as built: departures and open questions

Written 2026-11-27, when M1 (§ 18) was finished on the branch `pr-tree`. The sections above are left as they were written. This section records where the code departs from them or fills a gap they left, and what is still to settle. Until the developer decides to fold a departure into its section (§ 25.2, first question), **this section wins over the one it names**.

### 25.1 Departures and gaps filled

| Amends             | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Why                                                                                                                                                                                                                                             |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 8.7, § 8.9, § 15 | An agent declares its moved lines **before the gate**: `pr-tree lines --moved <n>`, kept in `leaves/<leaf>/moved-lines.json` (attested). The size compared with the target and the limit is the count minus that number. The report's `movedLines` must equal it; `--moved 0` takes a declaration back.                                                                                                                                                                                                                                                                                            | As written, moved lines were declared only in the report, written after the PR, while a leaf over the limit fails the gate, which comes before the PR: such a leaf could never open its PR. Decided by the developer on 2026-11-27 (D48 below). |
| § 15               | Exit code **4**: a setup or check command of the settings failed.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Code 1 is an unexpected error: a caller could not tell wrong code from a crash of pr-tree.                                                                                                                                                      |
| § 8.5 step 4       | `checks` stays `waiting` when every command of the last run was skipped (a package with no check command at all has nothing to wait for). `pr-tree run checks` is refused while a tracked file holds an uncommitted edit.                                                                                                                                                                                                                                                                                                                                                                          | A skipped command is not a pass; a run is recorded for the commit the worktree is on, and must check what that commit holds.                                                                                                                    |
| § 8.9              | Besides steps 1 to 6, the gate refuses: the commits that came after the last commit a review had in its diff and that are no kept finding's commit ("commits no review saw"); a tracked file with an uncommitted edit. Once open, it names the files Git neither tracks nor ignores, which the PR will not hold, without refusing.                                                                                                                                                                                                                                                                 | Steps 5 and 6 are done once their file is accepted, so work committed after the reviews passed unseen. Untracked files only warn: the agent's own findings and report files sit untracked in its worktree.                                      |
| § 8.4              | A kept finding's commit is named by no other kept finding **of either findings file**. Only kept findings are held to the commit rules. A shortened hash has at least 7 characters.                                                                                                                                                                                                                                                                                                                                                                                                                | "Named by no other finding" read across both steps; a skipped finding may quote a commit.                                                                                                                                                       |
| § 8.3              | `pr-tree step <id> start` accepts only the steps an agent does and a file proves (`captures-before`, `simplify`, `review`, `report`). `pr-tree capture before` is refused for a leaf that has no such step.                                                                                                                                                                                                                                                                                                                                                                                        | A marker on `merged` would have shown the developer's step as running.                                                                                                                                                                          |
| § 5.2, § 11.2      | Each line of `launches.jsonl` carries `leaf`, `at`, `slot`, `briefHash`, `kind`, `branch`, `worktree` and `base`: the ref the branch was created from, against whose merge base the diff and the size are measured. A leaf id must match `[0-9]+(\.[0-9]+)*` in the plan and in the register.                                                                                                                                                                                                                                                                                                      | § 5.3 needs the branch; the size needs a base. The id names folders the commands write in.                                                                                                                                                      |
| § 5.3              | The main checkout is the parent of `git rev-parse --git-common-dir`, resolved against the current folder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Works on every Git version; `--path-format` is not needed.                                                                                                                                                                                      |
| § 6.1              | Every placeholder value is shell-quoted (`{mainCheckout}` and `{package}` too). `{testFiles}`: the changed test files, and the test files that carry the name of a changed file in its folder (`day.test.tsx` beside `day.tsx`). Exclusion globs match a whole path from the repo's root: `**/` any number of folders, `**` any depth, `*` anything but a slash, `?` one such character. `settings check` refuses unknown fields, unknown placeholders, and preferences that contradict each other or the settings (target over limit, zero agents at a time, a tool the settings do not declare). | A path with a space broke `cp {mainCheckout}/…`; "beside" needed a definition; a misspelt setting must not be ignored silently.                                                                                                                 |
| § 8.2              | An attested file's `acceptedAt` is the time the CLI wrote it in the leaf's folder.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Nothing else dates it.                                                                                                                                                                                                                          |
| § 24.2             | Coverage: `nyc` with a loader hook of the plugin's own (`tests/coverage/`, built on `istanbul-lib-instrument`), registered with `node --import` by absolute path.                                                                                                                                                                                                                                                                                                                                                                                                                                  | The published hook `@istanbuljs/esm-loader-hook` fails in a command run from another folder, which every functional test does. Still istanbul; `c8` was not needed.                                                                             |
| § 18               | M1's acceptance can be watched with `tests/demo/core-demo.sh`, which plays an agent's journey in a throwaway repo; `tests/agentJourney.test.mjs` asserts it.                                                                                                                                                                                                                                                                                                                                                                                                                                       | —                                                                                                                                                                                                                                               |

Deliberately not built in M1, each marked `TODO:` in the code: the rules of § 9.5 and the approval's hash (a plan counts as approved as soon as it holds `approval`), M2; steps 7, 8 and 10 to 13, the report's `prUrl` beyond its form and its `lockfileChanges`, M3; creating the report's questions, ending a launch with `--end`, M4. `plan.json` and `launches.jsonl` are written by hand until then.

Decision added to § 19:

| #   | Decision                                                                                                                                                       |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D48 | Moved lines are declared before the gate (`pr-tree lines --moved <n>`), taken off the size compared with the target and the limit, and repeated in the report. |

### 25.2 Open questions

| #   | Question                                                                                                                                                                                                                                                                                                                                                                          | Blocks                |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| Q1  | Fold the rows of § 25.1 into the sections they amend, or keep this section as the record?                                                                                                                                                                                                                                                                                         | nothing               |
| Q2  | Add `pr-tree` to the repository's `.claude-plugin/marketplace.json` now, or once it is usable end to end (M5)?                                                                                                                                                                                                                                                                    | installing the plugin |
| Q3  | M2's acceptance re-enters the NC-1499 breakdown as `plan.json`: take it from the orchestrator session of 2026-11-26, or from another source?                                                                                                                                                                                                                                      | M2                    |
| Q4  | Which approved `specs.md` can be anonymized as the fixture of `plan init --specs`?                                                                                                                                                                                                                                                                                                | M2                    |
| Q5  | Jira in M2: `JIRA_EMAIL`, `JIRA_TOKEN` and the site's URL for the one real call of § 18, or M2 without Jira (specs files only)?                                                                                                                                                                                                                                                   | M2                    |
| Q6  | Should the gate refuse, rather than name, untracked files that are not ignored? It would require the agents to write their findings and report outside the worktree, or the repo to ignore them.                                                                                                                                                                                  | nothing               |
| Q7  | Change 1 of § 26.2: is the smoke run a step of its own, with a proof (a command the CLI runs, like `checks`), or only a line of the report (attested)?                                                                                                                                                                                                                            | the report's summary  |
| Q8  | Change 3 of § 26.2: what makes a leaf a "quick review": its kind (`contract`), its size under a threshold, the leaves it blocks, or a mix?                                                                                                                                                                                                                                        | the queue's tag       |
| Q9  | Change 4 of § 26.2: how is a leaf written by the orchestrator proven, when it has no worktree of its own, no branch and no PR, and is left uncommitted? (a) its own hand-over `uncommitted`, with only the steps that make sense without a PR; (b) it still gets a branch and a PR, only the agent is skipped; (c) it is not a leaf: the plan merges it into a neighbouring leaf. | change 4              |
| Q10 | Change 4 of § 26.2: the threshold (about 80 lines) is an estimate in the plan, so a plan setting or a preference? And what if the real size passes it?                                                                                                                                                                                                                            | change 4              |

Answered by the developer on 2026-11-27, except Q4: see § 26.3.

### 25.3 Known limits found while building M1

Added to § 20.2:

| #   | Risk                                                                                                                                                                                           | What limits it                                                                               | What would remove it                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| R11 | The `report` step stays done when the branch changes after the report: its size and files are compared once, when it is registered. Findings, by contrast, are re-checked at each computation. | `status` shows the measured size beside the report's; the gate refuses commits no review saw | re-checking the report in its step's rule, with follow-up launches (M4)      |
| R12 | An accepted file that was damaged on disk makes `status`, `gate` and `report` stop with exit code 1 and a stack trace.                                                                         | only the CLI writes these files                                                              | reading them through their shape check, and writing through a temporary file |

---

## 26. Changelog

Edits made to this spec after its implementation started, newest last. Each entry gives its date, what it adds or changes, and the sections it touches. The sections themselves keep their first text unless an entry says it was rewritten: where they disagree, the entry wins.

### 26.1 2026-11-27 — M1 built: departures and open questions

§ 25 added; § 21 points to § 25.2 for open questions; a note under the title points here.

### 26.2 2026-11-27 — Four improvements kept from the NC-1394 retrospective

Source: the retrospective of the story NC-1394 (4 leaves, 4 agents, about 120,000 to 160,000 tokens per agent), written by the developer. They are **to be built**; none is built yet. They reverse what § 23.1 says it "deliberately did not build" (the report's summary, the simplify depth): that sentence no longer holds.

**Change 1 — The agent's report opens with a five-line summary.**

- Rule: the first thing the orchestrator and the developer read of a report is five lines: the PR's URL, the diff's size, the state of the CI and the checks, the result of the smoke run, and the decisions the developer must take ("none" when there is none). The details come below.
- Why: a 60-line leaf produced a report of about 100 lines; on the last leaf, where the summary was tried at the top, the decisions to take were visible at once.
- Touches: § 8.5 step 9 (the report), § 10.2 and appendix A (the brief asks for it), § 16.4 (the panel shows it first). Most of the five lines can be **composed by a script** from what is already known (the PR's URL, the size, the checks, the questions): `pr-tree report` would print the summary on acceptance rather than trust the agent's. The smoke run is the new fact: see Q7.

**Change 2 — The simplify step scales to the diff.**

- Rule: under about 100 changed lines, `simplify` runs one reviewer covering the four angles of the step (reuse, simplification, efficiency, altitude) instead of four reviewers.
- Why: on a 60-line leaf, four reviewers found nothing worth applying.
- Touches: § 7.2 (the tool's name for the step may depend on the size), § 10.2 and appendix A (the brief says which form to run, from `pr-tree lines`), § 6.1 (`steps.simplify.singleReviewerUnder`, a number of lines). The proof does not change (§ 7.3): one findings file, whose `note` says the angles were merged, as in WF § 7.

**Change 3 — The contract leaf is flagged as a quick review.**

- Rule: when a leaf that blocks the next wave (types, signatures, shared helpers) opens its PR, the orchestrator tells the developer that it is small and unblocks the next wave, in its message and in its closing line.
- Why: a 60-line PR held two agents back until the developer reviewed it.
- Touches: § 13.3 already orders a `review` item by the leaves it unblocks and shows "bloque 2 feuilles"; what is new is a **quick-review tag** on the item (with the size), its place in `pr-tree next` (§ 11.1) so that the orchestrator says it, and in `run.md` (§ 14.1). Which leaf gets the tag: Q8.

**Change 4 — Small leaves are written by the orchestrator, not by an agent.**

- Rule: a leaf under about 80 lines is written by the orchestrator itself and left uncommitted for the developer's review, while agents write the bigger leaves.
- Why: an agent costs about 120,000 tokens even for a 60-line leaf (setup, checks, reviews, PR), more than the work is worth.
- Touches, and what it contradicts as written:
  - § 1.1 and § 6.3: version 1 has one hand-over, `draft-pr`. This leaf has none: it is uncommitted.
  - § 3 and § 14.1: the orchestrator "never writes a leaf's code while an agent owns it"; here no agent ever owns the leaf.
  - § 5.3, § 8, § 8.9: an agent command finds its leaf from the launch register and a branch, and the steps are proven on that branch and its PR. A leaf with neither has no proof as specified.
  - § 9.2: the plan needs to say who writes the leaf (a field such as `writtenBy: "agent" | "orchestrator"`), and § 9.5 a rule on its estimate.
  - § 13.2: such a leaf needs statuses of its own ("à relire, non committée").
- How to build it is open: Q9 and Q10.

Where each change lands in § 18: change 1 in the report already built (M1 code) and in the brief (M5); change 2 in the brief and the Claude Code adapter (M5); change 3 in the queues (M4) and the page (M3, M4); change 4 in the plan (M2) and the loop (M4), once Q9 is answered.

### 26.3 2026-11-27 — Answers to the open questions of § 25.2

The developer answered Q1 to Q3 and Q5 to Q10. Q4 stays open: the developer will write a new `specs.md`, for work still to do, to serve as the fixture of `plan init --specs`.

| #   | Answer                                                                                                                                                                                                                                                                                                                                   | What it changes                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Q1  | § 25 is kept as the record of M1's departures; the sections it amends are not rewritten.                                                                                                                                                                                                                                                 | Nothing: § 25 wins over the sections it names, as it says.                                                                                                                                                                                                                                                                                                                                   |
| Q2  | `pr-tree` is added to `.claude-plugin/marketplace.json` when M5 is delivered.                                                                                                                                                                                                                                                            | § 18, M5: one more thing to deliver.                                                                                                                                                                                                                                                                                                                                                         |
| Q3  | M2's acceptance uses the NC-1499 breakdown taken from the orchestrator session of 2026-11-26, anonymized.                                                                                                                                                                                                                                | § 18, M2.                                                                                                                                                                                                                                                                                                                                                                                    |
| Q5  | M2 does not read Jira: it starts from a `specs.md` and the plan as entered. Jira's first real call comes with `jira sync`, in M4.                                                                                                                                                                                                        | § 18: M2 no longer needs Jira; § 9.3's `--jira` is built in M4.                                                                                                                                                                                                                                                                                                                              |
| Q6  | The gate names the untracked files that are not ignored, and never refuses on them.                                                                                                                                                                                                                                                      | Nothing: as built (§ 25.1).                                                                                                                                                                                                                                                                                                                                                                  |
| Q7  | The smoke run is a step proven by a command, like `checks`: a leaf of the plan may give its smoke command (`smokeRun`), and `pr-tree run smoke` runs it from the worktree's root and records it (observed). The report's summary (§ 26.2, change 1) takes its result from there.                                                         | § 9.2: `Leaf.smokeRun?: string`. § 8.1: a step `smoke` after `checks`, for the leaves whose plan gives a command; it must pass on the branch's last commit, as `checks`. § 8.9: the gate waits for it. § 15: `run smoke`.                                                                                                                                                                    |
| Q8  | A `review` item of the developer's queue is tagged quick when other leaves wait for the leaf's merge and its diff is under 100 lines; the number is a preference of the developer (`quickReviewUnder`, default 100), like the line target.                                                                                               | § 13.3, § 16.4 (the tag on the card), § 6.2 and § 6.3.                                                                                                                                                                                                                                                                                                                                       |
| Q9  | A small leaf written by the orchestrator keeps its worktree, its branch, its draft PR and every step: only the agent is not launched. The orchestrator records the steps with the same commands and passes the same gate. The economy is the agent's own cost.                                                                           | § 9.2: `Leaf.writtenBy: "agent" \| "orchestrator"`, default `agent`. § 11.2: `pr-tree launch` records the launch with no agent to start. § 3 and § 14.1: the orchestrator may write a leaf no agent owns. § 26.2 change 4's contradictions with § 1.1, § 5.3, § 8, § 8.9 and § 13.2 no longer arise: the hand-over stays `draft-pr`. The "left uncommitted" of the retrospective is dropped. |
| Q10 | The size under which a leaf goes to the orchestrator is a preference of the developer (`orchestratorLeafUnder`, default 80 estimated lines), copied into the plan's settings and frozen at approval. A leaf that passes it in reality stays with the orchestrator, and the drift is shown (§ 13.5, a new kind `over-orchestrator-size`). | § 6.2, § 6.3, § 9.5 (a rule: `writtenBy: "orchestrator"` only under that size), § 13.5.                                                                                                                                                                                                                                                                                                      |

Decisions added to § 19:

| #   | Decision                                                                                             |
| --- | ---------------------------------------------------------------------------------------------------- |
| D49 | M1's departures stay recorded in § 25; the sections they amend are not rewritten.                    |
| D50 | The smoke run of a leaf is a command the plan gives and the CLI runs: an observed step.              |
| D51 | A quick review is a review of a leaf others wait for, under a size the developer sets.               |
| D52 | A leaf the orchestrator writes goes through the same branch, steps, gate and draft PR as an agent's. |
| D53 | M2 starts without Jira; Jira is read and moved from M4.                                              |

### 26.4 2026-11-27 — A cheaper model writes, a stronger one reviews

Decided by the developer. Until now the orchestrator and every agent ran on Opus (§ 14.3). The code and `simplify` are most of a leaf's work, on a small diff with a precise brief: Sonnet is enough there, and costs less. The review is where a stronger model finds the bugs a weaker one lets through. A weaker agent cannot skip a step unseen, since the gate checks them (§ 8.9).

- **One agent per leaf still does everything**, on the model `agent` (Sonnet by default for Claude Code). At the `review` step it starts its reviewers on the model `review` (Opus by default), then sorts their findings, commits each kept one and writes the report itself.
- **Settings**: `tools.<tool>.models` gains `review`, the model of the reviewers an agent starts at the `review` step. Absent, the reviewers run on the agent's model. Claude Code defaults: `{ "orchestrator": "opus", "agent": "sonnet", "review": "opus" }`. The reviewer of the plan (§ 9.9) keeps the `agent` model unless a later edit says otherwise.
- **Brief**: the step `review` of the brief names the model to give the reviewers (for Claude Code, `model: opus` on each reviewer the agent starts, including those `/code-review` starts).
- **Level of proof**: no script can see which model reviewed. The findings file may say it (`reviewModel`, attested); the checklist shows it as the agent's statement, never as observed (P10).
- **To check on a real leaf before relying on it**: that the reviewers `/code-review` starts from a Sonnet agent run on Opus when the brief asks, and do not take the model of the agent that starts them. If they do not, the fallback is a reviewer agent on Opus, started by the agent itself, that runs `/code-review` and returns the findings.

What it changes: § 6.1 (the default `models`), § 7.4 and § 14.3 (the adapter says which model reviews), § 10 and Appendix A (the brief's `review` step), § 8.4 (`FindingsFile.reviewModel?: string`).

Decision added to § 19:

| #   | Decision                                                                                                                                                                      |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D54 | The agent of a leaf may run on a cheaper model than its reviewers: `tools.<tool>.models.review` names the reviewers' model. Which model reviewed is attested, never observed. |

### 26.5 2026-12-02 — M2 and M3 built: departures and gaps filled

§ 27 added. It records where the code of M2 (the plan) and M3 (follow, read-only) departs from §§ 5, 6, 8, 9, 12, 13, 15, 16 and 18, the gaps it fills, and what M3 leaves to a later step of § 18. The sections themselves are not rewritten (D49). A note under the title points to § 27.

Decisions added to § 19, each taken with the developer on 2026-12-01:

| #   | Decision                                                                                                                                                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D55 | GitHub is asked at most once per `github.pollSeconds`, 60 s by default: about one point of the hourly allowance per branch and per poll.                         |
| D56 | The server computes a story's state in a process of its own, again every 10 s, and only while a page listens to that story.                                      |
| D57 | A PR counts as reviewed by the developer when it was opened as a draft and then marked ready. A PR opened ready is never reviewed until it goes back to a draft. |
| D58 | The review of a leaf is the developer's move as soon as the agent's report is accepted; the orchestrator's check joins it in M4.                                 |
| D59 | A feature branch's PR is the developer's to merge only when its leaves are merged and its checks pass.                                                           |
| D60 | The page's requests carry the server's token in a header; only the page's own address carries it in the URL.                                                     |

### 26.6 2026-12-02 — After the first run on real PRs

§ 27.8 added: what changed after `status` and the Follow view were run, read-only, on the eleven PRs of the story NC-1500. Decisions added to § 19, each taken with the developer on 2026-12-02:

| #   | Decision                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D61 | By default every leaf's PR targets the story's feature branch; branches per sub-task are a choice of the plan (`targets: "sub-task"`).                               |
| D62 | `init` leaves `.pr-tree/local/` out of Git through the clone's `.git/info/exclude`, never through the tracked `.gitignore`.                                          |
| D63 | A leaf whose branch has no commit of its own in the clone is measured by the lines its PR adds on GitHub, excluded files included.                                   |
| D64 | A comment of the PR's author that holds `github.selfReviewMarker` counts as the author's self-review.                                                                |
| D65 | The developer's sign of review is "marked ready" by default, or the label named by `github.reviewedLabel`. A push after the sign sends the PR back to the developer. |

### 26.7 2026-12-02 — Before M4: the page's leftovers

§ 27.9 added: the hashes of the briefs, the bar's counter, the display choices of the Follow tree, the list of the plans, and the keyboard in the dialogs and on the choices. Each was asked by the developer on 2026-12-02. The notifications of § 6.4 stay in M6.

### 26.8 2026-12-02 — M4 starts: its breakdown, and launching

§ 28 added, a section per part of M4 as each is built. Decisions taken with the developer on 2026-12-02:

| #   | Decision                                                                                                                                                                                                                                           |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D66 | `jira sync` is built after M5: until then the orchestrator moves the tickets with its own Jira tool.                                                                                                                                               |
| D67 | M4 builds the core items of the orchestrator's queue (`apply-correction`, `approve-plan`, `apply-answer`, `check-report`, `rerun-ci`, `launch`, `offer-wave`, `open-integration-pr`, `retarget`, `cleanup`, `stalled`); the others keep a `TODO:`. |
| D68 | M4 is tested on throwaway repos only, with a folder as the remote and a stand-in for `gh`, until its acceptance on a real story with the developer.                                                                                                |

### 26.9 2026-12-03 — Six lessons from NC-1500

NC-1500 ran as a tree of about 25 small PRs, opened in parallel by agents into a story branch, then merged to main in one final PR. Six problems of that run are to be built into pr-tree. None is built yet; each entry says what exists, what changes, and where it lands in § 18. The developer chose on 2026-12-03 to record them here and to run M4's acceptance on a real story first.

**Lesson 1 — A file every leaf edits makes every parallel PR conflict.**

- What happened: several leaves each added a row to the same aligned Markdown table (the Figma ↔ React map). Prettier pads the whole table again on each edit, so nearly every parallel PR conflicted on it.
- What exists: F2 refuses a path in `owns` of two leaves with no `needs` path between them (§ 9.5), but no leaf owned the table: each touched it in passing. The report's `sharedFilesTouched` and the drift `file-outside-plan` say it once the work is done.
- Rule: the settings name the repo's shared files (`sharedFiles`), each with how the leaves treat it: `one-at-a-time` (an exclusive resource, as `uses`), or `left-to-last` (no leaf touches it; a last leaf of the plan, or the orchestrator, writes every row from the reports). `launch` compares the files changed on the branches of the open leaves with those the leaf owns, and names every file two of them change.
- Touches: § 6.1 (`sharedFiles`), § 9.5 (a rule beside F2), § 10.2 and appendix A (the brief says what to do with each shared file), § 11.1 (`launch` warns). Keeping the file in a format that merges line by line is the repo's own change, not pr-tree's.
- Lands: the warning of `launch` is small and can come before M5; the per-file policy with M5's brief.

**Lesson 2 — Tickets fall behind the decisions.**

- What happened: at the end, 3 of 9 Jira sub-tasks described something other than what shipped: a text removed, a rule changed, a criterion dropped.
- What exists: the decisions are kept (`developerDecisions`, `decided`, the answers and how each was applied), and a leaf names its `ticket`; nothing ties a decision to the ticket it contradicts. Jira is not read (D66).
- Rule: when an answer or a correction is applied, pr-tree keeps the decision against its leaf and its ticket, and raises an item that carries the draft of the ticket's comment. The developer reads the draft in the page; nothing is written in Jira without their word. The draft is proposed when the decision is applied, not at the end of the story.
- Touches: § 9.2 (a record of decisions per ticket), § 11.1 (an orchestrator item), § 13.3 (a developer item), § 11.6 (`jira sync` posts the comments the developer accepted).
- Lands: the record and the draft before `jira sync`; posting with it, after M5.

**Lesson 3 — The tree must outlive the session.**

- What happened: a leaf the developer asked for in the chat was lost when the session that held it ended.
- What exists: the plan lives in `.pr-tree/local/plans/<story>/` in the main checkout, outside any conversation, and a correction given in the chat is kept with `inbox add`. Nothing makes the orchestrator call it.
- Rule: the orchestrator's instructions say that whatever the developer asks about the plan goes to the inbox before anything else is done, and `status` lists what the inbox holds. Known limit: the folder is in the clone only.
- Touches: § 14.1 (`run.md` and `plan.md`), § 12.3 (the inbox), `status`.
- Lands: M5.

**Lesson 4 — Briefs must carry the developer's standing rules.**

- What happened: a brief template written by hand told agents to do what the developer forbids.
- What exists: `.pr-tree/brief-fixed.md` is written by hand per repo; nothing checks it against the developer's rules.
- Rule: the developer's preferences hold their standing rules (`standingRules`, one sentence each, never rewritten by a model, P5). Every brief carries them as they are, in a slot of its own, and `plan render` refuses a fixed text without that slot.
- Decided with it: the `simplify` step stays in every leaf's checklist. The developer's rule is against running the tool's simplify before each commit, which would be too many runs; within pr-tree it runs once per leaf, before the PR is opened, so that the code improves leaf after leaf.
- Touches: § 6.2 (`standingRules`), § 10.2 and appendix A (the slot), § 9.5 (the check at render).
- Lands: M5.

**Lesson 5 — A number given as proof comes from a tool whose defaults match the real screen.**

- What happened: the pixel diff compared transparent exports of the drawing against a checkerboard and gave 54 % on an identical component, and the capture tool could not capture in French.
- What exists: `pr-tree capture` copies the images an agent made; for a `regressionProof` leaf the pixel difference is a number of the report (§ 8.5 step 8), written by the agent.
- Rule: the settings name the repo's capture and diff commands with their fixed options (the background the diff compares on, the language and the size of the capture). pr-tree runs them itself, as it runs the checks, and keeps their output: the number is observed, not attested.
- Touches: § 6.1 (the two commands), § 8.5 steps 2 and 8, § 8.2 (the proof's kind). Fixing the two tools is the repo's own task.
- Lands: after M5, with the first `ui` leaves run through the skills.

**Lesson 6 — Show before building, when the design is still debated.**

- What happened: a feature built in full was removed the next day, once the designers saw it.
- What exists: no step of the kind; a `ui` leaf is built from its specs.
- Rule: a leaf the plan marks as debated (`showFirst: true`) has one more step before its code is finished: the agent builds the cheapest version that can be shown and captures it; the developer shows it and says in the page whether to go on, to change it or to drop the leaf. The rest of the leaf is written only after that.
- Touches: § 9.2 (`showFirst`), § 8.5 (a step between the "before" captures and the code), § 13.3 (a developer item), § 10.2 (the brief), § 16.4 (the panel shows the captures).
- Lands: M6, or earlier if a story needs it.

### 26.10 2026-12-04 — Test lines weigh less

§ 8.7 gains the weights, § 6.1 `lineCap.weights`. Decided by the developer on 2026-12-04:

| #   | Decision                                                                                                                                                                                     |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D69 | A leaf's size multiplies each file's lines by a weight from 0 to 1 (`lineCap.weights`, test files at 0.5 by default). Estimates count the same way. An acceptance keeps the kind it counted. |

### 26.11 2026-12-07 — Every open PR is told in « À toi »

§ 28.13 added; § 13.1, § 13.3, § 16.4, § 16.6 and § 17 name it. Asked by the developer on 2026-12-07, who answers review comments on GitHub and could no longer tell from the section whether a PR was ready for them or being reworked:

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D70 | The section « À toi » tells every open PR of the plan: the ones that are the developer's move as cards, the others greyed, each tagged with what it waits for. A PR to review or to merge is not the developer's move while their review comment or request for changes on it waits for the orchestrator. A PR the developer reviewed is theirs to merge unless something is under way on its leaf (an agent at work, a question, their request, the orchestrator's check, its CI running, failed or cancelled, a leaf it needs, its new base): the other steps not done are listed on its card, not waited for. When its CI failed and nothing else is under way, it is theirs to send back: a card « CI en échec » asks them for changes. Only the cards are counted, notified or sorted. |

### 26.12 2026-12-07 — A submitted review is one piece of work

§ 28.14 added; § 8.5 (step 11), § 11.1, § 11.2, § 11.4, § 12.6, § 14.1, § 15, § 28.1 and § 28.12 name it. Seen on NC-1629 on 2026-12-07: four comments the developer wrote within four minutes, in a review they had not submitted, each became a follow-up launch of its own, with its agent, its commit, its run of the CI and its check; and each follow-up showed "agent at work" until the orchestrator ended it by hand, its work pushed and checked.

| #   | Decision                                                                                                                                                                                                                                                                |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D71 | GitHub's "Submit review" is what hands the developer's comments over. The comments of a review not submitted are not read at all; once it is submitted they reach the orchestrator together, as one item per PR, and all the changes asked go to one follow-up.         |
| D72 | The orchestrator's check of a follow-up's work ends the follow-up. The follow-up's brief ends with the run of the leaf's checks, and asks for a report only when a question is left for the developer. `launch --end` stays for a launch that must end without a check. |

### 26.13 2026-12-08 — Three fixes from the run of NC-1629

§ 28.15 added; § 5.1, § 11.1, § 11.2, § 11.7, § 12.1, § 12.5 and § 15 name them. Seen on NC-1629 on 2026-12-07: for a minute after a merge, `launch` and the pick of the next leaves were refused for a leaf "not merged"; a clean-up removed a worktree the developer's whole local app ran from, about 35 processes, and another crashed on a folder a process had written back; and every restart of the server changed the page's address.

| #   | Decision                                                                                                                                                                                                                                                              |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D73 | A command about to refuse a leaf because a leaf it needs is not merged asks GitHub first, for the PRs of those needed leaves only. A GitHub that fails leaves the refusal, with its reason.                                                                           |
| D74 | `cleanup` removes nothing while a process runs from the worktree. It lists them; ending them takes `--stop-processes`, and the orchestrator asks the developer before passing it. A folder left where a worktree was removed is removed, and named with what it held. |
| D75 | The server's token is kept from one start to the next, in `server.json`, so the page's address can be kept. `serve --new-token` draws another one.                                                                                                                    |

### 26.14 2026-12-08 — M4 accepted on a real story

§ 28.16 added; § 28.11 names it. The run D68 waited for was played on NC-1629 (the navixis repo, 2026-12-04 to 2026-12-08): 14 leaves merged into the story branch through 32 launches, then the story branch merged into the main branch. Decided by the developer on 2026-12-08:

| #   | Decision                                                                                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D76 | M4 is accepted: the three parts of its acceptance (§ 18) held on a real story. What did not hold is listed in § 28.16 and is fixed before or within M5. `jira sync` is not part of what was accepted: it is built after M5 (D66). |

### 26.15 2026-12-08 — M5 starts: the fixes its instructions rest on

§ 29 added, a section per part of M5 as each is built. Decided by the developer on 2026-12-08, from the run of NC-1629 (§ 28.16): each fix below replaces a workaround the instruction files would otherwise have to teach.

| #   | Decision                                                                                                                                                                                                                                                     |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| D77 | An agent that cannot open its pull request still reports: `stoppedBeforePr` says why, in place of `prUrl`, and the report holds a question for the developer.                                                                                                |
| D78 | `run checks` runs the checks of each package the leaf changed a file of, on that package's own files. The setup stays the leaf's package's.                                                                                                                  |
| D79 | A leaf may own a file to `delete`. A moved file is deleted at its old path and created at its new one; the report may name the old path too.                                                                                                                 |
| D80 | A merged leaf is out of the rules F2 and F3, and a file exists for F3 when the main branch or a target branch of the plan holds it.                                                                                                                          |
| D81 | `pr-tree decide <story> <leaf> "<words>"` records what the developer decided for a leaf not launched yet. It is kept beside the plan, which stays approved, and the leaf's brief carries it.                                                                 |
| D82 | A follow-up reviews its own commits only: a findings file whose `target.base` is the commit the last accepted one ended on adds its findings to the earlier ones. A report registered again keeps the questions the leaf already asked, whatever the launch. |
| D83 | A brief gives the whole command to type for `pr-tree`, which no tool puts on an agent's PATH.                                                                                                                                                                |
| D84 | A follow-up is always given to a fresh agent, with the follow-up's brief: D34 no longer holds.                                                                                                                                                               |

Left out of this batch, to judge again after M5's acceptance: a dry run of each package's check commands before the first launch (the run of NC-1629 lost two agents to commands that could not pass).

### 26.16 2026-12-08 — The brief carries the developer's rules

§ 29.2 added. Decided by the developer on 2026-12-08 (their answers on where personal rules live and on what a brief says of a pull request's description):

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| D85 | The developer's standing rules live in their preferences (`standingRules`, one sentence each), not in a repo. Every brief carries them in a slot of its own, `{standingRules}`, which a fixed text must hold. A repo's own rules stay in its fixed text.                                                                                                                                                                                                                                                                                                                                                                                                 |
| D86 | A brief no longer asks to paste what `pr-tree pr-context` prints. The tool's `openPr` writes the description, which must stay readable alone later and holds no word of the plan. `pr-context` stays a command; its block is rewritten without the plan's words later.                                                                                                                                                                                                                                                                                                                                                                                   |
| D87 | `steps.simplify.singleReviewerUnder` is built as § 26.2 (change 2) states it. The five-line summary of change 1 is what `pr-tree report` prints: the brief makes it the agent's last message.                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| D88 | `pr-tree cancel <story> <leaf> "<words>"` records that the developer gave a leaf up, launched or not, in `cancelled-leaves.jsonl` beside the plan: the plan is unchanged and stays approved. It is refused while an agent works on the leaf, while its pull request is open, and once it is merged. A cancelled leaf has the status `cancelled`, first of § 13.2. It is out of F2 and F3, a need on it is met, its feature branch's step `leaves-merged` does not count it, neither queue raises anything about it, it has no drift, and `launch` refuses it.                                                                                            |
| D89 | How many agents may work at the same time is the developer's preference `agentsAtATime`, not a setting of the plan: it is read each time the state is computed, so it changes at any time without a new approval. `pr-tree agents <n>` and the field of the page's settings, under the language (`POST /api/preferences/agents-at-a-time`) write it in the clone's preferences. A lower number lets the agents at work finish, and no leaf starts until fewer work. A wave may hold more leaves than that number: they wait for a slot. Rule W1 is gone with the setting; a plan that carries `agentsPerWave` is read, and the field is read by nothing. |

### 26.17 2026-12-08 — The instructions are written

§ 29.3 added: `instructions/plan.md` and `instructions/run.md`, as § 14.1 asks, written from the commands as built and from what the orchestrator did by hand on NC-1629. No decision of the developer was needed.

### 26.18 2026-12-08 — The Claude Code adapter

§ 29.4 added: the two skills, the tool's default mapping and `adapters/README.md`. The skills' folder is the developer's choice of 2026-12-08 (`adapters/claude-code/skills/`, named by `skills` in `plugin.json`).

### 26.19 2026-12-08 — The plugin is in the marketplace

§ 29.5 added. As Q2 was answered (§ 26.3): `pr-tree` joins `.claude-plugin/marketplace.json` with M5, at version 0.1.0.

### 26.20 2026-12-21 — M5's acceptance reviewed on four stories

§ 29.6 added: the review of the runs of NC-1647, NC-1393, NC-1672 and `flow-debug-motor-stroke`. The runs held; the plans were not made from the two skills alone.

Decided by the developer the same day: M5 is not accepted as it is. Eight of the troubles of § 29.6 are fixed first: `wait` ending at once, what follows the last leaf, a source that is not an approved specs file, what agents are told outside their brief, the developer's choices made in their place, the missing example of a whole leaf, the whole approval each change costs, and the pause. The acceptance is then played again on one small story, planned and run by a fresh session, the tool unchanged during the run: M5 is accepted if that session read nothing but the two skills. The other troubles of § 29.6 wait.

### 26.21 2026-12-21 — The fixes after the acceptance review

§ 29.7 added, a part per fix. First: a leaf of `plan.json` may leave out `decided`, `regressionProof` and `uses`. Then: `plan.md` shows a whole leaf. `plan.md` § 1 takes a story whose source is not an approved specs file yet, and a story without a ticket.

### 26.22 2026-12-21 — A leaf's questions are read and answered together

§ 16.4 rewritten for the questions of a leaf: one card of the queue and one block of the panel per leaf, which list the questions by their names; a wide dialog over the Follow view where they are answered one at a time; one button that sends every answer prepared. The report of § 8.5 and the question of § 11.4 gain the optional `title`, which the fixed brief asks the agent for (§ 10.2). § 28.10 follows for how a move is sent.

### 26.23 2026-12-21 — A question shows what lets the developer decide

Asked by the developer after the runs of § 29.6, where a question often took several round trips before they could decide. § 11.4 gains « What a question shows »: a question carries links, text excerpts and images; `pr-tree report` refuses a question of a `ui` leaf without an image of the screen as it is today and a link to the design, and a question of another leaf without an excerpt; what illustrates an option is asked by the brief when the option is quick to try, and never required. § 8.5 step 9: the three fields of the report, their cross-checks, and `pr-tree capture question`, which copies the images into the leaf's folder (§ 5.2, § 11.3, § 15). § 10.2 and Appendix A: what « When in doubt » asks for, by the leaf's kind; a follow-up's brief says the same of the question it may report. § 12.2: the address of an image of a leaf's questions; § 12.5: an image's address may carry the token in its query. § 16.4: « Ce que l'agent te montre » in the dialog of questions, and what each option's card shows.

Chosen while building: the images are registered by a command the agent runs before its report, as the findings files are, and not copied by `pr-tree report` from paths the report would name. A report registered again, as a follow-up does, then names images that are still registered, though their files left the worktree; and `file` holds the same name in the report and in `questions.json`.

## 27. M2 and M3 as built: departures and gaps filled

Written 2026-12-02, when M3 (§ 18) was finished on the branch `pr-tree`. As § 25 does for M1, this section records where the code departs from the sections above or fills a gap they left. **This section wins over the one it names.** The steps are named by their id: the checklist has 14 steps since `smoke` was added (§ 26.3, Q7), so the numbers of § 8.1 are one short from `simplify` on.

### 27.1 M2, the plan

| Amends         | As built                                                                                                                                                                                                                                                                                                                                                                                                                                         | Why                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| § 9.5          | 21 rules are checked: those of the table but V1, plus L6 (a leaf's smoke command uses only the placeholders the settings' commands may use), O1 (only a leaf estimated under `orchestratorLeafUnder` is written by the orchestrator) and P1 (the plan's line target is not over its line limit, and it allows at least one agent at a time). Each rule has its sentence in `scripts/lib/planRules/ruleCatalog.mjs`, copied into `plan-brief.md`. | V1 needs the review of the plan by a fresh agent, which is M6. L6 and O1 come from Q7 and Q10 of § 26.3.                 |
| § 9.5, K1      | `plan render` keeps in `render.json` the entries the developer decided. A leaf the developer corrects again is named with `plan render --corrected <leaf>`: without it, a change of that leaf is refused.                                                                                                                                                                                                                                        | K1 needs to tell a new correction of the developer from a model that changes what they decided.                          |
| § 5.2          | The plan folder also holds `render.json` (the last render: broken rules, warnings, the plan's hash) and `plan-approved.json` (the plan as it was approved).                                                                                                                                                                                                                                                                                      | The page shows the plan as it was last checked; the drift `plan-changed` and the rule K2 compare with what was approved. |
| § 9.3, § 18    | A plan starts from approved specs files only (`plan init --specs`); `--title` names the story.                                                                                                                                                                                                                                                                                                                                                   | Q5: Jira is read from M4.                                                                                                |
| § 12.4, § 16.3 | The Plan view writes no file and sends nothing: it builds the text the developer pastes in the conversation, for their corrections and for their approval. This holds when the page is served too, until the bar of M4.                                                                                                                                                                                                                          | The inbox is M4.                                                                                                         |
| § 9.6, § 15    | `launches.jsonl` is written by hand.                                                                                                                                                                                                                                                                                                                                                                                                             | `launch` is M4.                                                                                                          |

### 27.2 M3, GitHub and the steps read from it

| Amends                         | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Why                                                                                                                                                                                                                                                                     |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 5.2, § 12.6                  | The answers of GitHub are kept in `github.json` of the plan folder, not in `state.json`: what was read, when, and after a failure how many tries failed. The state itself is kept nowhere but in `snapshot.html`, which is a copy to read.                                                                                                                                                                                                                                                                                                                                            | The state is computed from facts (P1); only the costly fact is cached.                                                                                                                                                                                                  |
| § 12.6                         | Default poll time: 60 s (D55). After a failure the wait before the next try doubles each time, from `pollSeconds` up to 5 minutes.                                                                                                                                                                                                                                                                                                                                                                                                                                                    | The hourly allowance.                                                                                                                                                                                                                                                   |
| § 12.6                         | The query asks, per branch, its pull requests with their reviews, threads, checks, the first "draft or ready" event and the last "ready" event. `BaseRefChangedEvent` is not asked. The last push of a ready PR's branch is asked apart, from the branch's activity list.                                                                                                                                                                                                                                                                                                             | No rule reads a change of base: the PR's current base is enough for `wrong-base`.                                                                                                                                                                                       |
| § 12.6                         | Reviews and threads are read up to 50 per PR, checks up to 100.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | One request for every branch; beyond, the counts are short, and it is written in the code.                                                                                                                                                                              |
| § 12.6                         | `git fetch` is not run with the polls.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | It writes in `.git`, and no rule of M3 needs it. `TODO:` in the code.                                                                                                                                                                                                   |
| § 8, step `pr`                 | Done when the leaf's branch has a PR that was opened as a draft, is reviewed by its own author unless `steps.pr.selfReview` is `off`, and targets the leaf's computed branch, or the branch of the leaf it is stacked on.                                                                                                                                                                                                                                                                                                                                                             | As § 8, said in full.                                                                                                                                                                                                                                                   |
| § 8, step `ci`                 | A check cancelled while none failed gives the state `cancelled`, shown "to run again". A PR whose last commit has no check leaves the step waiting: a repo without CI turns the step off in its settings. A PR with no check does not hold the merge: the merge card lists the CI among the steps not done (§ 8.5, step 13).                                                                                                                                                                                                                                                          | The acceptance of M3: a missing check is not a passed check, so the step is not done. It does not hold the merge: a repo may have no CI, and once the developer reviewed the PR nobody else would act on it (D70).                                                      |
| § 8, step `developer-review`   | D57 and D58. Its state is `yours` once the report is accepted. When GitHub does not give the branch's last push, a ready PR counts as reviewed and the proof says the pushes could not be read.                                                                                                                                                                                                                                                                                                                                                                                       | § 8 said "no longer a draft", which a PR opened ready satisfies without any review. The fallback of § 8 for unreadable pushes is not built.                                                                                                                             |
| § 8, step `merged`             | `yours` once `developer-review` is done and nothing else is under way on the leaf (§ 8.5, step 13): no agent at work, no question waiting, no request of the developer waiting, no report waiting for the orchestrator's check, `ci` neither running, failed nor cancelled, every leaf it needs merged, and the PR open on the leaf's own target (a stacked leaf whose PR still targets the branch it is stacked on waits). The other earlier steps not done are listed in `stepsNotDone`. A failed `ci` with nothing else under way sets `isFailedCiTheDevelopersMove` in the facts. | § 8 listed the review, the CI and the needs. A step the agent left undone (captures in the PR, checks gone stale after a later commit) is shown on the merge card rather than holding the merge: once the developer reviewed the PR, nobody else would act on it (D70). |
| § 8, step `orchestrator-check` | Done once `pr-tree check` accepted a `check.json` whose `head` is the PR's last commit (§ 8.5, step 11; § 28.4); a commit that reaches the PR afterwards makes it wait for a new check.                                                                                                                                                                                                                                                                                                                                                                                               | As § 8.5.                                                                                                                                                                                                                                                               |
| § 8.5                          | `report` is refused when its `prUrl` is not the PR of the leaf's branch. Its `lockfileChanges` are not compared with the diff.                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The first is free once GitHub is read. The second needs the lockfile's format: `TODO:`.                                                                                                                                                                                 |

### 27.3 M3, the state

| Amends | As built                                                                                                                                                                                                                                                                                               | Why                                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- |
| § 13.1 | `State.groups`: the leaves under the branch each targets. A branch several leaves target has its own checklist of five steps: `branch`, `leaves-merged`, `pr`, `ci`, `merged`. `branch` is also done when the branch has a PR. GitHub is asked about such a branch once one of its leaves is launched. | A merged branch is deleted from the remote; a branch no leaf started has no PR to read.                               |
| § 13.1 | D59. A feature branch's PR that is still a draft is listed to merge once its leaves are merged and its checks pass.                                                                                                                                                                                    | § 13 said "when `ci` is done", which would offer a merge of half a sub-task. The developer marks it ready and merges. |
| § 13.2 | The status `question` is not computed. A leaf marked ready while its agent still works shows `ready`.                                                                                                                                                                                                  | Questions are M4. The order of § 13.2 is kept.                                                                        |
| § 13.3 | The queue holds `merge` and `review` only. A `review` is tagged quick as § 26.3, Q8.                                                                                                                                                                                                                   | `decide` and `approve` are the Plan view's own state; `answer` and `pick-wave` are M4.                                |
| § 13.5 | `unplanned-pr` is not computed.                                                                                                                                                                                                                                                                        | It needs the open PRs of the whole repo, which the query does not ask. `TODO:` in the code.                           |
| § 13.5 | `step-out-of-order` looks at the agent's steps only, and does not count as skipped a failed step, nor a command step that has to run again because commits came after its last run.                                                                                                                    | Otherwise every new commit raises it.                                                                                 |
| § 6    | A `code.commitPattern` that is not a regular expression is refused by the settings.                                                                                                                                                                                                                    | `status` must not stop on it.                                                                                         |

### 27.4 M3, the server

| Amends | As built                                                                                                                                                                                                                                                                                                                                        | Why                                                                                                                                                    |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| § 12.1 | `--open` is not built. With a port taken and no `--port`, the next ports are tried; with `--port`, that port or none. A second `serve` recognizes the first by asking its port with its token, not by its process number. `server.json` is readable by its owner only, and a server that cannot write it stops.                                 | A killed server leaves its file behind, and its process number may be taken by another program.                                                        |
| § 12.2 | Only the `GET` routes exist. `/api/plans` gives, per plan, its title, approval, number of leaves and last change, without the counts of the state. `…/plan` answers what the Plan view draws (the plan, the broken rules, the briefs), not a diff against the approved plan. `GET /` serves the page of `?story=<key>`, else of the first plan. | The inbox is M4. The counts would cost one reading of GitHub per plan. The drift `plan-changed` carries the diff. The index of plans is M6.            |
| § 12.5 | D60: the header `X-Pr-Tree-Token` under `/api`, the parameter `t` for the page only. The `Host` of every request must be `127.0.0.1` or `localhost` with the server's port.                                                                                                                                                                     | A token in a URL ends in the browser's history; the page therefore reads the events with `fetch`, not with `EventSource`, which cannot send a header.  |
| § 12.6 | D56. No file is watched. The state is read when a page starts listening, then every 10 s while one listens, and on `…/state` unless a state was read less than a second before. A listener receives a `state` event when the state changed, and a `heartbeat` every 15 s.                                                                       | A reading asks Git and may ask GitHub: in the server's own process it would freeze every page during a poll. Without a listener nobody sees the state. |

### 27.5 M3, the Follow view

| Amends | As built                                                                                                                                                                                                                                                                                                        | Why                                                             |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- |
| § 16.2 | The page has two tabs, Plan and Follow, and the address keeps the one shown (`#plan`, `#follow`). The pill says "Connecting…", "Live", "Snapshot", "GitHub unreadable", "Disconnected" or "Server started again", with the time of the state shown (the last reading that changed something), not how long ago. | The time read needs no clock running in the page.               |
| § 16.2 | A page whose server was started again on the same port says so and asks for the new address; it does not connect by itself. On another port the page stays "Disconnected".                                                                                                                                      | The new server has a new token, which only its address carries. |
| § 16.4 | The summary says how many agents work, not how many slots are taken. The legend is above the tree. A second click on the picked row lets go of it; Escape does too.                                                                                                                                             | The slots come with `launch` (M4).                              |
| § 16.4 | The panel has no section "no regression" nor "lockfile", no cost and no last activity of a leaf. The step's name in the plan's tool (§ 7.2) is not shown.                                                                                                                                                       | Each needs a fact no command gives yet.                         |
| § 16.7 | When GitHub cannot be read, the banner says what was read and when; the old values are not faded.                                                                                                                                                                                                               | The banner is enough to read the tree right.                    |
| § 12.4 | `snapshot` embeds the state as it is read when the file is written; the page then shows "Snapshot".                                                                                                                                                                                                             | As § 12.4.                                                      |

### 27.6 What M3 leaves to a later step

M4, each marked `TODO:` in the code where it is missing: the `POST` route and the bar, the queue's other types, the status `question`, `orchestrator-check`, `launch` and what ends a launch when a repo turns the step `report` off, `git fetch` with the polls. M6, as § 18 already places them: the display settings and the notifications (§ 6.4, § 16.6), the index of plans when a clone has several; and `--open`, which has its `TODO:`. Not placed yet, each with its `TODO:`: `unplanned-pr`, the comparison of `lockfileChanges` with the diff, a stream that stays silent taken for a cut.

### 27.7 The acceptance of M3

§ 18 asks for real PRs. The same journey is also played without a network, so that it runs in CI: `tests/e2e/followJourney.e2e.mjs` starts the real server on a story planned and approved with the real commands, and Firefox watches a PR opened, a check cancelled, the PR marked ready, then merged, then GitHub unreachable and the server stopped. GitHub is played by `tests/support/fakeGh/`, a stand-in for `gh` that answers from files whose shapes are those of real answers read on 2026-12-01. `tests/demo/follow-demo.sh` plays it in a terminal up to the merge.

### 27.8 After the first run on real PRs

Run on 2026-12-02 on the story NC-1500 (eleven PRs, nine merged), in the developer's main clone, with nothing committed. What GitHub says was read right; what follows changed after it.

| Amends                       | As built                                                                                                                                                                                                                                                                                                                                                                                     | Why                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| § 9.4, § 13.1                | D61. The plan's settings take `targets`: `"story"` (the default, and the value of a plan that names none) sends every leaf to the story's feature branch, or a single leaf to the main branch; `"sub-task"` is the computation of § 9.4. The developer's preference `targets` fills a new plan. N3 is unchanged: its case of a leaf on another feature branch arises with `"sub-task"` only. | Branches per sub-task gave one story many PRs to the main branch.                                |
| § 6                          | `branchPatterns` take `<story>`, the story's key, beside `<ticket>` and `<slug>`: `"<story>-<slug>"` names every leaf after the story whatever its sub-task.                                                                                                                                                                                                                                 | The team names its branches after the story.                                                     |
| § 11 (`init`)                | D62. `init` asks Git whether `.pr-tree/local/` is already ignored, and otherwise adds it to `.git/info/exclude`.                                                                                                                                                                                                                                                                             | The developer wanted nothing of pr-tree in the repo's history.                                   |
| § 13.1, step `code`          | A leaf whose local branch is gone is read from `origin/<branch>`. D63: when the branch has no commit of its own here (gone, or merged into its base), its size is the PR's `additions`; the size carries `countedOn: "branch" \| "pr"` and the Follow view says it in the cell's title.                                                                                                      | Most leaves were made in other clones, or merged, and showed no size.                            |
| § 8, step `pr`               | D64. `github.selfReviewMarker`, `"Claude PR Review"` by default. GitHub's answer keeps the texts of the author's last 50 comments, so a new marker applies without waiting for a poll.                                                                                                                                                                                                       | The review tool posts its findings as a comment, not as a review.                                |
| § 8, step `developer-review` | D65. `github.reviewedLabel` (none by default): with it, the label on the PR, on a draft too, is the sign of review, and its time is that of its last label event (the last 20 are read). The last push is also read for a labelled draft. The texts of `status` and of the panel name the sign that is read; the drift `changed-after-ready` says "after your review".                       | The developer reviews drafts and marks them ready just before merging; not every developer does. |
| § 16.4                       | The main branch's group shows its name. A leaf's name in the tree is underlined with an arrow towards the panel, its row lights up under the pointer, and a click anywhere on the row picks it.                                                                                                                                                                                              | The developer had missed the panel.                                                              |

### 27.9 Before M4: the page's leftovers

| Amends        | As built                                                                                                                                                                                                                                                                                                                                                                    | Why                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| § 5.2, § 9.7  | Writing the briefs keeps the hash of each in `brief-hashes.json` of the plan folder. A leaf whose brief file no longer matches is shown "brief edited by hand": its box cannot be ticked and the approval is not offered until `plan render` writes the brief again. Briefs written before the hashes were kept are not told apart.                                         | The page showed a brief no rule had checked. The hashes are not in `render.json` because `plan init` and `plan approve` write briefs too. |
| § 16.3        | The bar counts the leaves read over those that can be ticked, and says how many wait: "8 / 8 checked · 2 waiting".                                                                                                                                                                                                                                                          | "8 / 10" did not say whether everything readable was read.                                                                                |
| § 6.4, § 16.4 | Three boxes above the Follow tree, kept by the browser per plan: "only what waits for me" fades the rows that are not in the developer's queue; "without merged leaves" removes them; "drift only" fades the rows without a drift, the integration PRs among them. "Notify me" is not built.                                                                                | A story of seventeen leaves no longer fits the eye.                                                                                       |
| § 12.2        | `GET /` without `story` answers the list of the plans when the clone has several (story, title, approval, leaves, day of the last change), each a link to its page; with one plan it answers that plan's page. A story's page then links back to the list. The list is plain HTML in the repo's language: the language the developer picked in a page does not apply to it. | The first plan was shown, and another needed its key typed in the address.                                                                |
| § 16.1        | The shared stylesheet is copied at version 0.4.1 of the inventory plugin: the radio button of a choice is out of sight instead of removed, so that the keyboard reaches it.                                                                                                                                                                                                 | `display: none` took it from the keyboard.                                                                                                |
| § 16.3        | While a dialog is open, Tab and Shift+Tab stay inside it.                                                                                                                                                                                                                                                                                                                   | The keyboard reached the page behind the veil.                                                                                            |

## 28. M4 as built: departures and gaps filled

As § 25 and § 27 do for the earlier steps. **This section wins over the one it names.**

### 28.1 Launching

| Amends               | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Why                                                                                                                                                                 |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 11.2, § 15         | `pr-tree branch <story>` takes the story, not a ticket, and creates the feature branches that the leaves which can start now target and the remote lacks, from `origin/<main>`; a branch whose leaves all wait is created when one of them can start. It refuses a plan that is not approved, and a remote that does not answer. A branch the remote already has is never moved: the push passes only when the remote has no such branch.                                                                                                                                                                                                                                                                                                                              | The orchestrator has nothing to choose; with `targets: "sub-task"`, a sub-task started later gets its branch from the main branch of that day, not from an old one. |
| § 11.2, § 15         | `pr-tree launch <leaf>` finds the story when one plan of the clone has the leaf's id, and asks for `--story` otherwise. It refuses, with every reason, a leaf that is not launchable, a full wave, an exclusive resource held by an agent at work, a missing base (the target branch on the remote, or for a stacked leaf the local branch of the leaf it is stacked on), and a worktree folder or a branch that exists already. The slot given is the first one no agent at work holds. The brief is built before the worktree is created, so that a fixed text that is refused leaves nothing behind. A leaf planned as stacked whose parent's PR is merged meanwhile starts from its target branch; otherwise it starts from the branch its parent was launched on. | The reasons of § 11.2, with what would otherwise be overwritten.                                                                                                    |
| § 10.1               | The brief written at launch adds the agent's slot and its ports. The names the needed leaves export, and the notes left by answers, are not in it yet.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | They come with the questions (§ 28.3).                                                                                                                              |
| § 5.2, § 11.2        | `--end`, `--agent` and `--usage` write `launch-notes.jsonl`, beside `launches.jsonl`, which is never rewritten; reading the launches merges the notes into them. `--end` is refused when no agent is at work on the leaf, and an empty reason or reference is refused. `--follow-up` goes without them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                | The register stays append-only and each line stays a launch.                                                                                                        |
| § 11.2               | A launch is live until a report is accepted **after it**, it is ended, or the leaf's PR is merged. In a repo that turned the step `report` off, a first run ends when the step `pr` is done, and `developer-review` becomes the developer's move then; a follow-up, whose PR is there from the start, ends with the orchestrator's check of its work (§ 28.14) or with `--end`.                                                                                                                                                                                                                                                                                                                                                                                        | A follow-up must be live although an earlier report exists; without the report step a launch never ended.                                                           |
| § 11.4               | `pr-tree launch <leaf> --follow-up "<what to do>"` takes the words to give the agent. It needs a leaf that was launched, whose agent finished and whose PR is not merged, and a worktree that still exists; it reuses the worktree, the branch and the base, takes a free slot, and writes its brief in `leaves/<leaf>/follow-up-<n>.md`. Its brief gives its slot and ports as the first brief does. A PR that is open and ready is made a draft again with `gh pr ready <n> --undo`: the first thing pr-tree writes on GitHub. While a follow-up works, `developer-review` waits whatever sign of review the PR still carries (a label stays on a PR made a draft again).                                                                                            | The briefs folder is cleaned at each render; the question and its answer will fill the words (§ 28.3).                                                              |
| § 8.5, step `report` | Done only when the report was accepted for the leaf's last launch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | While a follow-up works, the leaf shows as running, not as reported.                                                                                                |
| § 13.1               | The state has `slots: { taken, total }`, and `status` prints them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | The developer and the orchestrator see whether a wave can start.                                                                                                    |

### 28.2 The inbox

| Amends         | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Why                                                                                                            |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| § 12.3         | Six types are taken: `plan-correction`, `plan-setting`, `plan-answer`, `plan-approved`, `wave-picked`, `changes-requested`. `answer` comes with the questions (§ 28.3). In `plan-answer`, `option` is left out for an answer in the developer's own words, instead of being null; an answer has an option, words, or both.                                                                                                                                                                                                                                                                                                    | The questions of the leaves are not built yet. A field that is absent needs no third value.                    |
| § 12.3         | An item is checked in two steps before it is kept: its shape (`scripts/lib/inbox.mjs`), then what it says against the plan (`scripts/lib/inboxRules.mjs`): a leaf and a question the plan has, a question not answered yet, a tool of the settings, a size of 1 or more; an approval of the plan as it is (its hash), rendered as it is, breaking no rule, not approved already; a pick of leaves that are launchable, each once, within the free slots, no two of them and no agent at work using the same exclusive resource; changes asked on a leaf that has a PR, no agent at work and no merge. Every reason is listed. | § 12.3 named three of these checks; the orchestrator must never find in the inbox what it cannot act on.       |
| § 12.3, § 15   | `inbox add`, `inbox list` and `inbox done` take the story. `inbox add` checks an item as the server does. An approval given in the chat takes the hash of the plan as it is.                                                                                                                                                                                                                                                                                                                                                                                                                                                  | The inbox is a plan's. In the chat there is no page that showed a hash.                                        |
| § 12.2, § 12.5 | `POST /api/plans/<story>/inbox` takes one item or a list of 1 to 20, as JSON said so in `Content-Type` (415 otherwise), of 64 KB at most (413), with the token in its header. It keeps all the items or none, in the order given (an item's id holds its place in its request), and answers 201 with their ids, or 409 with every reason, each named by its item's position when several were sent. Every other address answers 405 to a `POST`, and the inbox answers 405 to a `GET`. The state an item is checked against is computed outside the server's process, as the page's.                                          | One sitting of the developer is one request. A form of another site cannot send JSON with a header of its own. |
| § 12.3         | The server applies nothing itself: `answer` and `plan-answer` wait for the orchestrator like the other types.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | `plan.json` is the orchestrator's to write (§ 4.2); the questions come with § 28.3.                            |
| § 9.6, § 15    | `plan approve <story> --inbox <id>` takes the authorization and the origin (`via`) of a `plan-approved` item that is not consumed, refuses it when its `planHash` is not the plan's as it is, and consumes it as soon as the plan is stamped. `--authorization` stays for an approval given in the chat; the two are not given together.                                                                                                                                                                                                                                                                                      | An approval stands for the plan the developer read.                                                            |
| § 12.3         | An inbox file that is not an item (cut short, edited by hand) stops the inbox commands with its name and what is wrong. An id given to `inbox done` or `--inbox` must have the form of an item's name.                                                                                                                                                                                                                                                                                                                                                                                                                        | One damaged file must be found and fixed, not skipped: it may be an approval.                                  |

### 28.3 Questions

| Amends                         | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Why                                                                                                                |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| § 11.4                         | `questions.json` holds the questions of the leaves only; a plan's own questions stay in `plan.json`. An id is the leaf's id and the question's rank among the leaf's own: `4.2/1`. A question keeps the launch whose report asked it, and is never removed: an id names one question for good. A report registered again for the same launch leaves as they are the questions it still asks (told by their text), answered or not, and marks `withdrawn` those it no longer asks that nobody answered. | A plan question is the plan's (§ 9.2). A follow-up's report asks its own questions, numbered after the first ones. |
| § 11.4, § 12.3                 | The inbox type `answer` is taken, checked like `plan-answer` against a question that is open. As § 12.3 asks, it is applied at once: taking the item in marks the question `answered`, from the page and from the chat alike; the question is marked before the item is written, and keeps the item's id. Two answers to one question sent together are refused. `plan-answer` is not applied by the server.                                                                                           | The developer's answer is a fact; `plan.json` stays the orchestrator's to write.                                   |
| § 15                           | `question answer <story> <question>` and `question apply <story> <question> --how …` take the story. `answer` writes an inbox item of type `answer`; `apply` consumes it.                                                                                                                                                                                                                                                                                                                              | One path for an answer, wherever it was given.                                                                     |
| § 11.4                         | `question apply` needs an answered question, `--ref` for `commit`, and for `new-leaf` and `brief-note` a `--leaf` of the plan, not launched yet for `brief-note`. `designer-asked` opens the question again, without its answer, with `designerAskedAt`.                                                                                                                                                                                                                                               | The answer that comes back from the designer is a second answer to the same question.                              |
| § 10.1, § 11.4                 | The brief written at launch carries, in its context, each question applied as a `brief-note` for that leaf, with the developer's answer. `launch <leaf> --follow-up "<words>" --question <id>` writes the question, its answer and its thread in the follow-up's brief.                                                                                                                                                                                                                                | The answer reaches the agent that needs it without changing the plan, whose approval stands.                       |
| § 13.2                         | The status `question` is that of a leaf with a question open or answered and no agent at work; it cannot be `mergeable`, since `merged` is not the developer's move while a question waits (§ 13.2 put `mergeable` first); while a follow-up applies the answer, the leaf shows as running. The page says "Question pour toi" while a question is open, "Réponse envoyée" once all are answered.                                                                                                       | § 13.2, with the follow-up of § 28.1.                                                                              |
| § 8.5, step `developer-review` | Not the developer's move while a question of the leaf waits.                                                                                                                                                                                                                                                                                                                                                                                                                                           | The answer may change what is to review.                                                                           |
| § 13.3                         | The queue gains `answer`, first: one item per open question, with the question itself. `counts.yours` counts the leaves whose question waits for the developer, not those that wait for the orchestrator; each leaf of the state says which with `questionsWaitFor`.                                                                                                                                                                                                                                   | The order of § 13.3.                                                                                               |

### 28.4 The orchestrator's check

| Amends                           | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Why                                                                                                                         |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- |
| § 8.5, step `orchestrator-check` | `pr-tree check <leaf> [--story <story>]` asks GitHub for the leaf's PR as it is, then prints: the PR and its head; each existing file the leaf changed, moved or deleted, with the `git diff` command that shows it; what the report says of the shared files touched, the choices the brief did not settle, the lockfile changes and the commands held back; the leaf's questions; the open threads that are not a question's. It is refused for a leaf never launched, without a report, without a PR, or whose branch is gone from the clone. | § 8.5, with what the report already holds. A report's problems stop `pr-tree report`: an accepted report has none to print. |
| § 8.5                            | `check --file` refuses a `check.json` whose `head` is not the PR's last commit, whose `riskyDiffsRead` is not exactly the existing files the leaf changed, that names a departure from the design on a leaf that is not `ui`, or a departure tied to a question the leaf did not ask (a question is named by its id of § 28.3, `4.2/1`).                                                                                                                                                                                                         | The checks a script can make of what a model attests.                                                                       |
| § 8.5                            | The step is done while the accepted check's `head` is the PR's last commit; after a later commit it waits, and says so.                                                                                                                                                                                                                                                                                                                                                                                                                          | As § 8.5.                                                                                                                   |
| § 8.5, step `developer-review`   | The developer's move once the agent finished **and** the step `orchestrator-check` is done, in a repo that keeps that step; a push after the developer's sign of review still sends the PR back to them.                                                                                                                                                                                                                                                                                                                                         | D58 said the check would join the review in M4.                                                                             |
| § 15                             | `launch` and `check` find the story of a leaf the same way: the one plan of the clone that has its id, or `--story`.                                                                                                                                                                                                                                                                                                                                                                                                                             | One rule for the commands that take a leaf.                                                                                 |
| § 8.5                            | Each `git diff` command `check` prints quotes its paths for the shell, and reads a renamed file with its earlier path (`-M`), so that Git shows what changed in it.                                                                                                                                                                                                                                                                                                                                                                              |
| § 8.5                            | A kept `check.json` that is damaged (not JSON, or not of the shape) counts as no check: the leaf is to check again, and the state of the plan's other leaves stays readable.                                                                                                                                                                                                                                                                                                                                                                     |
| § 8.5, step `developer-review`   | In a repo that turned the step `report` off, `check` has no report to start from: the developer's review does not wait for the orchestrator's check.                                                                                                                                                                                                                                                                                                                                                                                             |
| § 8.5                            | `check` refuses a leaf whose branch in this clone is not at the PR's last commit (a commit made on GitHub, or a local commit not pushed): the files it lists and the diffs it prints are those of the clone's branch, so they are the PR's only when both are at the same commit.                                                                                                                                                                                                                                                                |

### 28.5 The orchestrator's queue

| Amends         | As built                                                                                                                                                                                                                                                                                                                                                                                                                              | Why                                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 11.1, § 13.4 | The state has `orchestratorQueue`: items of a `type`, the `leaf` each is about (null for the plan or a feature branch), a `reason` in one line and an `action` with what to run. `pr-tree next <story>` prints them, numbered. Five types are told: `apply-correction`, `approve-plan`, `apply-answer`, `check-report`, `rerun-ci`, in that order; within a type, the inbox's order, then the plan's.                                 | D67, first half. The other types keep a `TODO:` in `scripts/lib/orchestratorQueue.mjs`.                                                                              |
| § 11.1         | `apply-correction` is raised by every inbox item that asks for a change of `plan.json` and is not consumed: `plan-correction`, `plan-setting` and `plan-answer`. Its action ends with `inbox done`.                                                                                                                                                                                                                                   | The three wait for the orchestrator alike (§ 28.2); an item no queue shows would never be acted on.                                                                  |
| § 11.1         | `check-report` is raised for a leaf that has a PR, is not merged, whose step `report` is done and whose step `orchestrator-check` is neither done nor turned off: so again after a commit that reaches the PR once it was checked.                                                                                                                                                                                                    | The step's own rule (§ 28.4).                                                                                                                                        |
| § 11.1         | `rerun-ci` is raised for a leaf's PR and for an integration PR. Its action lists the cancelled runs of the branch (`gh run list --branch <branch> --status cancelled`) before `gh run rerun <run>`.                                                                                                                                                                                                                                   | The state keeps the checks' names and results, not their runs.                                                                                                       |
| § 11.1         | An `answer` item of the inbox raises nothing by itself: the answered question raises `apply-answer`, and `question apply` consumes the item.                                                                                                                                                                                                                                                                                          | § 28.3.                                                                                                                                                              |
| § 11.1         | Seven more types follow `rerun-ci`, in this order: `launch-follow-up`, `launch`, `offer-wave`, `open-integration-pr`, `cleanup`, `stalled`, `retarget`.                                                                                                                                                                                                                                                                               | D67, second half.                                                                                                                                                    |
| § 11.1, § 12.3 | `launch-follow-up`, which § 11.1 does not have, is raised by a `changes-requested` item that is not consumed, when a slot is free and no agent is at work on the leaf. Its action is `launch <leaf> --follow-up`, then `inbox done`.                                                                                                                                                                                                  | The item waits for the orchestrator as the others do, and § 11.1 named nothing for it.                                                                               |
| § 11.1         | Each agent to start takes one of the free slots, the follow-ups first, then the picked leaves in the order picked: what does not fit is not told until an agent finishes. `launch` is told for each leaf of a `wave-picked` item that is still launchable; the action of the last one closes the pick with `inbox done`, and a pick with no leaf left to launch raises one `launch` item about no leaf, whose action is `inbox done`. | A pick is checked against the free slots when it is given (§ 28.2), and the slots may be taken since. An item must leave the inbox once nothing of it is left to do. |
| § 11.1         | `offer-wave` is told once, with the leaves that are launchable and the free slots, while no pick waits in the inbox.                                                                                                                                                                                                                                                                                                                  | One question for the developer.                                                                                                                                      |
| § 11.1         | `stalled` reads the agent's last trace: the start of its launch, the last commit of its branch, or its last run or start marker in `runs.jsonl`. GitHub's runs are not read.                                                                                                                                                                                                                                                          | What pr-tree has without another call.                                                                                                                               |
| § 11.1         | `cleanup` is told while this clone has the worktree's folder or the local branch of a merged leaf's last launch. `retarget` is told for an open PR whose base is not the branch its leaf's group targets, once the leaf it is stacked on is merged. `open-integration-pr` is told for a feature branch that has leaves, all merged, and no PR.                                                                                        | § 11.1.                                                                                                                                                              |

### 28.6 Cleaning up

| Amends       | As built                                                                                                                                                                                                                                                                                                                                                                                                                                           | Why                                                                                                                              |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| § 11.7, § 15 | `pr-tree cleanup <leaf> [--story <story>]` finds the story as `launch` and `check` do, and works on the worktree and the branch of the leaf's last launch. It asks GitHub for the PR as it is, and refuses, with every reason: a leaf never launched, a branch without a PR, a PR that is not merged, a worktree with changes not committed, a worktree with files Git does not track (each named), and a command run from the worktree to remove. | What it removes cannot be brought back from the state, so the merge is read at that moment. An untracked file is work too.       |
| § 11.7       | The branch is deleted with `git branch -D`, after `git worktree prune`.                                                                                                                                                                                                                                                                                                                                                                            | A PR merged by squashing leaves the branch unmerged for Git; a worktree whose folder was deleted by hand still holds its branch. |
| § 11.7       | It removes whichever of the two is left, says which, and says so when neither is.                                                                                                                                                                                                                                                                                                                                                                  | A clean-up done half by hand must still end.                                                                                     |

### 28.7 Waiting, and the remote

| Amends       | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Why                                                                                                                                                                                                                                                                                                                                           |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 11.1, § 15 | `pr-tree wait <story> [--timeout <seconds>] [--poll <seconds>]` reads the orchestrator's queue when it starts, then again every `--poll` seconds (5 by default, 0.1 at least), and ends as soon as the queue holds an item the orchestrator can act on, or an `offer-wave` or a `stalled` item it did not hold at the start: it then prints the whole queue, as `next` does. Such an item is told by its type, its leaf and its action, not by its reason. On timeout (540 seconds by default, a day at most) it prints that nothing is new and ends with code 0. | An item that reached the queue between `next` and `wait` must not be missed, so `wait` ends at once on anything to act on. An item that waits for the developer (`offer-wave`) or that the orchestrator looked at (`stalled`) must not end every `wait` at once. A reason may hold a count that changes, such as the minutes without a trace. |
| § 11.1       | `next` with an empty queue names `wait` as what to run.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Every command says what to do next (§ 15).                                                                                                                                                                                                                                                                                                    |
| § 12.6       | `git fetch origin` is run each time GitHub was just asked and answered, by whatever reads the state then: the server, `wait`, `next`, `status`. It fetches every branch of the remote, not the plan's only, and a remote that does not answer, or a clone without one, changes nothing. It is given 20 seconds and may not ask for a password.                                                                                                                                                                                                                    | One call that cannot fail on a branch the remote lacks. The GitHub cache already spaces the polls for everything that reads the state.                                                                                                                                                                                                        |

### 28.8 The "where we are" block

| Amends       | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Why                                                                                                                |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| § 11.3, § 15 | `pr-tree pr-context`, run from a leaf's worktree, prints a Markdown section: the ticket, as a link when the settings name a Jira (`<baseUrl>/browse/<ticket>`); the leaf's rank among the plan's leaves and its lane; each leaf it needs with its PR (number and state, or none yet), its purpose and the names its accepted report exports; the leaves that need it; and, for a stacked leaf, that the diff shows this leaf only and where the PR will be retargeted. | D36.                                                                                                               |
| § 11.3       | The block is written in the settings' `language` (`en` or `fr`), the one the pages start in.                                                                                                                                                                                                                                                                                                                                                                           | The settings name no language for PR descriptions; a repo whose pages are read in French writes its PRs in French. |
| § 10.2       | The PR step of the brief tells the agent to paste what `pr-tree pr-context` prints at the top of the description.                                                                                                                                                                                                                                                                                                                                                      | The agent learns of the command where it opens the PR.                                                             |

### 28.9 After the review of the queue, `wait`, `cleanup` and `pr-context`

| Amends | As built                                                                                                                                                                                                                                                                                       | Why                                                                                                                        |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| § 28.5 | An approval in the inbox raises `approve-plan` with `plan approve --inbox` only when its `planHash` is the plan's as it is and the plan is not approved; otherwise its action is `inbox done`, and to ask the developer again when the plan changed.                                           | `plan approve` refuses an approval of another plan and leaves it in the inbox: the item would never leave the queue.       |
| § 28.5 | A `changes-requested` item on a leaf whose PR is no longer open, or that the plan no longer has, raises `launch-follow-up` with `inbox done` as its only action.                                                                                                                               | No follow-up can be launched on it.                                                                                        |
| § 28.5 | `rerun-ci` is told for an open PR only. `open-integration-pr` is told again when the branch's PR was closed without a merge. No slot is free when more agents work than the developer's `agentsAtATime`. `stalled` leaves out a date it cannot read and takes a date in the future for now.    | A merge cancels the runs under way. A closed PR took the branch nowhere. `agentsPerWave` may be lowered while agents work. |
| § 28.5 | The state is given the inbox items not consumed only, and looks for a worktree and a local branch only for the leaves whose PR is merged. The date of a branch's last commit is read with its hash.                                                                                            | Fewer Git processes per reading of the state, which runs every 5 seconds.                                                  |
| § 28.6 | `cleanup` also refuses a local branch that holds a commit the merged PR does not (it would be lost with the branch), and a branch checked out in the main checkout. It reads the worktree only once the merge is known, and names what it removed that Git ignores (`node_modules`, a `.env`). | Deleting must lose nothing silently. An ignored file is not a reason to refuse: every worktree has some.                   |
| § 28.8 | The block says "stacked" only for a leaf launched from another leaf's branch: a leaf planned as stacked and launched from its target branch, its parent being merged by then, is not. A needed leaf the plan no longer has is named by its id.                                                 | § 28.1. A correction may leave an id behind.                                                                               |

### 28.10 The page acts

| Amends         | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Why                                                                                                                                                                                                  |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 16.3, § 9.6  | In a page given by a server, the bar's button sends the corrections as inbox items in one request (kept all or none), and the approval dialog sends a `plan-approved` item with the sentence ticked and the hash of the plan shown. In a page written as a file both stay texts to paste in the conversation.                                                                                                                                                                                                                                   | A file has no server to write the inbox.                                                                                                                                                             |
| § 16.7         | The bar says what became of what was sent: kept (the corrections leave the bar), refused (the server's own reason, the corrections stay), or not answered (the text to paste is offered instead). A second click while the server answers sends nothing.                                                                                                                                                                                                                                                                                        | Nothing the developer wrote is lost, and nothing is sent twice.                                                                                                                                      |
| § 16.3         | The approval is not offered while one waits in the inbox, nor while corrections sent wait for the orchestrator ("Your corrections are sent: approval is offered once the orchestrator has applied them."). Every page reads both from the state's `waitingInInbox`: whether a change of plan waits, which plan questions are answered there, whether an approval of the plan as it is waits, which leaves have changes asked, which leaves a pick waiting there launches (`leavesOfWavePicked`). An approval of an earlier plan blocks nothing. | A page loaded again before the orchestrator acted would offer to approve twice, or to approve a plan about to change.                                                                                |
| § 12.1, § 16.3 | The state says the plan's hash (`plan.hash`). A page given by a server compares it, and whether the plan is approved, with what it was drawn from: when they differ it says the plan changed since it was opened and offers to load the page again. It does not load itself again.                                                                                                                                                                                                                                                              | The Plan view is drawn once from the plan; only the state is live. A page that reloads by itself would take away a field the developer types in.                                                     |
| § 16.4         | The Follow view has no bar of prepared items: each move is sent from where it is prepared. The answers to a leaf's questions go together with the one button of the leaf's questions (§ 16.4), a request for changes with the button under its field in the leaf's panel.                                                                                                                                                                                                                                                                       | A move stands alone: nothing has to be applied together, unlike the corrections of a plan, which are rendered once. The questions of one leaf are read together, so their answers are sent together. |
| § 16.4         | What the developer prepares (the option picked and the words typed for a question, the changes asked on a leaf) is kept by the view, per question and per leaf, and drawn again with the caret where it was when a state arrives.                                                                                                                                                                                                                                                                                                               | The view is drawn again at each change of the state: a field would be emptied under the developer's hands.                                                                                           |
| § 16.4         | An answer, a request for changes or a pick the inbox holds shows as sent until a state computed after the inbox kept it arrives: the server answers a kept request with its time (`at`), and computes the state again at once for the pages that listen. Changes can be asked on a leaf whose pull request is open and that no agent works on; while a request waits for the orchestrator the panel says so, and the inbox refuses a second one, as it refuses a second pick of leaves.                                                         | Without it the question would keep asking until the next reading, 10 seconds later, and be answered twice; a state computed before the item was kept would take the note away.                       |
| § 13.3         | The developer's queue has its six types. `decide`: a question of the plan without an answer. `approve`: the plan is not approved, was rendered as it is and breaks no rule. `pick-wave`: the orchestrator's queue holds `offer-wave`, whose leaves and free slots it carries. A decision or an approval that waits in the inbox raises nothing, nor does an approval while corrections wait.                                                                                                                                                    | One computation of the free slots serves both queues. What the developer gave already is the orchestrator's move.                                                                                    |
| § 16.4         | The `decide` and `approve` cards show the Plan view. The `pick-wave` card sends its pick itself, as a `wave-picked` item. The orchestrator's `offer-wave` proposes the first leaves in the plan's order, up to the free slots, leaving out a leaf whose exclusive resource an agent at work or an earlier proposed leaf holds; the card ticks that proposal, and no more boxes than the free slots can be ticked. The summary line says the agents at work over the plan's agents per wave ("1 agent au travail sur 2").                        | No bar of prepared items (above). The proposal is a pick `pr-tree launch` takes as it is.                                                                                                            |
| § 16.4         | While a pick of leaves waits for the orchestrator, the queue of the Follow view shows a note in place of the `pick-wave` card: "Wave sent: the orchestrator launches 4.1." It lasts until the orchestrator closes the pick with `inbox done`, and the empty queue's sentence is not shown beside it.                                                                                                                                                                                                                                            | No `offer-wave` is raised while a pick waits, so the card is gone: without the note the page would say nothing of the pick until the leaves are launched.                                            |
| § 9.6          | A `plan-answer` to a plan question answered already is kept, and replaces the answer: the developer changes their mind.                                                                                                                                                                                                                                                                                                                                                                                                                         | The question stays in the plan until the orchestrator applies the answer.                                                                                                                            |
| § 16.7         | Corrections typed while the server answers stay in the bar: only those sent leave it once kept.                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Nothing the developer wrote is lost.                                                                                                                                                                 |

### 28.11 The loop's acceptance

| Amends   | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Why                                                                                                                                                 |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 18, M4 | The acceptance is played on a throwaway repo with a folder as its remote and the stand-in for `gh` (`tests/e2e/loopJourney.e2e.mjs`, in Firefox): on a plan approved with the real commands, the developer launches the proposed wave from the `pick-wave` card, and the queue's note says the pick waits until the leaf is launched; `pr-tree wait` ends on a `launch` item and the test runs the commands of its `Do:` line; the agent's report asks a question; `wait` ends on `check-report`, then, once the developer answered in the leaf's panel, on `apply-answer`, applied with `question apply --how no-change`. The page follows each step without being loaded again. `tests/demo/loop-demo.sh` plays the same loop in a terminal, the developer's moves sent with `curl` as the page sends them. | D68: M4 is tested on throwaway repos until its run on a real story with the developer, played on NC-1629 and accepted on 2026-12-08 (§ 28.16, D76). |

### 28.12 Review comments

The developer settles review discussions in the GitHub review threads of the leaves' PRs: the orchestrator posts a reply with numbered options, and the developer answers in the thread (« 1 »), or writes a request of their own there.

| Amends         | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| § 11.1, § 13.4 | The queue gains `review-comment`, after `apply-answer`: one item per PR that holds comments of the developer waiting for the orchestrator. Its `leaf` is the leaf whose PR it is; it carries `reviewComments`, per comment: the leaf, the PR's number, the thread's URL (its first comment's), the file and the line the thread is about, the comment (id, URL, author, date, text) and the thread's comments before it, as far as they were read. `next` and `wait` print, under the reason, per comment: where it is (`In <file>, line <n>: <thread's URL>`), each earlier comment (`Before:`) and the comment (`Comment <id>:`), each with its author and date. Its action is that of § 28.14. | The developer's answer reaches the orchestrator with the question it answers. An item the orchestrator can act on ends `wait` at once (§ 28.7).                                                                                                                                                                                                                                                                                                                                                                          |
| —              | **Who wrote a comment.** Everything is posted under the developer's GitHub account, agents included: the login cannot tell them apart. Every comment an agent or the orchestrator posts on GitHub starts with « 🤖 » (`AGENT_COMMENT_MARKER` of `scripts/lib/reviewComments.mjs`), once quote signs, emphasis and spaces are left out: `> 🤖 _AI-generated…_` counts. A comment is the developer's when the PR's author wrote it and it does not start so.                                                                                                                                                                                                                                        | The PR's author is what the query of § 12.6 already reads; the login `gh` runs as would cost a call and is the same account. Agents already open their replies with « 🤖 ».                                                                                                                                                                                                                                                                                                                                              |
| —              | **When it waits.** A comment of the developer waits while its thread is not resolved, no « 🤖 » comment follows it in the thread, and it is not marked handled. A comment written before the plan's review threads were first read (`watchingSince` of `review-comments.json`) waits only when a « 🤖 » comment comes before it in its thread.                                                                                                                                                                                                                                                                                                                                                    | A reply of the orchestrator, or a resolved thread, says on GitHub itself that the comment was taken: nothing to run. `review-comment done` covers the comment acted on without a reply. Without the start date, every finding of the developer's own earlier reviews would wait at once on the first run; an answer to the orchestrator's question waits even when written before, since that is what the orchestrator waits for. The approval's date would not help: a plan in progress has had its PRs reviewed since. |
| § 15           | `pr-tree review-comment done <story> <comment id>…` keeps the comments in `handled` of `review-comments.json`: several ids at once, as the item's action gives them. A comment that does not wait (handled already, answered, resolved, or not the developer's in an open PR of the plan) is left out and named; the command is refused when none of them waits.                                                                                                                                                                                                                                                                                                                                  | The same comment never ends a `wait` again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| § 6.1, § 12.6  | `github.reviewCommentPollSeconds` (default 30): the review threads are asked at their own pace, apart from the PRs' (`github.pollSeconds`), in one GraphQL query for the open PRs of the leaves, kept in `github-review-threads.json` with the same back-off on failure. Per PR the last 50 threads, per thread its file, its line, its first comment and its last 10. Any reading of the state asks: the server while a page listens, `wait`, `next`, `status`. The file `review-comments.json` is written by the first reading that finds an open PR.                                                                                                                                           | A thread is answered while the orchestrator waits: 30 seconds is the delay the developer accepts. The query costs about one point of the hourly allowance per open PR, some 120 points an hour per open PR.                                                                                                                                                                                                                                                                                                              |
| —              | The threads of an integration PR are not read; a thread longer than 11 comments is read without its middle comments; a GitHub that fails before the threads of a PR were ever read leaves it without comments until it answers.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Open leaves' PRs are where the review discussions happen.                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

### 28.13 Every open PR in « À toi »

A PR the developer commented on, or asked changes on, left the queue while an agent reworked it and while the orchestrator checked the new commits: the section said nothing of it, and the developer had to find it in the tree to know whether it was ready.

| Amends                                  | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Why                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 13.1, § 13.3                          | The state gains `pullRequestsWaitingOnOthers`: one entry per open PR that no item of `developerQueue` is about, a leaf's or a feature branch's. An entry has the `node`, the PR's `prNumber` and `url`, a `reason` and `since`. They come in the plan's order, a feature branch's PR after those of its leaves. `developerQueue` has seven types, in this order: `decide`, `approve`, `answer`, `pick-wave`, `ci-failed`, `merge`, `review` (§ 13.3).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | With the queue, every open PR of the plan is told once. A list apart keeps "what waits for the developer" the only meaning of the queue, for everything that counts it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| § 13.3                                  | Ten reasons, the first that fits: `agent-at-work` (the leaf's launch is live, a first run or a follow-up; since the agent was started), `review-comment-answer` (a `review-comment` item of the orchestrator's queue is about the leaf, § 28.12; since the oldest such comment), `follow-up-launch` (a `changes-requested` item waits in the inbox for the leaf; since it was given), `answer-apply` (every question of the leaf is answered and one is not applied; since the first answer, or since the question was asked when the answer is not kept), `orchestrator-check` (a `check-report` item of the orchestrator's queue is about the leaf, § 28.5; since the PR's last push, or since the report when GitHub does not date the push). Then, for a PR the developer reviewed, what holds its merge (§ 8.5, step 13): `ci-running` (since the PR's last push, when GitHub dates it) and `ci-rerun` (a check cancelled, for the orchestrator's `rerun-ci`), as the step `ci` says; `leaf-merge` (a leaf it needs is not merged; the entry names them in `leaves`); `retarget` (a stacked leaf whose parent is merged and whose PR still targets the parent's branch, for the orchestrator's `retarget`). A feature branch's PR is told `leaf-merge` while one of its leaves is not merged, then its CI's reason: `ci-failed` (a check of its last commit failed), `ci-running` or `ci-rerun`. A leaf's reviewed PR whose CI failed is a `ci-failed` item of the queue, not an entry. Otherwise `other`, with no date: the page says the status of the leaf (§ 13.2) or of the feature branch. `other` is left with: a reviewed PR that targets a branch other than the leaf's own while not stacked (its step `pr` failed) and whose CI did not fail; a draft that carries `github.reviewedLabel`, which is not to merge; a leaf whose last launch ended without a report; a feature branch's PR whose last commit has no check, or that targets a branch other than the main branch.                                                                      | A PR in several of these states is told the one that leaves it the farthest from the developer's review or merge. An agent at work is changing it now, so the rest is about to be out of date. What the developer asked or answered will change it again, and is what they remember doing. The orchestrator's check may ask for changes too, which would run the CI again. The CI is about this PR alone, so it comes before the leaves it needs; a retarget is only asked for once the parent is merged. On a feature branch, each leaf merged brings commits its CI checks again, so its leaves come first. Every fact is one the state already had: no call to GitHub is added. |
| § 8.1 (steps 12, 13), § 13.2            | While a review comment of the developer waits for the orchestrator (§ 28.12) or their request for changes waits in the inbox, the leaf's `developer-review` and `merged` steps are not `yours`, as while a question waits: the steps' rules read it from `hasDeveloperRequestWaiting`, which `computeState` works out per leaf. The leaf's status is then `reported` where it would be `to-review`, `ready` where it would be `mergeable`; its PR leaves the queue and is listed with `review-comment-answer` or `follow-up-launch`. More generally, `merged` is `yours` as soon as the developer reviewed the PR and nothing is under way on the leaf (§ 8.5, step 13): the steps of the agent left undone are listed on the merge card, and what is under way names who the PR waits for. The statuses `mergeable`, `ci-failed`, `to-review`, and `question` for a question open, come before `failed`, so that a PR to review, to merge or to send back, or a question to answer, is counted for the developer though a step failed. `counts.yours` is the number of distinct leaves the queue's items are about, so that the two cannot disagree. A reviewed PR whose CI failed with nothing else under way is the developer's to send back: step 13's facts say `isFailedCiTheDevelopersMove`, from which come the leaf's status `ci-failed`, the queue's `ci-failed` item placed before `merge`, `counts.yours` and the tree's "only what waits for me". Once the orchestrator answered the comment, marked it handled, or launched the follow-up, the step is `yours` again and the PR comes back to the queue.                                                                                                                                                                                                                                                                                                                                                                                                                                             | The PR is about to be answered or changed: what the developer would review or merge now is not what they will have to review or merge. Deciding it in the steps makes every reader agree without a filter of its own: the queue, the heading's count and the page's title, `counts.yours`, the tree's status and its display choice "only what waits for me", the notifications.                                                                                                                                                                                                                                                                                                   |
| § 13.3                                  | A PR whose leaf has an open question is told by its `answer` items only. An integration PR that is not to merge is `other`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | The answer is the developer's move on that PR. The review threads of an integration PR are not read (§ 28.12), and no agent works on a feature branch.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| § 16.4                                  | The page lists them in a second list of the section, under the queue's cards, the wave's note and the sentence of an empty queue. A card is greyed, names the leaf or the branch, and its tag names the reason: "Agent au travail" / "Agent at work", "Commentaire en attente" / "Comment waiting", "Changements demandés" / "Changes requested", "Réponse envoyée" / "Answer sent", "Vérification en attente" / "Check waiting", "CI en échec" / "CI failed" (a feature branch's PR), "CI en cours" / "CI running", "CI à relancer" / "CI to run again", "Attend un merge" / "Waits for a merge", "À recibler" / "To retarget". The line under it says "#2222 · " and the reason in a sentence: "un agent y travaille", "ton commentaire de revue attend une réponse", "les changements que tu as demandés attendent le lancement d'un agent", "ta réponse attend que l'orchestrateur l'applique", "ses derniers commits attendent la vérification de l'orchestrateur", "sa CI a échoué sur son dernier commit" (a feature branch's PR), "sa CI tourne", "sa CI a été annulée : l'orchestrateur la relance", "attend le merge de 4.1, 4.2", "elle vise encore la branche de la feuille mergée : l'orchestrateur la recible" (in English: "your answer waits for the orchestrator to apply it", "its CI failed on its last commit", "its CI is running", "its CI was cancelled: the orchestrator runs it again", "waits for 4.1, 4.2 to be merged", "it still targets the branch of the merged leaf: the orchestrator retargets it"), each followed by "depuis le _time_" when the reason is dated. A `merge` card whose steps before the review are not all done adds the line "étapes non faites : _steps_" / "steps not done: _steps_", the steps named as the panel names them; `pr-tree status` adds "steps not done: _steps_" to the merge line in the same words. For `other`, the tag is the status of the leaf or of the feature branch as the tree says it ("Relue", "En attente"), and the line says "#2222" alone. A click picks the node in the tree. | One look at the section tells which PRs are the developer's and why the others are not.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| § 16.4, § 16.6                          | The heading's count and the page's title count the queue's items only. The display choice "only what waits for me" still reads the queue alone. `pr-tree status` prints the list only with `--json`; `wait` and `next` read the orchestrator's queue and are unchanged.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | What does not depend on the developer must not call them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| § 8.5 (step 13), § 13.2, § 13.3, § 16.4 | A reviewed PR whose last commit failed a check, with nothing else under way on its leaf, is a counted card of the queue: type and status `ci-failed`, tag « CI en échec » / "CI failed", the line « sa CI a échoué sur son dernier commit : elle ne peut pas être mergée telle quelle, demande des changements » / "its CI failed on its last commit: it cannot be merged as it is, ask for changes", and in its panel the link to the PR and the field that asks for changes. Its own type rather than a `merge` card with one more line: step 13 stays not `yours`, the tree does not say "Prête à merger", and the card's tag does not say "Merger".                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Nobody else acts on it: no agent works on the leaf, and the orchestrator does not launch a follow-up the developer did not ask for. Greyed, it waited for no one. One fact of step 13 decides it, so the card, the count, the tree's status and its filter cannot disagree.                                                                                                                                                                                                                                                                                                                                                                                                        |

Who acts on a failed CI of a reviewed PR is the developer by default; a repo setting that hands it to the orchestrator, which would then launch the follow-up that fixes the CI by itself, is a candidate setting, not built.

Known limit: with `github.reviewedLabel`, the label stays on the PR while a follow-up works, so once the follow-up reported, its push after the label makes the review the developer's move again: the review card can come back before the orchestrator's check of the follow-up's commits.

### 28.14 A submitted review is one piece of work

The developer reviews a PR with "Start a review": GitHub keeps each comment to them alone (state `PENDING`) until they submit the review. Every script asks GitHub with the developer's own account, so GitHub returns those comments to it.

| Amends                 | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | Why                                                                                                                                                                                                                                                                                |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 12.6, § 28.12        | **A review not submitted does not exist.** Both queries ask each review comment's `state`, and the PRs' query each review's. A thread whose first comment is `PENDING` is not read, nor a `PENDING` comment in an older thread, nor a `PENDING` review: they are in no count (`resolvedThreadCount`, `openThreads`, `selfReviewCount`), in no item, in no cache file, and neither `wait`, `next`, `status` nor the page shows them. Once the review is submitted, its comments are all read at the next poll.                                                                                                                                                                                                                         | The developer is still writing: a comment taken alone starts work the next comment may change, and a reply posted in its thread joins the developer's own pending review. Submitting is the signal GitHub already has.                                                             |
| § 11.1, § 28.12        | **One `review-comment` item per PR**, with every comment of the developer that waits on it. Its reason gives the count: `the developer wrote 4 review comments on the pull request #2204 of the leaf 2.5`. Its action: answer each question in its thread, with a comment that starts with « 🤖 »; give all the changes asked to **one** follow-up agent, never one agent per comment (one commit per comment is fine), with the command `pr-tree launch <leaf> --story <story> --follow-up "<each change asked, with its thread>"`; then mark handled the comments not answered in their thread, with the one command `pr-tree review-comment done <story> <id> <id>…` that names them all (it leaves out those answered meanwhile). | One launch, one run of the CI and one check for a review, where a launch per comment costs as many of each. The comments stay waiting until they are answered or marked: marking them once the follow-up is launched keeps `wait` from ending on them again while the agent works. |
| § 11.2, § 28.1, § 28.4 | **`check` ends a follow-up.** When `pr-tree check <leaf> --file` accepts a check, which is always of the PR's last commit, while the leaf's last launch is a follow-up that is live, it notes the launch ended in `launch-notes.jsonl`, with the reason `follow-up checked at <the commit's first 7 characters>`, and prints it: `The launch of the leaf 2.5 is ended: follow-up checked at 9062631. Its slot is free; the leaf keeps what its agent recorded.` A first run is not ended so: without its report, `check` is refused.                                                                                                                                                                                                  | The work the follow-up was for is pushed and read: nothing is left for its agent, whether it reports or not. Otherwise the page says "agent at work" on a PR that is ready for the developer.                                                                                      |
| § 15, § 28.1           | `check --file` takes `--usage <name>=<number>,…`, as `launch --usage` does, and notes it of the leaf's last launch, a follow-up it ends or not; `--usage` without `--file`, or with words that are not names and whole numbers, is refused before anything is read.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | What the follow-up's agent cost is recorded by the command that ends it.                                                                                                                                                                                                           |
| § 11.4, § 28.1         | **The follow-up's brief ends with the checks.** Its steps: one commit per change, then push; reply in the PR threads it settles, each reply starting with « 🤖 », and resolve them; only when a question is left for the developer, a report that asks it; last, on its last commit, `pr-tree run checks`, then `pr-tree gate`. A follow-up that reports ends at its report, as a first run does.                                                                                                                                                                                                                                                                                                                                     | A commit makes the step `checks` wait for a new run (§ 8.5 step 4): the run is the brief's last step whatever the follow-up is for. The orchestrator's check ends the launch, so a report is asked only for what the check cannot carry: a question.                               |

Known limit: a follow-up whose agent pushed without a report raises no item of the orchestrator's queue; the orchestrator runs `pr-tree check <leaf>` when its tool tells it the agent stopped.

### 28.15 Three fixes from the run of NC-1629

| Amends                 | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Why                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| § 11.2, § 28.1, § 28.2 | D73. `pr-tree launch <leaf>` and `pr-tree inbox add --type wave-picked`, when the state they read says the leaf (or a picked leaf) is `blocked`, ask GitHub for the PR of each launched leaf it still needs, one request per branch, keep the answers in `github.json`, and read the state again. A leaf that waits for nothing, or for a leaf never launched, asks nothing more. When GitHub fails, the refusal is the one of the last poll, followed by `GitHub could not be asked again whether the needed leaves are merged by now, so this is what it last said: <reason>. Run the command again.` The page's own pick (`POST …/inbox`) does not ask again: it offers only the leaves its state shows as launchable. | A merge is unknown to the plan folder for up to `github.pollSeconds`; `pr-tree check <leaf>` was the way round it.       |
| § 11.7, § 28.6         | D74. `pr-tree cleanup <leaf>` lists the processes of the machine with `ps -axo pid=,ppid=,lstart=,command=` and their working directories with `lsof -a -d cwd -Fn`, on macOS and Linux alike. A process runs from the worktree when its working directory is the worktree or inside it, or when its command line names the worktree or a path inside it (the worktree's path as recorded, and with its links followed). The command's own process and its parents never count. With one or more, the command exits with 2 and removes nothing: it lists each (pid, start time, the first 160 characters of the command line) among its other reasons.                                                                    | Removing the folder under a development server ends it, or leaves it writing there.                                      |
| § 11.7                 | `--stop-processes` sends SIGTERM to the processes listed, once nothing else is in the way of the removal, then lists again for up to 3 seconds. What still runs from the worktree then (a process that did not end, or one started meanwhile) is listed, and nothing is removed. No SIGKILL is sent. When `ps` or `lsof` cannot be run or fails, nothing is removed, with the reason.                                                                                                                                                                                                                                                                                                                                     | A process that ignores SIGTERM is the developer's to look at. Without the list, nothing says that no process runs there. |
| § 11.7, § 28.6         | A folder at the worktree's path that Git does not work in as a checkout's root, and that has no `.git`, is what a removed worktree leaves when a process wrote there again: it is removed (unless a process runs from it), and the command names it and its entries. Nothing is asked of Git about it. A folder with a `.git` that Git cannot read is refused, to be looked at by hand.                                                                                                                                                                                                                                                                                                                                   | Git's commands failed there ("directory entry not superset of prefix"). A checkout Git cannot read may hold work.        |
| § 11.1, § 28.5         | The action of a `cleanup` item says that the command checks the processes by itself and refuses when one runs, and that stopping them (`--stop-processes`) is the developer's call, to ask first.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | The orchestrator listed the processes and cleaned up in one shell line: the list could not stop it.                      |
| § 12.1, § 12.5, § 27.4 | D75. `serve` takes the token of an existing `server.json` when it is 32 characters of base64url, as the server draws them, and draws one otherwise. The file is rewritten at each start, readable by its owner only, and is not removed when the server stops; a second `serve` still recognizes a running server by asking its port with its token. `serve --new-token` draws a new token, and is refused while the clone's server runs.                                                                                                                                                                                                                                                                                 | The address died at each restart: the open tab and the bookmarks with it.                                                |
| § 16.2, § 27.5         | A page left open connects again by itself when its server comes back on the same port; "Server started again" shows only after `--new-token`, or once `server.json` was deleted.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | The token it holds is still the server's.                                                                                |

No `TODO:` and no known limit of this section named these three: nothing is removed from it.

### 28.16 The acceptance on a real story

| Part of the acceptance (§ 18, M4)                                            | On NC-1629                                                                                                                         | What did not hold                                                                                                                                                                                                                                             |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A wave is picked in the page and launched by the orchestrator through `wait` | Held: the developer picked the waves on the `pick-wave` card, and each launch followed the `Do:` line of the item `wait` ended on. | A launch the developer asked for in the conversation is no pick of the page: the orchestrator recorded it with `pr-tree inbox add --type wave-picked`.                                                                                                        |
| A question is answered in the page and applied                               | Held on several leaves: `wait` ended on `apply-answer`, and the answer was applied with `question apply`.                          | An answer given in the conversation leaves the question open in the page until the orchestrator records it with `question answer` and `question apply`.                                                                                                       |
| No state is rebuilt by hand in the session                                   | Held: `status`, `next` and `wait` told where each leaf stood, over five days and several sessions.                                 | For about a minute after a merge the needed leaf was still read as not merged (fixed, D73). A merged leaf shows its step `code` as waiting, and at times `simplify` or `review` as failed, because its commits are no longer found once the branch is merged. |

The run cost at least 5.0 million tokens and 5 h 20 of agents' work, as the launches recorded them (two follow-ups recorded none); the cost is not part of the acceptance. Not shown by this run: the comments of a review not submitted being left unread on a real pending review (D71), the page connecting again after its server restarts (D75), and the listing of processes on Linux (D74).

## 29. M5 as built: departures and gaps filled

Written from 2026-12-08, a section per part of M5 (§ 18) as each is built. As § 25, § 27 and § 28 do, this section records where the code departs from the sections above or fills a gap they left. **This section wins over the one it names.**

### 29.1 The fixes before the instructions

| Amends                         | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Why                                                                                                                                                                                        |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| § 8.6, appendix B              | D77. The report's `prUrl` is optional, and `stoppedBeforePr` (a text: why the agent could not open its pull request) may take its place. With `stoppedBeforePr`: `prUrl` is absent, the branch has no pull request on GitHub, `questions` holds at least one question, and the findings of a step no file was accepted for are not asked. Without it the rules are unchanged, and the refusal for a branch without a pull request names the field. The step `report` is done by such a report, its fact `prUrl` absent.                                                                                                                                                                                                                                                                                                                                                                                                                                        | On NC-1629 two agents stopped at a closed gate could not register their question (leaves 2.4 and 2.9).                                                                                     |
| § 6.1, § 8.4                   | D78. For `run checks`, a changed file belongs to the package whose `path` is the deepest folder it sits in, and to the leaf's package when it sits in none. The leaf's package runs its checks first, then each other package that holds a changed file, in the order of the settings; `{files}`, `{testFiles}` and `{package}` are those of the package whose command runs. A package's `path` is read the same with or without `./` and a last `/`; a package that is the whole repo (`.`) holds what no deeper package does. `run setup` and `run smoke` are unchanged: the setup of another package the leaf touches is not run.                                                                                                                                                                                                                                                                                                                           | A leaf of one package that changed a file of another was linted by the wrong rules, and the other package's tests never ran (leaf 2.9).                                                    |
| § 9.2, § 9.5                   | D79. `owns[].change` takes `delete` beside `create` and `modify`. For F2 a deleted file is a written file; for F3 it must exist or be created by a leaf the leaf needs; the warning `modify-outside-package` holds for it too. A report's `filesTouched` may name the path a renamed file had before, beside its new path, which stays required.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | Git shows a move as a rename, which the plan could only declare as `modify` and the report could not name (leaf 2.8).                                                                      |
| § 9.5                          | D80. `plan render` reads which leaves are merged from what the plan folder last kept of GitHub, without asking it: a launched leaf whose branch's pull request is merged. Such a leaf is in no F2 pair. F3 is asked of the leaves no agent was started on only: a launched leaf found its files when it started, and what it created since exists. For F3 a path exists when the commit the plan is built on holds it, or `origin/<branch>` of a target branch of the plan does.                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | A leaf added once others were merged was refused for writing "at the same time" as a merged leaf, and for modifying a file that existed on the story branch only.                          |
| § 9.8, § 10.2, § 11.2          | D81. `pr-tree decide <story> <leaf> "<words>"` appends `{ leaf, text, at }` to `later-decisions.jsonl` in the plan folder and writes the briefs again. It is refused for a leaf that is not in the plan, for empty words, and for a launched leaf (a follow-up takes the decision). The slot `{decided}` lists the plan's `decided` lines, then these, each followed by "(decided by the developer on <date>)"; `launch` reads them too. The plan and its approval are untouched.                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | A decision taken while reviewing another PR had no place but the orchestrator's prompt (§ 26.9, lesson 3).                                                                                 |
| § 8.5, § 11.4, § 28.3, § 28.14 | D82. `pr-tree findings <step> <file>` takes a `target.base` that is the commit the last accepted file of the step ended on: what is kept then goes from the earlier `target.base` to the new `target.head` and holds the earlier findings followed by the new ones, and `earlierReviews` (written by the CLI only) keeps, per review added to, the commit it ended on and how many findings the file held by then: the same file registered again replaces its own findings, not the leaf's. Any other base than the leaf's own is refused, the message naming both. The brief of a follow-up on a leaf with an accepted review has a step for it, between the commits and the replies: the review of its own commits, with the tool's review named as in the first brief. `pr-tree report` opens no question whose text a question of the same leaf already has, unless that one was withdrawn; it still withdraws only the open questions of its own launch. | Each follow-up paid a whole review of the leaf for a change of two lines, its findings file replaced the leaf's earlier one, and its report asked the answered questions again (leaf 2.5). |
| § 10.2                         | D83. The slot `{where}` of a brief, and the "Where" list of a follow-up's brief, end with a line that gives `node <absolute path of bin/pr-tree.mjs>` as what to type wherever the brief writes `pr-tree`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Each agent searched for the command, or the orchestrator pasted it in its prompt.                                                                                                          |
| § 11.4, § 14.3, D34            | D84. `launch --follow-up` ends on "start a fresh agent"; resuming the leaf's own agent is no longer offered.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | On NC-1629 a fresh agent cost 99 k tokens against 151 k for a resumed one, for more work.                                                                                                  |

### 29.2 The brief carries the developer's rules

| Amends                     | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Why                                                                                                                           |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| § 6.2, § 26.9 (lesson 4)   | D85. `standingRules`, a list of texts, is a preference: read from the clone's file, then the developer's own, the first that gives it winning whole. Unlike the other preferences it is not copied into a plan: `plan init`, `plan render`, `plan approve`, `decide` and `launch` read it each time they write a brief. The four commands of a plan that exists read that one preference only: what the others say (a tool, the sizes) is not judged again. `settings check` says how many rules were read. | A rule the developer adds reaches the briefs still to write of a plan under way.                                              |
| § 10.1, § 10.2, appendix A | `{standingRules}` is a required slot: a fixed text without it is refused by every command that reads it, with the other missing slots. It is filled with one line per rule, or "The developer gave no standing rule.". The default fixed text puts it under "The developer's standing rules", after what was decided for the leaf.                                                                                                                                                                          | On NC-1629 the seven rules were pasted by hand in each agent's prompt.                                                        |
| § 10.2                     | D86. The PR step reads: open the draft through the tool's `openPr`, "which writes its description" when the settings name one; then, in every case, what the description must be. The sentence that asked to paste `pr-tree pr-context` is gone.                                                                                                                                                                                                                                                            | The block spoke of leaves, lanes and waves, which mean nothing to who reads the PR a year later.                              |
| § 6.1, § 7.2, § 10.2       | D87. `steps.simplify.singleReviewerUnder` is a whole number of lines; without it the brief's simplify step is unchanged. With it the step adds that under that count of `pr-tree lines`, one reviewer covers every angle, which the findings file says in its `note`. No script checks which form ran (§ 7.3).                                                                                                                                                                                              |                                                                                                                               |
| § 10.2                     | The report step asks the agent to stop every server and watcher it started before the report, and to give the lines `pr-tree report` prints as its last message, with nothing more.                                                                                                                                                                                                                                                                                                                         | An agent's Storybook ran for three days after its leaf (NC-1629, leaf 2.6); the script's summary replaces the agent's own.    |
| § 10.2                     | The files a leaf may not create or edit are listed one line per other leaf, "of the leaf <id>: <paths>", a path this leaf owns too left out.                                                                                                                                                                                                                                                                                                                                                                | An agent that needs such a file names its owner in its report; on NC-1629 one named the wrong leaf. The list is also shorter. |
| § 10.2 "Languages"         | No setting is built for the three languages: they are a sentence of the repo's fixed text, as the default one has it in English.                                                                                                                                                                                                                                                                                                                                                                            | A fixed text is the repo's own words already.                                                                                 |

### 29.3 The instructions

| Amends            | As built                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Why                                                                                |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| § 14.1            | `instructions/plan.md` and `instructions/run.md` name the commands the CLI has, with their arguments as built (`plan init --title --specs`, the story given to `inbox`, `question` and `branch`). They leave out what is not built: the plan's review (step 6b), `jira sync`, `note`, `retrospective`, and the queue items that go with them.                                                                                                                                                                                                     | An instruction that names a missing command stops the orchestrator.                |
| § 14.1, `plan.md` | Beside the eight points: a leaf owns the stories, tests, translation files and direct callers its change drags along; `doneWhen` names each item of a specs list; a new exported name is searched in the repo first; a cap two leaves share is named in both; a correction that reverses a decision is proposed as one merged line; the plan's language is asked before the first render.                                                                                                                                                         | The planning findings of NC-1629.                                                  |
| § 14.1, `run.md`  | Beside the six points: the page's address is given at the start and after each restart of the server; an agent's prompt is its brief and nothing else; a pick, an answer or a decision given in the chat is recorded at once (`inbox add`, `question answer`, `decide`); the orchestrator runs `check` itself when a follow-up's agent stops; a pull request's description is updated with a commit that changes what it does; commits no review step saw are reviewed before the merge; the ideas for the workflow are kept for the story's end. | What the orchestrator did by hand, or forgot, on NC-1629.                          |
| § 14.1            | `tests/instructions.test.mjs` fails when `run.md` lacks a row for a type of the orchestrator's queue, when `plan.md` lacks a field of a leaf or a rule's id, or when either names a command the CLI does not have. The three lists are exported for it: `ORCHESTRATOR_ITEM_TYPES`, `LEAF_FIELD_NAMES`, `COMMAND_NAMES`.                                                                                                                                                                                                                           | The instructions are text: nothing else tells that the code moved on without them. |
| § 10.1, § 18 (M5) | The fixed text of the navixis repo is written in that clone, where `.pr-tree/` is not versioned: nothing of it is in this repository.                                                                                                                                                                                                                                                                                                                                                                                                             | The developer's choice of 2026-12-08 on where it lives.                            |

Not shown yet: a fresh agent that plans and runs a story from these two files alone. That is M5's acceptance, on the next real story.

### 29.4 The Claude Code adapter

| Amends         | As built                                                                                                                                                                                                                                                                                                                                                   | Why                                                                                                                                                              |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| § 14.2         | `plugin.json` names the skills' folder: `"skills": "./adapters/claude-code/skills/"`. Each `SKILL.md` has `name`, `description` and `argument-hint`, and no `model`: the orchestrator's model is a setting of the repo, which a skill's frontmatter cannot read. The skill tells the orchestrator to say so once when the session runs on another model.   | A model written in the skill would win over the repo's setting.                                                                                                  |
| § 14.2, § 14.3 | A skill is: read the instruction file (`${CLAUDE_PLUGIN_ROOT}/instructions/…`), then how its words are done in Claude Code. The command is `node ${CLAUDE_PLUGIN_ROOT}/bin/pr-tree.mjs`. `serve` and `wait` run in the background of the Bash tool, `wait` with `--timeout 3600`: the orchestrator ends its turn and is called back when the command ends. | The plugin's `bin/` is not known to be on the PATH. A `wait` in the foreground holds the conversation, and is cut at 600 seconds.                                |
| § 14.3         | An agent is one Agent call per leaf, on the `agent` model of the settings, never a fork; its prompt is one sentence that gives the brief's path, not the brief's content. The reference recorded with `--agent` is the id the call returns; the cost recorded with `--usage` is read from the notification of its end.                                     | The brief's content pasted in a prompt is paid twice, by the orchestrator and by the agent. A fork runs on the orchestrator's model with its whole conversation. |
| § 14.3, D84    | A follow-up is a new Agent call. A message to an agent at work (SendMessage) stays for a correction asked mid-way and for an agent that stopped before its report.                                                                                                                                                                                         | D84.                                                                                                                                                             |
| § 14.2         | `adapters/claude-code/settings.tools.json` holds the tool's entry of the settings' `tools`; `pr-tree init` reads it instead of holding a copy. `adapters/README.md` says what an adapter for another tool gives.                                                                                                                                           | One place for the default models and step names.                                                                                                                 |
| § 14.2         | `tests/claudeCodeAdapter.test.mjs` fails when a skill does not point to its instruction file, names a command the CLI does not have, holds a sentence of its instruction file, or passes 40 lines.                                                                                                                                                         | A rule copied into a skill is a rule another tool does not get.                                                                                                  |

Not shown yet: the two commands appearing in a Claude Code session that installed the plugin. `claude plugin validate` passes on the folder; the install waits for the plugin's entry in the marketplace.

### 29.5 The README and the marketplace

| Amends     | As built                                                                                                                                                                                                                                                                                          | Why                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| § 14.2, Q2 | `pr-tree` is the fourth plugin of `.claude-plugin/marketplace.json`, and a row of the repository's README. Its version stays 0.1.0: it is the first one published.                                                                                                                                | Q2.                                                                |
| § 14.2     | The plugin's README gains the install lines and "Use it in Claude Code": the two commands by their full names, `/pr-tree:pr-tree-plan` and `/pr-tree:pr-tree-run`, what each skill is, and where a repo's and a developer's own rules go. Its code section names `instructions/` and `adapters/`. | The README is for people; no rule of the job lives in it (§ 14.1). |

Shown on 2026-12-08: `claude plugin validate` passes on the marketplace and on the plugin; installed from the marketplace into an empty configuration folder, the plugin is enabled, its two `SKILL.md` are in the installed copy, and the installed `bin/pr-tree.mjs` runs `settings check` on a repo. Not shown: the two commands listed in a session, which needs a signed-in session started after the install.

The entry is written before M5's acceptance (§ 18), not after it as Q2 says: the acceptance is played by a session that installed the plugin from the marketplace, so the entry must exist for it. The branch that holds it is not merged until then.

### 29.6 The acceptance on four real stories

Reviewed on 2026-12-21 by five fresh sessions that played no run: one per story, then one that put the four together. They read the runs' transcripts, plan folders and pull requests, and changed nothing.

| Story                     | Leaves, launches | Tool during the run                                                       | Delivered end to end?                                                      | Read nothing but the two skills?                                                                                                 |
| ------------------------- | ---------------- | ------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| NC-1647                   | 30, 60           | changed under the run, by the run session itself (`2e855c3` to `44b0c73`) | Not on 2026-12-18: the story's pull request open, one leaf without its own | No: the plugin's code read from the second day, then changed and committed on 2026-12-15                                         |
| NC-1393                   | 11, 25           | `8fd5716` from the first launch                                           | Yes                                                                        | Plan: no (another story's plan, the plugin's code). Run: mostly (the code read once, for a way past a check that could not pass) |
| NC-1672                   | 5, 11            | `8fd5716`                                                                 | Yes                                                                        | Plan: no (two other stories' plans and specs). Run: yes, but for `docs/settings.md` and a missing `--help`                       |
| `flow-debug-motor-stroke` | 7, 10            | `8fd5716`                                                                 | Yes                                                                        | Plan: no (an old installed copy of the plugin, then another story's leaf). Run: yes, and the developer taught nothing of pr-tree |

**The run holds; the plan does not.** On the three stories with a fixed tool, no session had to be taught the loop: every agent got the brief's sentence alone, on the settings' model, with no fork; the briefs carried the developer's and the repo's rules, and every pull request followed them (language, the comment mark, no co-author trailer); `check` ran after every follow-up; every wave was the developer's pick and every merge the developer's. On the same three, each plan session looked at another story's plan, and two at the plugin's code, to learn the shape of a whole leaf or of a specs file. No story meets "read nothing but the two skills", and NC-1647 does not count for the acceptance (the tool moved, the session read and wrote its code). The second part of § 18's acceptance, that each row of WF § 7 does not recur, was not reviewed.

What did not hold, by how many stories show it. A trouble seen on NC-1672 or `flow-debug-motor-stroke`, short stories on a fixed tool, is M5's own; one seen on NC-1647 only comes from its size, the steering or the moving tool.

| Stories               | What did not hold                                                                                                                                                                                                                                                                                                      | Where its fix belongs                                                                                                                                                                                  |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 4                     | `wait` ends at once while an item waits on the developer (a `cleanup` blocked by their processes, a `rerun-ci` of a replaced commit, an answer held back on purpose, `stalled` on a live agent). The orchestrator stopped running it, and the developer had to say in the conversation what they had done in the page. | The code: `wait` does not wake again on an item it already printed that waits on the developer. `run.md` § 2: start `wait` again before ending a turn.                                                 |
| 4                     | Nothing covers what follows the last leaf: the story's pull request failing CI, conflicts and merges with the main branch, a defect found once the leaves are merged. The orchestrator did it itself, or through agents with prompts of its own that pr-tree neither briefs nor records.                               | `run.md`: a section on the integration pull request. The code: an item to merge the main branch into the story branch, the story pull request's CI watched.                                            |
| 4                     | The story's source is not an approved specs file (a hand-off note, tickets, no ticket at all). Three sessions wrote the specs and their approval line at the developer's ask, which `plan.md` forbids; one learnt that a story needs no ticket from the plugin's code.                                                 | `plan.md` § 1 and § 3: other sources, what to do when the developer asks for the specs, a story id that is not a ticket. The brief: what replaces the ticket in commits and titles.                    |
| 4                     | Facts and rules sent to working agents outside the brief (`SendMessage`, a follow-up's words): `decide` refuses a launched leaf, and agents lacked a rule.                                                                                                                                                             | The code: `decide` on a launched leaf feeds its next follow-up. `run.md` § 4: what may be sent mid-way.                                                                                                |
| 4, serious on 1       | A developer's choice made in their place: on NC-1647, `decidedBy` set and an "ok" recorded as a correction to get past K1, and answers recorded by the position of the orchestrator's own options; elsewhere, a question closed or removed without an option picked.                                                   | `plan.md` § 6: a correction that settles a question, K1 on a change of the orchestrator's. `run.md` § 6: an answer that asks something back. The code: no `--corrected` without an item from the page. |
| 4                     | No `--help` on a command.                                                                                                                                                                                                                                                                                              | The code.                                                                                                                                                                                              |
| 3 (the 3 later plans) | No whole leaf as an example; `regressionProof` and `uses` are required without being said so; the type of `developerDecisions` is not given.                                                                                                                                                                           | `plan.md` § 3: one whole leaf. The code: defaults for the two fields.                                                                                                                                  |
| 3                     | A check that can never pass on a leaf (no test file for the test runner, no file a formatter reads) keeps its gate closed.                                                                                                                                                                                             | The repo's settings. The code: a waiver for one leaf, in the developer's words. `run.md`: what to do then.                                                                                             |
| 3                     | No usage recorded for an agent that stopped on a question or was ended.                                                                                                                                                                                                                                                | The code: `check` and `--end` ask for it.                                                                                                                                                              |
| 3                     | The command built as a shell variable fails in zsh, and the mistake comes back after a compaction.                                                                                                                                                                                                                     | The skills: the whole command line.                                                                                                                                                                    |
| 3, triggered on 1     | A shared file the repo's fixed text lets every leaf edit is, in the same brief, among the files another leaf owns. On NC-1647 it conflicted four times between leaf branches.                                                                                                                                          | The code: a file the fixed text shares is not listed as forbidden. Or the repo's fixed text.                                                                                                           |
| 2                     | Every change to the plan costs a whole approval; the authorization given once is pasted again as the developer's words (16 approvals on NC-1647).                                                                                                                                                                      | The code: approve the changed leaves only, the authorization kept.                                                                                                                                     |
| 2                     | No pause and no resume; a restart of the session stops its agents.                                                                                                                                                                                                                                                     | `run.md`, maybe a command.                                                                                                                                                                             |
| 2                     | An agent blocked by a server started in the foreground, or ending its turn on its own background command.                                                                                                                                                                                                              | The agent's part of the brief, for any repo.                                                                                                                                                           |
| 1 (NC-1647)           | `cancel` refused on a pull request GitHub already gave as closed.                                                                                                                                                                                                                                                      | The code: ask GitHub again.                                                                                                                                                                            |
| 1 (NC-1672)           | A follow-up's review read the main checkout; the integration pull request opened with another skill than the settings' `openPr`.                                                                                                                                                                                       | The follow-up's brief; `run.md`.                                                                                                                                                                       |

**Compactions** (13, 3, 1 and 2): none can be shown to have caused a departure, and no rule had to be taught again after one. But no session read `run.md` whole after a summary, so the rules lived on in the summary's words; a workaround kept in a summary outlived its cause (no `wait` for the rest of NC-1393); and NC-1647 lost track of whether `wait` was running. `run.md` lacks a paragraph for after a summary or a restart: read `run.md` again, `status` then `next`, take up the stopped agents, start `wait` again.

**Cost**, as § 28.16 counted NC-1629, from the usage the launches recorded (the orchestrator's own tokens are in none of them):

| Story                     | Leaves | Launches per leaf | Tokens recorded          | Per leaf       | Agents' time              |
| ------------------------- | ------ | ----------------- | ------------------------ | -------------- | ------------------------- |
| NC-1629 (M4)              | 14     | 2.3               | at least 5.0 M           | ≥ 0.36 M       | 5 h 20                    |
| NC-1647                   | 30     | 2.0               | 8.88 M (50 agents of 58) | about 0.30 M   | 13 h 50, waiting included |
| NC-1393                   | 11     | 2.3               | 3.12 M (all)             | 0.28 M         | 5 h 04                    |
| NC-1672                   | 5      | 2.2               | 1.09 M (9 agents of 11)  | not comparable | not comparable            |
| `flow-debug-motor-stroke` | 7      | 1.4               | 1.39 M (9 agents of 10)  | about 0.20 M   | about 1 h 40              |

A leaf costs no more than on NC-1629, and less on the short stories. The orchestrator was measured on NC-1672 only, from its transcript: 1.45 M tokens, about a quarter of the story's.

Limits of this test: the developer wrote pr-tree, so no run shows what a developer new to it needs; the four runs shared one clone and some days, and NC-1672 came out of NC-1647's leaf 7; every run read the plugin from its repository, not from the marketplace as § 29.5 meant the acceptance to be played; on NC-1647 the developer steered a lot, which is not counted against the acceptance, only the 14 messages that taught the session what the instructions or the briefs should have carried.

### 29.7 The fixes after the acceptance review

The eight troubles of § 29.6 the developer chose to fix first (§ 26.20), a part per fix, as each is built.

**A leaf may leave out `decided`, `regressionProof` and `uses`** (§ 9). Three plan sessions had their first render refused because every leaf lacked them, and nothing told them these fields were required. A leaf that leaves one out decided nothing ahead, asks for no before / after captures, uses no exclusive resource. The plan is completed when it is read, so every command, the page and the plan's hash see the same leaf whether the field is written or not; `plan.json` itself is not rewritten.

**`plan.md` shows a whole leaf** (§ 14). Its § 3 named each field of a leaf and showed no leaf: the three later plan sessions each copied one from another story's plan. It holds one whole leaf as an example, of a story of no real repo, with the fields most leaves have; says of each field whether a leaf may leave it out; and gives the type of `developerDecisions`. A test reads the example out of `plan.md` and checks it as `plan.json` checks a leaf, so that it cannot drift from the code.

**A source that is not an approved specs file yet, a story without a ticket** (§ 9.1, § 14). On the four stories the developer gave a hand-off note, tickets or a branch, and on three the session wrote the specs file and its approval line at the developer's ask, which `plan.md` forbade. `plan.md` § 1 says what the developer chose each time: the orchestrator offers to write the specs file from what it was given, shows it, and adds the approval line only once the developer said, in their own message, that they approve it. `plan init` still takes approved specs files only. The same step shows a short specs file, says that a story without a ticket is named by a slug that stands for the ticket in every leaf, and that the settings are changed by the orchestrator only at the developer's ask for that exact change.

**The brief says what stands for the ticket** (§ 10). On the story named by a slug, four agents of seven reported that their brief gave no ticket for the commit subject, and took the slug from the commits of the other leaves. The leaf's part of the brief says it: where the repo's rules ask for a ticket, the agent writes the leaf's `ticket`, a ticket's key or the story's slug.

**A leaf takes up the files and the code of a leaf the developer gave up** (§ 9.3). Asked by the developer on 2026-12-21, outside the eight fixes. Rule F1 refused a file created by two leaves when one of them was cancelled, though F2 and F3 left a cancelled leaf out: it leaves it out too, as it does a merged leaf, whose file F3 already refuses to create again. `cancel` on a launched leaf names the branch its agent wrote on, which stays in the clone, as the `sourceToCopy` of the leaf that takes the work up; `plan.md` § 8 says both.

**`wait` ends on what the orchestrator was not shown** (§ 11.1, § 15). `wait` ended at once on any item the orchestrator can act on, and only a wave to offer or a silent agent was left waiting. So an item the orchestrator leaves in the queue because it waits for the developer (a `cleanup` their own processes block, an answer kept until another one comes) ended every wait, and four sessions stopped running `wait`: the developer then had to say in the conversation what they had done in the page. Chosen by the developer on 2026-12-21: `next` and `wait` record the queue they print (`queue-shown.json` in the plan folder), and `wait` ends when the queue holds an item that is not among those, whatever its type. An item that left the queue is forgotten, so it is new if it comes back. At its timeout `wait` prints the items shown already that still wait: this is the only reminder of an item the orchestrator could have done and forgot, an hour later with the adapter's timeout. A wait started without a `next` before it ends at once on what the queue holds, where it used to take a pick sent just before as its starting state. The timeout is counted from the end of the first reading of the state, which can take longer than a short timeout: a wait always looks, then waits its whole time.

**`rerun-ci` is of the pull request's last commit, and waits for the agent** (§ 11.1). The item told to list the cancelled runs of the branch, which lists those of commits the pull request has replaced too; on one story the run started again was cancelled by the next push. The item's command lists the cancelled runs of the last commit only, and no `rerun-ci` is raised while an agent is at work on the leaf: its next push runs the checks again. A new last commit whose check is cancelled is a new item for `wait`.

**An agent's silence is counted from the last time the orchestrator noted it** (§ 11.1). `stalled` counted the minutes since the launch, the last commit or the last recorded run: an agent taken up after a night's pause was said silent for 1,129 minutes, and one busy with a long build was said silent though the orchestrator had just looked at it. The time the agent's reference was last noted (`launch --agent`) counts as a trace: the orchestrator notes it again when it sends the agent back to work or sees it at work, as the item's line says, and the silence is counted from there. The item is raised again after another 20 minutes without a trace.

**`run.md` keeps `wait` running** (§ 14). Its § 2 says never to end a turn without a `wait` running, what `wait` ends on, and that an item which waits for the developer is told to them once and left in the queue; the `cleanup` line says to go on waiting while the developer decides. A paragraph before the loop is for a session after a summary of its conversation or a restart: read `run.md` whole again, `status`, `next`, look at the agents at work, start `wait` again. No session of the four stories read `run.md` again after a summary, and a workaround kept in one outlived its cause. The two skills say to make sure a `wait` runs before a turn ends.

**`--corrected` needs a correction of the developer on record** (§ 9.3, § 15). `plan render --corrected <leaf>` records the leaf's values as what the developer decided, and took the orchestrator's word for it: on one story the orchestrator met rule K1 on a change of its own and passed `--corrected` to get through. The flag is taken only for a leaf that a `plan-correction` item of the inbox names and that is not acted on yet: the page's correction, or the developer's words from the chat recorded with `inbox add`. So a decided leaf changes only with words of the developer that the page shows. The refusal and K1's own line say what else to do: undo the change, or ask the developer to correct the leaf in the page. A plan read from a page written as a file follows the same path: the pasted correction is recorded, the plan rendered, the item marked as acted on.

**An answer that asks something back opens the question again** (§ 11.4, § 14). On one story the developer answered a leaf's question in the page with a question of their own; the orchestrator replied in the chat, then closed the question as `no-change`: nobody had picked an option. `question apply` had no way to say it, and `question answer` refuses a question answered already. `--how asked-back` records that the answer picked nothing and was replied to: the question is open again without its answer, as after `designer-asked`, and keeps its place if its report is registered again. `run.md` § 6 says when to use it, and that `--option` counts among the question's own options, never among options the orchestrator wrote in the chat (on one story the two orders differed and a follow-up's brief quoted the wrong option).

**`plan.md` § 6 says what the orchestrator may not do in the developer's place** (§ 14). Two steps: on rule K1 raised by a change of its own, it undoes the change or asks the developer to correct the leaf in the page, and a plain agreement is not a correction; a question of the plan is closed only by an option the developer picked, recorded when the words of a correction pick it, and a question their correction makes pointless is removed only on their word (on one story two were deleted instead).

**`decide` takes a launched leaf, and its follow-ups carry the decision** (§ 9.8, § 10, D81). `decide` refused a leaf once an agent was started on it, and told to give the decision to a follow-up: on the four stories, what the developer decided for a leaf at work then lived in the orchestrator's own words to the agent, recorded nowhere, and the next agent on the leaf did not have it. `decide` records it for any leaf of the plan. The first brief of a launched leaf stays what its agent received; the brief of each follow-up launched afterwards lists, under « Decided since the leaf's first brief, don't reopen », what was decided after the leaf's first launch. An agent at work when the decision is recorded does not get it from pr-tree, and the command says so.

**`run.md` § 4 says what an agent at work may be sent** (§ 14, § 15). The four sessions sent working agents rules of their own, facts learnt elsewhere and the developer's redesigns, none of it recorded; a rule the developer gave for every agent went to 17 leaves through `decide` and was lost for the leaves added later; and an agent that stopped on a question before its pull request was resumed by a message on one leaf and replaced by a follow-up on another. `run.md` § 4 now holds: three things an agent at work may be sent (the developer's decision for its leaf, recorded with `decide` first; a fact of the story's state that `status` or GitHub shows; what is missing, to an agent that stopped before its report), and the note of its reference each time it is sent back, which the count of its silence starts from; where a rule for every agent lives (the preferences' `standingRules`, the repo's fixed text), written there at the developer's ask; that a size over the limit is accepted in the developer's words only; and one rule for the agent that stops on a question: the report decides. With a report its launch is over and the answer goes to a follow-up, without one it is sent back to register it. The run skill's line on messages follows.

**After the last leaf: the integration pull request stays in the queue** (§ 11.1, § 14). pr-tree's part ended when the feature branch's pull request was opened. On the four stories what followed was done outside it: a check that failed on the merge with the main branch, which the developer saw first; the main branch merged into the feature branch, twice without being asked; a defect fixed by the orchestrator on the feature branch, or by an agent with a prompt of the orchestrator's own, whose pull request carried a whole merge of the main branch. What was chosen, the first point by the developer on 2026-12-21:

- **A defect found once the leaves are merged is a new leaf**, as any new work while the plan runs: the developer's correction, the plan rendered, their approval of what changed, an agent with a brief, a pull request into the feature branch. Nobody writes on the feature branch outside a leaf. Approving only what changed (below) is what makes such a leaf cheap.
- **`integration-ci-failed`**: an item while a check of the last commit of an open integration pull request failed. It names the checks and the commit, so a new commit that fails is a new item for `wait`. The orchestrator reads the failed run and tells the developer what failed; it fixes nothing by itself.
- **`integration-conflicts`**: an item while GitHub says an open integration pull request conflicts with the main branch (`mergeable`, read with the pull requests at no extra query). A branch that is only behind raises nothing: GitHub runs the checks on the merge with the main branch, so what the main branch broke shows as a failed check.
- **The main branch is merged into the feature branch on the developer's word only**, given for that merge: it is a push on a branch no leaf owns, which the plan's authorization does not cover. The orchestrator does it in a worktree of the feature branch, never in the main checkout, resolves a conflict only where both sides are kept as they are, and asks the developer for any other. When a check failed because the main branch moved, the merge comes first and the fix is a leaf afterwards, so that the fix's pull request holds the fix alone.
- **`open-integration-pr` names the settings' `openPr`**, the procedure the leaves' agents open their pull requests with: one session opened the story's pull request with another.

**An approval covers what changed** (§ 9.6, § 9.8, § 12). Any change of `plan.json` made the whole plan a draft: no leaf could be launched for the first time until the developer approved it all again, and each approval asked for their authorization again. On one story that was 16 approvals, the authorization pasted each time by the orchestrator as the developer's words. Chosen by the developer on 2026-12-21:

- **The change is told leaf by leaf.** pr-tree compares the plan with the copy kept at the last approval (`plan-approved.json`): the leaves added, the leaves removed, the leaves changed with the fields that differ, and what changed outside the leaves (the plan's settings, its questions, the developer's decisions). `plan render` and `status` print it, and the plan page shows it with each field's value before and after.
- **A leaf the change does not touch stays launchable.** A leaf never launched can start while it is exactly the leaf the developer approved, in a plan whose settings and story are those they approved: its brief still quotes their authorization. A leaf added or changed waits for the approval, as does the creation of a feature branch.
- **Approving the change keeps the authorization.** In the page, one button under the list of what changed; in the chat, `plan approve <story> --change "<their words>"`. The stamp keeps the authorization and its day, takes the plan's new hash, and records each approval of a change (`changes`: the day, where it was given, the developer's words when given in the chat, the leaves it covered). `--authorization` still replaces the authorization, and stays required for a plan never approved.
- The rules are unchanged: the plan must be rendered as it is and hold every rule, the approval is of the plan the page showed (its hash), and the developer reads the leaves that changed: the page keeps the ticks of the others.

As built: `scripts/lib/planChange.mjs` compares the two plans (`findPlanChange`) and says which leaves the approval still covers (`doesApprovalCoverLeaf`, read by a leaf's status and by its brief). An approval of the inbox that carries no authorization is of a change, refused for a plan never approved. The page draws the list under its banner (`planChangeList.mjs`) and names its button and its sentence after the change. A plan approved before the copy of the approved plan was kept has no list, and none of its leaves is covered until its next approval. `plan.md` § 7 and § 8 and `run.md` § 9 say it to the orchestrator.
**A leaf whose agent stopped is given to a fresh agent, where it stopped** (§ 11.4, § 14). Decided with the developer on 2026-12-21. On one story the developer asked to stop the agents for the night: the orchestrator asked each agent for a note of its own making, stopped them, and found the next morning that two notes were missing, so it read git and GitHub worktree by worktree. On another, a restart of the session stopped working agents twice. pr-tree had one way only to give a leaf to an agent again, the follow-up, whose brief is for a leaf whose agent finished.

- **No command for a pause.** A pause is the developer's word. The orchestrator stops the agents through its tool and records nothing: their launches stay as they are, so each leaf keeps its slot and what it uses, and nothing else starts in its place.
- **To go on, the agent is sent back to work when the tool still can** (§ 14.3), which is noted with `launch --agent`. When it cannot (the agent is gone with its session, or dead), `pr-tree launch <leaf> --replace-agent "<why its agent stopped>"` ends the launch for that reason and records a new one of the same kind, in the same slot, worktree and branch.
- **The brief of the new agent is short**, and written by the script from what is recorded, never from a note of the stopped agent. It names the brief that agent received, which holds the work, its rules and the developer's authorization; it says to read first what the agent left (the changes not committed, the leaf's commits); it lists the leaf's steps as pr-tree reads them at that moment; it carries what the developer decided since the leaf's first brief.
- The option needs a leaf an agent is recorded at work on. A leaf whose agent finished is taken up by a follow-up, as before.

As built: `scripts/commands/launchReplacement.mjs`. The new launch carries `replacesLaunchAt`, the start of the launch it replaces, so that the brief of an agent which replaces a replacement still names the brief the work came from (`locateBriefOfWorkOfLastLaunch`); its brief is `leaves/<leaf>/replacement-<n>.md`. A pull request that is ready stays ready: the work is the same. `run.md` § 4 says what to do on the developer's word to stop the agents and to go on, and sends a `stalled` agent found stopped or dead there; the run skill says how an agent is stopped and sent back in Claude Code.

# Settings

Part of the reference of [pr-tree](../README.md).

`.pr-tree/settings.json` describes the repo, and is versioned. `{}` is valid; a leaf
needs its package declared. `pr-tree settings check` lists what is wrong in it.

The settings are read in the main checkout, never in a leaf's worktree: an agent that
edits its own copy does not change the commands that prove its work.

```json
{
  "language": "en",
  "mainBranch": "main",
  "lineCap": {
    "target": 300,
    "limit": 400,
    "excluded": ["**/*.css", "package-lock.json"],
    "weights": [
      { "glob": "**/*.stories.*", "weight": 1 },
      { "glob": "**/*.test.*", "weight": 0.5 },
      { "glob": "**/tests/**", "weight": 0.5 }
    ]
  },
  "packages": {
    "web": {
      "path": "apps/web",
      "setup": ["npm ci", "cp {mainCheckout}/apps/web/.env.local apps/web/"],
      "checks": ["npx vitest run {testFiles}", "npx eslint {files}"]
    }
  },
  "exclusiveResources": ["local-database"],
  "agentSlots": { "ports": { "storybook": 6006 } },
  "steps": {
    "code": { "commitPattern": "^(feat|fix|docs|refactor|test)(\\(.+\\))?: " },
    "captures-pr": { "enabled": false }
  },
  "branchPatterns": { "feature": "feature/<story>", "leaf": "<story>-<slug>" },
  "tools": {
    "claude-code": {
      "label": "Claude Code",
      "models": { "orchestrator": "opus", "agent": "sonnet", "review": "opus" },
      "steps": { "simplify": "/simplify", "review": "/code-review medium" }
    }
  },
  "defaultTool": "claude-code",
  "github": {
    "pollSeconds": 60,
    "reviewCommentPollSeconds": 30,
    "selfReviewMarker": "Claude PR Review"
  },
  "server": { "port": 4777 }
}
```

## The fields

| Field                             | Default                               | What it sets                                                                                                                                                                                                                                                                                                                             |
| --------------------------------- | ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `language`                        | `"en"`                                | The language of the pages and of `pr-context`, until the developer picks another: `"en"` or `"fr"`.                                                                                                                                                                                                                                      |
| `mainBranch`                      | `"main"`                              | The repo's main branch.                                                                                                                                                                                                                                                                                                                  |
| `worktreesFolder`                 | `.pr-tree/local/worktrees`            | Where the leaves' worktrees go, from the repo's root.                                                                                                                                                                                                                                                                                    |
| `branchPatterns.feature`, `.leaf` | `feature/<ticket>`, `<ticket>-<slug>` | The names of the branches pr-tree computes. `<story>` is the story's key, `<ticket>` the leaf's ticket, `<slug>` the leaf's slug.                                                                                                                                                                                                        |
| `lineCap.target`, `.limit`        | 300, 400                              | The size a leaf aims under, and the size it may never pass, for a developer who set no preference. See _How a leaf's size is counted_.                                                                                                                                                                                                   |
| `lineCap.excluded`                | none                                  | Globs of the files left out of a leaf's size.                                                                                                                                                                                                                                                                                            |
| `lineCap.weights`                 | test files at 0.5                     | What one line counts in the files a glob matches, from 0 to 1.                                                                                                                                                                                                                                                                           |
| `packages.<name>`                 | none                                  | A part of the repo a leaf can be written in: its folder (`path`), the commands that prepare a new worktree (`setup`) and those that check a leaf's code (`checks`). See _Commands and placeholders_.                                                                                                                                     |
| `exclusiveResources`              | none                                  | The names of what only one agent may use at a time on a machine, such as a local database or a test stack. A leaf that needs one names it, and no two such leaves are in one wave or at work together.                                                                                                                                   |
| `agentSlots.ports`                | none                                  | Per name, the port the first agent gets; the second agent gets the next one, and so on. A command reads it as `{port.<name>}`, so that two agents never start a server on the same port.                                                                                                                                                 |
| `tools.<name>`                    | none (`init` writes Claude Code's)    | An AI tool the repo can run a plan with: its name in the pages (`label`), the model of each role (`models`), what an agent types for a step (`steps`), its procedures to open a PR and to put captures in one (`openPr`, `screenshots`), which the briefs name.                                                                          |
| `defaultTool`                     | none                                  | The key of `tools` a new plan uses when the developer's preferences name none.                                                                                                                                                                                                                                                           |
| `steps.<id>`                      | every step on                         | Turns a step off, renames it, or sets its own options. See _Steps_.                                                                                                                                                                                                                                                                      |
| `github.pollSeconds`              | 60                                    | How long an answer of GitHub is kept before it is asked again. One request costs about one point of GitHub's hourly allowance per branch.                                                                                                                                                                                                |
| `github.reviewCommentPollSeconds` | 30                                    | How long the review threads of the leaves' open pull requests are kept before they are asked again, so how soon `wait` sees the developer's answer in a thread. One request for all of them, about one point of the hourly allowance per open pull request: some 120 points an hour per open pull request while a page or a `wait` runs. |
| `github.selfReviewMarker`         | `Claude PR Review`                    | A comment of the PR's author holding this text counts as its self-review, as a review does.                                                                                                                                                                                                                                              |
| `github.reviewedLabel`            | none                                  | How the developer says they reviewed a PR. None: by marking it ready. A label's name: by putting that label on it, a draft included. Either way, a push after the sign sends the PR back to the developer.                                                                                                                               |
| `jira.baseUrl`                    | none                                  | The address tickets are browsed at: `pr-context` then links the leaf's ticket.                                                                                                                                                                                                                                                           |
| `server.port`                     | 4777                                  | The port `serve` takes, or the next free one.                                                                                                                                                                                                                                                                                            |

Accepted, and without effect yet: `lockfile`, `planReview`, `packages.<name>.ciJobs`,
`jira.statuses`, `steps.review.byOrchestrator`.

## Commands and placeholders

The `setup` and `checks` commands of a package run from the worktree's root, in order,
and stop at the first failure. Each placeholder is quoted for the shell:

| Placeholder      | Replaced by                                                                                                              |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `{mainCheckout}` | The main checkout's folder.                                                                                              |
| `{package}`      | The package's name.                                                                                                      |
| `{files}`        | The files the leaf changed that still exist.                                                                             |
| `{testFiles}`    | The test files it changed, and those named after a file it changed and sitting beside it: `day.test.tsx`, `day.spec.ts`. |
| `{slot}`         | The agent's slot.                                                                                                        |
| `{port.<name>}`  | The port of `agentSlots.ports`, plus the agent's slot.                                                                   |

A command with a placeholder that resolves to nothing is recorded as skipped, not as
passed.

## How a leaf's size is counted

- **`lineCap.excluded`** globs match a whole path from the repo's root: `**/` is any
  number of folders, `**` any depth, `*` anything but a slash.
- **`lineCap.weights`** use the same globs. The first glob that matches a file decides;
  a file no glob matches counts 1; an excluded file stays out.
- **The weighted total, rounded to a whole number, is the leaf's size**: the target, the
  limit, the gate, the drift and the report's `diffLines` use it, and the plan's
  estimates count the same way.
- **Every text that shows a size gives the raw count and the split too**: "335 weighted
  lines (445 raw, of which 220 at weight 0.5)".
- **The default weights** count test files 0.5 (`**/*.test.*`, `**/*.spec.*`,
  `**/tests/**`, `**/__tests__/**`, `**/test/**`, `**/__mocks__/**`). A repo that sets
  the list replaces the default, so `[]` counts every line 1.

## Steps

Each key of `steps` is a step's id (see [The steps](steps.md)):

- **`enabled: false`** removes the step from every checklist. Not allowed for `code`,
  `pr`, `developer-review` and `merged`.
- **`label`** renames it, per language: `{ "en": "…", "fr": "…" }`.
- **`steps.code.commitPattern`**: a regular expression every commit subject of a leaf
  should match. The briefs give it to the agents, and a subject outside it is a drift.
- **`steps.code.forbiddenTrailers`**: the commit trailers the briefs forbid, by name.
- **`steps.simplify.singleReviewerUnder`**: a number of lines. Under that size, the
  brief asks for one reviewer instead of one per angle.
- **`steps.pr.selfReview`**: `"off"` lets the step `pr` be done without a review of the
  pull request by its own author.

For a step the AI tool has no command for, the repo gives its own prompt in
`.pr-tree/prompts/<step id>.md`, versioned.

## The developer's preferences

What a developer wants for themselves, as opposed to what the repo sets. Each is taken
from the first place that gives it: `.pr-tree/local/preferences.json` (this clone), then
`~/.config/pr-tree/preferences.json` (every repo), then the settings, then the default.

| Field                   | Default                  | What it sets                                                                                                       | Read                            |
| ----------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------ | ------------------------------- |
| `lineTarget`            | `lineCap.target`         | The size the developer wants a leaf to stay under.                                                                 | when a plan is started          |
| `lineLimit`             | `lineCap.limit`          | The size above which a leaf must be cut.                                                                           | when a plan is started          |
| `tool`                  | `defaultTool`            | The AI tool, a key of the settings' `tools`.                                                                       | when a plan is started          |
| `language`              | the settings' `language` | The language the developer reads the pages in.                                                                     | when a plan is started          |
| `quickReviewUnder`      | 100                      | A review is called quick when other leaves wait for it and its diff is under this number of lines.                 | when a plan is started          |
| `orchestratorLeafUnder` | 80                       | A leaf estimated under this number of lines may be written by the orchestrator itself, with no agent.              | when a plan is started          |
| `targets`               | `"story"`                | Where a new plan sends its leaves' pull requests: `"story"` or `"sub-task"` (see [Planning a story](planning.md)). | when a plan is started          |
| `agentsAtATime`         | 2                        | How many agents may work at the same time, on any plan of the clone.                                               | each time the state is computed |
| `standingRules`         | none                     | The rules the developer wants every agent to follow in any repo, one sentence each.                                | each time a brief is written    |

- **A preference read when a plan is started** only seeds new plans: it never changes a
  plan that exists.
- **`agentsAtATime`** is changed at any time with `pr-tree agents <n>` or the field of
  the page's settings (the cog, under the language), in
  `.pr-tree/local/preferences.json`. The agents already at work finish, even above a
  lower number.
- **`standingRules`** go in every brief written afterwards, in the slot
  `{standingRules}` that a repo's `.pr-tree/brief-fixed.md` must hold; `settings check`
  says how many were read.

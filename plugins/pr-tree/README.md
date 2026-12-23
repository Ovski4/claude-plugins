# pr-tree — plan a story as a tree of small PRs, then follow the agents that write them

pr-tree is a Claude Code plugin for a story too big for one pull request:

- **Claude cuts the story into leaves**: one clear purpose, one agent, one worktree, one
  branch, one draft PR each. You correct and approve that plan in a page.
- **One agent writes each leaf**, several at the same time, in the order the plan allows.
- **Each leaf has a checklist**, from the worktree's setup to the merge. A step is ticked
  when a script saw its proof, and a gate refuses the PR while a step is missing.
- **A page on your machine lists what waits for you**: the questions to answer, the pull
  requests to review, those to merge. You review and merge; nothing is merged for you.

<!-- TODO: add an image of the page's Follow view here, once a capture of it is taken from a demo run. -->

An example of what `pr-tree status` prints, shortened to one leaf and a few of its 14
steps:

```
SHOP-42: Order history page; plan approved on 2026-11-27; tool claude-code
3 leaves: 1 merged, 1 with an agent at work, 1 waiting for you; 1 of 2 slot(s) taken

Your move, in this order:
  1. answer the question 2.1/1 of the leaf 2.1: Keep 24 columns on mobile? (0: Yes; 1: No, 12)

Leaf 2.1: Order list (ui, SHOP-42, lane Orders); 212 weighted lines, target 300, limit 400; status question
  [x] 1. Worktree setup (setup): done, observed by command; 1 command(s) passed in 41 s
  [x] 3. Code and tests (code): done, observed by git; 4 commit(s)
  [x] 4. Checks (checks): done, observed by command; 2 command(s) passed in 18 s
  [x] 8. Draft PR and self-review (pr): done, observed by github; #2067 draft, into feature/SHOP-42
  [x] 10. Final report (report): done, attested by file; 1 question(s) for the developer
  [ ] 13. Reviewed by you (developer-review): waiting, observed by github; the PR is a draft
  [ ] 14. Merged (merged): waiting, observed by github; not merged
```

What is built and what is not is at the end: _What is built_, _Not built yet_.

## Contents

- [The words](#the-words)
- [Install](#install)
- [What it needs](#what-it-needs): [the settings of your repo](#the-settings-of-your-repo), [the specs file of a story](#the-specs-file-of-a-story)
- [Use it in Claude Code](#use-it-in-claude-code): [your first story](#your-first-story)
- [Running the command yourself](#running-the-command-yourself)
- [Try it](#try-it)
- [Following a story](#following-a-story)
- [When a command refuses](#when-a-command-refuses)
- [Reference](#reference)
- [What is built](#what-is-built), [not built yet](#not-built-yet)

## The words

| Word                | What it means here                                                                                                                                                                                     |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Story               | The ticket to deliver, named by its key (`SHOP-42` in the examples).                                                                                                                                   |
| Leaf                | One piece of the story: one purpose, one branch, one small pull request.                                                                                                                               |
| Plan                | The story's leaves, with the files each one writes and the leaves it needs. A draft until you approve it.                                                                                              |
| Orchestrator        | The AI session that writes the plan, then launches the agents and checks their work: your Claude Code session.                                                                                         |
| Agent               | A background AI worker that writes one leaf, from its brief.                                                                                                                                           |
| Brief               | The text an agent receives for its leaf. It is all the agent knows.                                                                                                                                    |
| Wave                | Leaves that can be written at the same time. The plan proposes waves; you pick the leaves to start.                                                                                                    |
| Lane                | A group of leaves that share no file with the leaves of other lanes.                                                                                                                                   |
| Package             | A part of the repo with its own folder and its own setup and check commands: one app, service or library of a monorepo, or the whole repo when it holds a single project. Each leaf is written in one. |
| Slot                | One place for an agent at work. The number of slots is how many agents work at the same time.                                                                                                          |
| Gate                | The command an agent runs before it opens its pull request. It passes only when every earlier step has its proof.                                                                                      |
| Follow-up           | More work on a leaf whose agent finished: changes you asked for, an answer to apply.                                                                                                                   |
| Feature branch      | The branch the leaves' pull requests go into when the story has several leaves. It goes into the main branch with one last pull request.                                                               |
| Stacked             | Said of a leaf started from the branch of a leaf it needs, before that leaf's pull request is merged.                                                                                                  |
| Drift               | What departs from the plan (a file outside the leaf's own, a size over the estimate). It is named, and never blocks.                                                                                   |
| Main checkout       | The folder you cloned your repo into, as opposed to the worktrees added to it.                                                                                                                         |
| Observed / attested | Two levels of proof. Observed: a script saw it in Git or on GitHub, or ran the command. Attested: a model wrote a file a script checked.                                                               |

## Install

In Claude Code:

```
/plugin marketplace add ovski4/claude-plugins
/plugin install pr-tree@ovski4
```

Then start a new session: the plugin loads when a session starts.

## What it needs

| Needed                           | Why                                                                                                                                |
| -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| Node 20 or later                 | To run the command. It uses Node's standard library only.                                                                          |
| Git                              | Every state of a leaf's code is read from its branch.                                                                              |
| `.pr-tree/settings.json`         | The repo's packages (see _The settings of your repo_) and their setup and check commands.                                          |
| `.pr-tree/local/` ignored by Git | The plans and the proofs live there, in the main checkout only; `init` adds it to `.git/info/exclude`, which each clone runs once. |
| `gh`, signed in                  | To read the pull requests. Without it, everything else works.                                                                      |
| An approved specs file per story | What a plan is cut from: see _The specs file of a story_.                                                                          |

### The settings of your repo

The first `/pr-tree:pr-tree-plan` in a repo writes two files and stops, for you to
complete them: `.pr-tree/settings.json` and `.pr-tree/brief-fixed.md`.

**`.pr-tree/settings.json` declares the packages of your repo.** A package is a part of
the repo that has its own folder, and its own commands to install it and to check it.
The word comes from monorepos, the repos that hold several apps, services or libraries:
each of them is a package. It is not a package you install with npm.

pr-tree needs them because each leaf is written in one package: that is how it knows
which commands prepare the leaf's worktree (`setup`) and which ones prove its change
(`checks`). The file starts with no package.

In a monorepo, declare each package agents will work in:

```json
{
  "mainBranch": "main",
  "packages": {
    "web": {
      "path": "apps/web",
      "setup": ["npm ci"],
      "checks": ["npx vitest run {testFiles}", "npx eslint {files}"]
    },
    "api": {
      "path": "services/api",
      "setup": ["npm ci"],
      "checks": ["npx vitest run {testFiles}"]
    }
  }
}
```

A repo that holds one single project has one package, its root folder:

```json
{
  "mainBranch": "main",
  "packages": {
    "app": { "path": ".", "setup": ["npm ci"], "checks": ["npm test"] }
  }
}
```

Keep the `tools` and `defaultTool` entries the file came with. `{testFiles}` and
`{files}` are replaced by the files the leaf changed. Every field is in
[Settings](docs/settings.md).

**`.pr-tree/brief-fixed.md` is the text every agent's brief is built from.** Keep its
slots in braces (`{leaf}`, `{steps}`…), which a script fills from the plan, and write
around them what an agent must know of your repo: its conventions, how to run it, what
never to touch.

Commit both files: everyone who works on the repo shares them. Then ask Claude to run
`pr-tree settings check`, which lists what is wrong in either.

### The specs file of a story

A plan is cut from one or more **approved specs files**: Markdown files that say what
the story builds, one section per part.

```markdown
# Week planning

Approved by the developer on 2026-11-26

## DayTimeline — To create

What the component shows and does…

## WeekHeader — To adapt

What changes in it…
```

pr-tree reads two things in them:

- **the line `Approved by the developer on <YYYY-MM-DD>`**, at the start of a line. A
  file without it is a draft, and is refused. That line is yours to write, or to have
  written by approving the file in the tool that made it: Claude does not approve a
  specs file in your place;
- **the `## <name> — <verdict>` headings**: each is a part of the story that a leaf can
  name. The verdict says what the code has of it ("To create", "To adapt").

The skill `figma-component-specs` (plugin `figma-component-inventory` of this
marketplace) writes such a file from a Figma screen. A file written by hand is taken
the same way. Give files that sit in folders with different names: each is copied into
the plan under its folder's name (`week-planning/specs.md` becomes `week-planning.md`).

## Use it in Claude Code

In a repo that has no `.pr-tree/settings.json` yet, the first `/pr-tree:pr-tree-plan` writes
one and stops: you declare your packages in it (see _The settings of your repo_). Then,
for a story:

| Command                                                | What Claude does                                                                                                                                                                                                                                           |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/pr-tree:pr-tree-plan <story> [approved specs file]…` | Reads the specs and the code, writes the plan, has it checked, and gives you the page where you correct and approve it.                                                                                                                                    |
| `/pr-tree:pr-tree-run <story>`                         | Launches one background agent per leaf you pick, checks each report, carries your answers and your review comments to follow-up agents, and cleans up after each merge. Once the plan is approved, you pick the leaves to start, answer, review and merge. |

### Your first story

`<story>` is the key of your ticket, such as `SHOP-42`.

1. **Plan.** `/pr-tree:pr-tree-plan <story> <specs file>`. Claude reads the specs and
   the code, cuts the story into leaves, and gives you the address of a page served on
   your machine.
2. **Correct and approve**, in the page's _Plan_ view. Read each leaf and its brief,
   tick it, answer the questions the plan asks, and write what you want changed: "Send
   the corrections" hands it to Claude, which changes the plan and shows it again. Once
   every leaf is ticked, "Approve" sends your approval with one sentence, your
   authorization: what the agents may do for this plan (commit, push, open draft pull
   requests). Every brief quotes it.
3. **Run.** `/pr-tree:pr-tree-run <story>`. From here the page's _Follow_ view lists
   under "Yours" what waits for you, in the order to take it.
4. **Pick the leaves to start**: tick them, then "Launch these leaves". Each gets one
   agent, in a worktree and on a branch of its own, which ends with a draft pull
   request. Two agents work at the same time by default.
5. **Answer** the questions an agent could not settle, in the leaf's panel.
6. **Review** each pull request once its agent reported and Claude checked the report.
   To ask for changes, submit a review on GitHub or use the leaf's panel: one more
   agent makes them. When you are satisfied, mark the pull request "ready for review":
   that is what counts it as reviewed.
7. **Merge** it once its checks pass. Claude never merges a pull request and never
   marks one ready.
8. **Finish.** After each merge, Claude removes the leaf's worktree, and the leaves
   that waited for it can start. When the leaves went to a feature branch, Claude opens
   that branch's pull request into the main branch, as a draft, once they are all
   merged: you review and merge it like the others.

You can end the session and come back later: `/pr-tree:pr-tree-run <story>` takes the
story up where it stands.

Each skill is a few lines: it tells Claude to read `instructions/plan.md` or
`instructions/run.md`, which hold every rule of the job, then says how their words are
done in Claude Code (`adapters/claude-code/`). Another AI tool gets the same
instructions through an adapter of its own: [adapters/README.md](adapters/README.md).

What your agents must know of your repo goes in `.pr-tree/brief-fixed.md`; your own
standing rules, in `standingRules` of your preferences (see
[Settings](docs/settings.md)).

Two rules run through everything:

- **A step is done when a script has seen its proof**, never because an agent said so.
- **Two levels of proof are never shown alike.** _Observed_: a script saw it in Git or
  on GitHub, or ran the command itself. _Attested_: a model wrote a file whose form a script checked,
  and whose fields are cross-checked wherever a script can compute them.

## Running the command yourself

In Claude Code you never type the command: the two skills run it, and start the page's
server for you. Everywhere else in this README and in `docs/`, `pr-tree <arguments>` stands for:

```
node <plugin folder>/bin/pr-tree.mjs <arguments>
```

`/plugin install` puts the plugin folder in
`~/.claude/plugins/cache/ovski4/pr-tree/<version>/`.

To get a real `pr-tree` command in your terminal, clone this repository with Git and
link it once:

```
git clone https://github.com/Ovski4/claude-plugins.git
cd claude-plugins/plugins/pr-tree
npm link
```

`pr-tree` then runs the `bin/pr-tree.mjs` of that clone, so a `git pull` there updates
it.

Run the command from anywhere inside your repo or one of its worktrees: it always reads
and writes the plans in your repo's **main checkout**, the folder you cloned, as opposed
to the worktrees added to it.

## Try it

Four demos play pr-tree in a throwaway repo, without Claude and without a real pull
request. They need a copy of this repository cloned with Git
(`git clone https://github.com/Ovski4/claude-plugins.git`), and are run from the root
folder of that clone.

```
plugins/pr-tree/tests/demo/plan-demo.sh
```

builds a throwaway repo in a temporary folder and plays the plan of a real story in it,
printing each command and its answer: a draft of specs refused, the plan rendered, three
broken rules that block the render and the approval, the page written, a correction of
the developer applied, a change of what they decided stopped, the approval and the first
lines of `plan.md`. With `KEEP=1` the folder stays, and the last line gives the page to
open in a browser.

```
plugins/pr-tree/tests/demo/core-demo.sh
```

builds a throwaway repo in a temporary folder and plays an agent's whole journey in it,
printing each command and its answer: the gate that lists the missing steps, the setup,
the captures, the checks refused on an uncommitted edit, the findings, the gate that
refuses stale checks then opens, a report refused for a wrong size, and the checklist.

```
plugins/pr-tree/tests/demo/follow-demo.sh
```

plans and approves the same story, writes its first leaf, starts the server, then plays
GitHub: the pull request is opened, a check is cancelled, it is marked ready, it is
merged. After each change it prints what the server shows. No real pull request is opened: GitHub is played by a stand-in. It prints the page's address; with `PAUSE=1` it waits for Enter before each change, so that the page can be watched in a browser.

```
plugins/pr-tree/tests/demo/loop-demo.sh
```

plays the loop on the same story, with a folder as the remote: the developer picks the
wave, `pr-tree wait` ends on it and the orchestrator runs what its `Do:` line says
(`launch`, then `inbox done`); the leaf's agent asks a question in its report, the
orchestrator checks the report, the developer answers, and the orchestrator applies the
answer with `question apply`. A terminal has no button to click: each move of the
developer is sent with `curl` to `POST /api/plans/NC-1499/inbox`, the same items the
page's button sends. It prints the page's address; with `PAUSE=1` it waits for Enter
before each step.

## Following a story

```
pr-tree serve                you open the address it prints
pr-tree status SHOP-42       the same state as text, for the orchestrator
pr-tree snapshot SHOP-42     the same page as one file, not live
```

The page has two views: _Plan_, where you correct and approve the plan (see
[Planning a story](docs/planning.md)), and _Follow_, which this section describes. From top to bottom, Follow shows what waits for you, the other
open pull requests, the tree of the leaves, and the leaf you picked.

### What waits for you

"Yours" lists your moves in the order to take them: the questions to answer, then the
pull requests to merge, then those to review once their agent reported. A review is
tagged quick when other leaves wait for it and it is under `quickReviewUnder` lines.

- **The plan's own moves** are listed there too: its questions to decide and the plan to
  approve (a click shows the Plan view).
- **The leaves to start**: the leaves that can be launched, each with its box, and
  "Launch these leaves". The wave `next` proposes is ticked: the first leaves up to the
  free slots, one per exclusive resource. Once sent, a note names the leaves the
  orchestrator is to launch, until it has.
- **A pull request to review or to merge is not your move** while your review comment
  or your request for changes on it waits for the orchestrator.
- **A pull request you reviewed is yours to merge**, unless something is under way on
  it. Its card names the steps the agent left undone ("steps not done: Captures in the
  PR, Checks").
- **A reviewed pull request whose CI failed**, with nothing else under way, is your
  move: a counted card "CI failed" says it cannot be merged as it is, and its panel asks
  for changes.
- **Nothing is asked twice**: while corrections or an approval wait in the inbox, no
  approval is offered; nor a second request for changes on a leaf, nor a second pick of
  leaves.

Under them, greyed and left out of the count, comes every other open pull request,
tagged with what it waits for: an agent at work, an answer to your review comment, a
follow-up to launch, an answer to apply, the orchestrator's check, its CI running or to
run again, a feature branch's CI failed, a leaf to merge first, a retarget, or else the
leaf's status.

### The tree of the leaves

The leaves are drawn under the branch each targets, with one mark per step and the
leaf's status. For the leaf you pick, a panel shows each step with its proof, and what
departs from the plan.

- **Three display choices**, kept by the browser per plan: "only what waits for me"
  fades the rows with nothing for you, "without merged leaves" removes them, "drift
  only" fades the rows without a drift.
- **A leaf's status** is one of: planned, blocked (it needs leaves that are not merged),
  launchable, running, reported, question, to review, reviewed, mergeable, reviewed with
  its CI failed, merged, failed.
- **Drift** is what departs from the plan, named and never blocking: a file outside the
  leaf's own, a size over 1.5 times the estimate, over the target or over the limit, a
  PR on the wrong branch or not opened as a draft, a step done before an earlier one, a
  commit subject outside `commitPattern`, a push after your review, a leaf whose entry
  changed since the approval, a stack too deep.

### What the page sends

- **In the Plan view**, "Send the corrections" and "Approve" send the corrections of
  the plan and its approval. The bar says what was sent, shows the server's reason when
  it refuses, and falls back on the text to paste in the conversation when the server
  does not answer.
- **In the Follow view**, the panel of a leaf answers each question its agent asked (an
  option, your own words, or both), and asks for changes on its pull request while it is
  open and no agent works on it. Each is sent alone. In `snapshot.html`, each is a text
  to paste in the conversation.
- **The page's settings** (the cog) set how many agents work at the same time.
- **When the plan is changed or approved while the page is open**, the page says it
  shows the earlier one and offers to load it again.

### When a leaf is launched

A leaf is launched when its plan is approved, the leaves it needs are merged (or it is
stacked on one whose PR is open), a slot is free (your preference `agentsAtATime`, read
each time the state is computed) and no agent at work holds an exclusive resource it
uses.

A launch is live, and holds its slot, until a report is accepted for it or the
orchestrator ends it. In a repo that turned the report step off: until its PR is opened
and reviewed by its author.

### Questions

A question an agent could not settle comes with its report. While it waits (for your
answer, then for the orchestrator to say how it applied it), the leaf's status is
"question" and its review is not your move.

A question comes with what lets you decide from the page. For a leaf with a screen: an
image of the screen as it is today and a link to its design. For any other leaf: a text
excerpt, such as the code concerned or a route's answer before and after. The report of
a question without them is refused. When an option is quick to try, its card also shows
what the agent's trial of it gave.

An answer that concerns a leaf not launched yet is carried by that leaf's brief at its
launch. A follow-up launched with `--question` carries the question and its answer.

### Review comments

- **You may also answer on GitHub**, in the review threads of a leaf's open pull
  request, where the orchestrator asked with numbered options ("1"), or ask for a change
  there.
- **Every comment an agent or the orchestrator posts starts with « 🤖 »**, quoted or in
  italics or not (`> 🤖 _AI-generated…_` counts): everything is posted under your GitHub
  account, agents included, and that mark is what tells their comments from yours. A
  comment by the pull request's author without it is yours.
- **Your comment waits for the orchestrator** while its thread is not resolved, no
  « 🤖 » comment follows it, and it is not marked handled with `review-comment done`.
- **Comments written before the plan's threads were first read** wait only when they
  answer a « 🤖 » comment, so that a review of earlier days does not wait all at once.
- **A review is handed over when it is submitted.** The comments of a review you
  started and have not submitted ("Start a review" on GitHub) are not read at all: they
  are in no count, in no item, and on no page. Once you click "Submit review" they
  arrive together: `next` and `wait` print **one `review-comment` item per pull
  request**, with each comment's file, line, thread and earlier comments.
- **One follow-up per review.** The orchestrator answers the questions in their
  threads, gives all the changes asked to **one** follow-up agent
  (`launch <leaf> --follow-up`, one commit per comment is fine), never one agent per
  comment, and marks the comments handled with one
  `review-comment done <story> <id> <id>…`.

### Follow-ups

A follow-up ends with the orchestrator's check: its brief ends with the run of the
leaf's checks, and asks for a report only when a question is left for you.

When `check <leaf> --file` accepts the check of the pull request's last commit while the
follow-up is at work, it ends that launch and says so; `--usage` on the same command
notes what the agent cost. `launch <leaf> --end` is for a launch that must end without a
check.

## When a command refuses

A command that refuses prints every reason, and what to do next. The refusals a first
story meets:

| What it prints                                                            | What it means                                                                      | What to do                                                                                                                                   |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `.pr-tree/settings.json is missing in <repo>`                             | The repo has no settings yet.                                                      | Run `/pr-tree:pr-tree-plan` once, or `pr-tree init`, then declare your packages (see _The settings of your repo_).                           |
| `<file> is a draft: it has no line "Approved by the developer on <date>"` | The specs file is not approved.                                                    | Read it, then add the line yourself (see _The specs file of a story_).                                                                       |
| `<plan.json> is missing: the story has no plan yet.`                      | A command was asked about a story that was never planned.                          | Plan it first: `/pr-tree:pr-tree-plan <story> <specs file>`.                                                                                 |
| `F2 (2.3, 4.1): …`, from `plan render`                                    | The plan breaks a rule: its id, then the leaves concerned.                         | Claude fixes the plan and renders again. Yours only for `P1` and `T1` (the plan's settings) and `Q1` (a question of the plan waits for you). |
| `the plan of <story> is not approved`                                     | A leaf cannot start under a draft plan.                                            | Approve the plan in the page. Any change to the plan makes it a draft again.                                                                 |
| `GitHub could not be read: <reason>`                                      | `gh` is not signed in, the network is down, or GitHub's hourly allowance is spent. | `gh auth status`, then `gh auth login` if needed. Meanwhile the page keeps what it read last, and says when it tries again.                  |
| `The branch "<branch>" is no leaf's: no launch of a plan recorded it.`    | An agent's command (`run`, `gate`, `report`…) ran outside a launched leaf.         | Run it from the worktree that `pr-tree launch` created for the leaf.                                                                         |
| `<folder> is not inside a Git repository`                                 | The command ran outside your repo.                                                 | Run it from the repo or one of its worktrees.                                                                                                |
| `The server of this clone already runs (process <n>). Open <address>`     | Not a failure: one server per clone.                                               | Open the address it gives.                                                                                                                   |

The exit codes and every command are in [Commands](docs/commands.md).

## Reference

| Document                                     | What it holds                                                                                             |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| [Planning a story](docs/planning.md)         | The commands from approved specs to an approved plan, the rules a plan is checked against, the plan page. |
| [The page's server](docs/server.md)          | Where `serve` answers, its token, how often it reads GitHub, what it writes.                              |
| [Commands](docs/commands.md)                 | Every command, who runs it, what it does, and the exit codes.                                             |
| [Settings](docs/settings.md)                 | Every field of `.pr-tree/settings.json` and of the developer's preferences.                               |
| [Files](docs/files.md)                       | What pr-tree writes under `.pr-tree/local/`, and which command writes it.                                 |
| [The steps](docs/steps.md)                   | The 14 steps of a leaf's checklist, their proof, and what the gate waits for.                             |
| [instructions/plan.md](instructions/plan.md) | All an orchestrator reads to plan a story.                                                                |
| [instructions/run.md](instructions/run.md)   | All an orchestrator reads to run an approved plan.                                                        |
| [adapters/README.md](adapters/README.md)     | How another AI tool gets the same instructions.                                                           |
| [CONTRIBUTING.md](CONTRIBUTING.md)           | Where each part of the code is, and how to run its tests.                                                 |
| [SPEC.md](SPEC.md)                           | The full design.                                                                                          |

## What is built

The full design is in [SPEC.md](SPEC.md). The first five steps of its build plan are done:

- **the core**: an agent records its steps from its worktree, a gate refuses the PR
  while a step is missing, and `status` prints each leaf's checklist;
- **the plan**: a story's plan is started from approved specs, checked against 21
  rules, shown to the developer in a page, and approved with their own words;
- **following, read-only**: the pull requests are read from GitHub, each leaf gets
  a status, what waits for the developer is listed in order, what departs from the plan
  is named, and a page served on the developer's machine shows it all and follows it;
- **the loop**: the page sends the developer's moves (corrections, approval,
  answers, changes asked, the wave picked) to the plan's inbox; `next` and `wait` tell
  the orchestrator what to do, and `launch`, `check`, `question apply` and `cleanup` do
  it. It is accepted on a real story of 14 leaves;
- **the instructions and the Claude Code adapter**: two files say all an
  orchestrator does to plan and to run a story, whatever the AI tool, and two skills
  give them to Claude Code. A story planned and run by a session that read nothing else
  is still to come.

## Not built yet

- **Starting the agent is not pr-tree's act**: `launch` prepares the leaf and prints the
  brief's path; the orchestrator starts the agent with its tool.
- **The orchestrator's queue is partial**: `next` does not tell the plan to have reviewed, the
  commands a report held back, a stacked branch to bring up to date, the Jira tickets
  to move or the retrospective to write.
- **Jira is not read**: a plan starts from specs files only, and any ticket is taken for
  a leaf.
- **The plan is not reviewed by a fresh agent** before the developer reads it (`plan
review`).
- **The page's notifications are not built.**
- **GitHub is read for the pull requests of the plan's branches only**: a PR opened
  outside the plan is not seen. Reviews and threads are read up to 50 per PR, checks up
  to 100. A report's `lockfileChanges` are not compared with the diff.

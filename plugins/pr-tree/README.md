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

## The words

| Word                | What it means here                                                                                                                       |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| Story               | The ticket to deliver, named by its key (`SHOP-42` in the examples).                                                                     |
| Leaf                | One piece of the story: one purpose, one branch, one small pull request.                                                                 |
| Plan                | The story's leaves, with the files each one writes and the leaves it needs. A draft until you approve it.                                |
| Orchestrator        | The AI session that writes the plan, then launches the agents and checks their work: your Claude Code session.                           |
| Agent               | A background AI worker that writes one leaf, from its brief.                                                                             |
| Brief               | The text an agent receives for its leaf. It is all the agent knows.                                                                      |
| Wave                | Leaves that can be written at the same time. The plan proposes waves; you pick the leaves to start.                                      |
| Lane                | A group of leaves that share no file with the leaves of other lanes.                                                                     |
| Slot                | One place for an agent at work. The number of slots is how many agents work at the same time.                                            |
| Gate                | The command an agent runs before it opens its pull request. It passes only when every earlier step has its proof.                        |
| Follow-up           | More work on a leaf whose agent finished: changes you asked for, an answer to apply.                                                     |
| Feature branch      | The branch the leaves' pull requests go into when the story has several leaves. It goes into the main branch with one last pull request. |
| Stacked             | Said of a leaf started from the branch of a leaf it needs, before that leaf's pull request is merged.                                    |
| Drift               | What departs from the plan (a file outside the leaf's own, a size over the estimate). It is named, and never blocks.                     |
| Main checkout       | The folder you cloned your repo into, as opposed to the worktrees added to it.                                                           |
| Observed / attested | Two levels of proof. Observed: a script saw it in Git or on GitHub, or ran the command. Attested: a model wrote a file a script checked. |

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
| `.pr-tree/settings.json`         | The repo's packages and their setup and check commands.                                                                            |
| `.pr-tree/local/` ignored by Git | The plans and the proofs live there, in the main checkout only; `init` adds it to `.git/info/exclude`, which each clone runs once. |
| `gh`, signed in                  | To read the pull requests. Without it, everything else works.                                                                      |
| An approved specs file per story | What a plan is cut from: see _The specs file of a story_.                                                                          |

### The settings of your repo

The first `/pr-tree:pr-tree-plan` in a repo writes two files and stops, for you to
complete them:

- **`.pr-tree/settings.json`** starts with no package. Declare each part of the repo
  that agents will work in, with the commands that prepare a fresh worktree (`setup`)
  and those that prove a change (`checks`):

  ```json
  {
    "mainBranch": "main",
    "packages": {
      "web": {
        "path": "apps/web",
        "setup": ["npm ci"],
        "checks": ["npx vitest run {testFiles}", "npx eslint {files}"]
      }
    }
  }
  ```

  Keep the `tools` and `defaultTool` entries the file came with. `{testFiles}` and
  `{files}` are replaced by the files the leaf changed. Every field is in _Settings_.

- **`.pr-tree/brief-fixed.md`** is the text every agent's brief is built from. Keep its
  slots in braces (`{leaf}`, `{steps}`…), which a script fills from the plan, and write
  around them what an agent must know of your repo: its conventions, how to run it,
  what never to touch.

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
standing rules, in `standingRules` of your preferences (see Settings).

Two rules run through everything:

- **A step is done when a script has seen its proof**, never because an agent said so.
- **Two levels of proof are never shown alike.** _Observed_: a script saw it in Git or
  on GitHub, or ran the command itself. _Attested_: a model wrote a file whose form a script checked,
  and whose fields are cross-checked wherever a script can compute them.

## Running the command yourself

In Claude Code you never type the command: the two skills run it, and start the page's
server for you. Everywhere else in this README, `pr-tree <arguments>` stands for:

```
node <plugin folder>/bin/pr-tree.mjs <arguments>
```

`/plugin install` puts the plugin folder in
`~/.claude/plugins/cache/ovski4/pr-tree/<version>/`.

To get a real `pr-tree` command in your terminal, clone this repository with Git and
link the package once:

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

## Planning a story

```
pr-tree init                                   once per repo
pr-tree plan init SHOP-42 --title "…" --specs <specs.md>…
   … the orchestrator reads plan-brief.md and the code, and fills plan.json …
pr-tree plan render SHOP-42                    until no rule is broken
pr-tree snapshot SHOP-42                       the developer opens snapshot.html
   … they paste the page's corrections in the conversation; the orchestrator applies
     them to plan.json, renders with --corrected <leaf> for each corrected leaf, and
     writes the page again …
pr-tree plan approve SHOP-42 --authorization "<the developer's own words>"
```

- **The sources are approved specs files** (see _The specs file of a story_): a draft
  is refused. Each is copied into the plan folder. Jira is not read yet: `--title` names the story.
- **`plan render` checks the plan against the rules** and lists every broken one with
  its id (`F2 (2.3, 4.1): …`). The rules, each in one sentence, are in `plan-brief.md`
  and in `scripts/lib/planRules/ruleCatalog.mjs`: what a leaf says by itself (L1 to L6,
  O1), the files the leaves own (F1 to F3), the needs, the waves and stacking (N1 to N3,
  S1, X1), the plan's settings, tool and questions (P1, T1, Q1), and what a model may
  not change (K1: a leaf the developer decided; K2: a launched leaf). It also writes the
  brief of each leaf, from `.pr-tree/brief-fixed.md` and the leaf's entry.
- **The branch a leaf's PR targets is computed**, never written in the plan. By default
  (`targets: "story"` in the plan's settings) every leaf goes to the story's feature
  branch, or to the main branch when the plan has a single leaf. With
  `targets: "sub-task"`: the feature branch of its sub-task when that sub-task has
  several leaves, the story's feature branch when every sub-task has a single leaf, the
  main branch otherwise.
- **`snapshot.html` is one file that opens without a server**, and is not live: it shows
  the plan as it was last rendered, and `pr-tree snapshot` is run again after each render. The
  developer reads each leaf and its brief there, ticks what they read, answers the
  plan's questions and writes their corrections. The page writes no file: it builds the
  text they paste in the conversation, for their corrections and for their approval.
  The bar counts the leaves read over those that can be ticked ("8 / 8 checked · 2
  waiting"). A leaf whose brief file was edited by hand since pr-tree wrote it says so:
  it cannot be ticked, and the approval is not offered, until `plan render` runs again.
- **An approval stands for the plan as it was**: `plan.json` carries a hash of itself,
  and any change afterwards makes the plan a draft again, to render and approve again.

## Following a story

```
pr-tree serve                you open the address it prints
pr-tree status SHOP-42       the same state as text, for the orchestrator
pr-tree snapshot SHOP-42     the same page as one file, not live
```

The page has two views: _Plan_, the one of the previous section, and _Follow_, which
this section describes. From top to bottom, Follow shows what waits for you, the other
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

### The server

- **It answers on this machine only** (`127.0.0.1`), to requests that carry the token
  of the address it printed.
- **One server per clone**: a second `serve` prints the address of the first.
- **The address stays valid**, and can be bookmarked: a server started again keeps its
  token, which is kept in `server.json`. A page left open connects again when the server
  comes back on the same port, and says it is disconnected otherwise.
  `serve --new-token` draws a new token; a page left open with the earlier one then says
  the server was started again.
- **A clone with several plans** gets their list at the server's address; a story's
  page links back to it. With one plan, the address opens it. `?story=SHOP-42` names
  one.
- **The page follows by itself.** While a page is open on a story, the server reads its
  state again every 10 seconds and sends it when it changed.
- **GitHub is asked at most once per `github.pollSeconds`** (60 by default): one request
  for the pull requests of all the branches, and one more per open pull request marked
  ready (or labelled), for the last push of its branch. The review threads of the open
  pull requests are asked at most once per `github.reviewCommentPollSeconds` (30 by
  default), in one request.
- **When GitHub cannot be read**, what was read before stays shown, with when it was
  read and when the next try comes: each failed try doubles the wait, up to 5 minutes.
- **It changes nothing in the repo nor on GitHub**: it runs no command of the settings.
  It writes files of its own (`github.json`, `github-review-threads.json`,
  `review-comments.json` and `server.json`), the inbox items a page sends it (see
  _Files_), and the number of agents at a time the page's settings set.

The two addresses a page writes to:

| Address                                  | What it does                                                                                                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/plans/<story>/inbox`          | Takes 1 to 20 items as JSON, checks each as `inbox add` does, keeps all or none, answers with the time it kept them, and computes the state again at once for the pages that listen. |
| `POST /api/preferences/agents-at-a-time` | Writes `agentsAtATime` in `.pr-tree/local/preferences.json`, then computes the state of every story again. That address is written to, never read.                                   |

## Commands

Exit codes: `0` done; `1` unexpected error; `2` not usable or not allowed now; `3` a file
breaks a rule; `4` a setup or check command of the settings failed. Codes 2 and 3 list
every reason.

| Command                                                                            | Run by                  | Does                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `init`                                                                             | developer               | writes the repo's first `.pr-tree/settings.json` and `.pr-tree/brief-fixed.md`, and leaves `.pr-tree/local/` out of Git                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `settings check`                                                                   | anyone                  | lists every problem of the settings, of the fixed text of the briefs and of the developer's preferences                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `plan init <story> --specs <file>…`                                                | orchestrator            | copies the approved specs, writes `plan-brief.md`, and a `plan.json` with no leaf unless the story has one; `--title` names the story, `--reset` empties an existing plan                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `plan render <story>`                                                              | orchestrator            | checks the plan against the rules, writes the briefs and the index of the plans (`.pr-tree/local/index.md`); `--corrected <leaf>` names a leaf the developer corrected again                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `snapshot <story>`                                                                 | orchestrator            | writes `snapshot.html`, the page of the plan as it was last rendered, with the state of its leaves as it is read then                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `plan approve <story> (--authorization "<words>" \| --inbox <id>)`                 | orchestrator            | stamps a rendered plan that breaks no rule with the developer's own words, writes `plan.md` and the briefs with the authorization                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `branch <story>`                                                                   | orchestrator            | creates on the remote the feature branches that the leaves which can start now target and the remote lacks, from the remote's main branch                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| `launch <leaf> [--story <story>]`                                                  | orchestrator            | checks that the leaf may start now, creates its worktree and its branch, gives it a free slot, writes its brief with its slot and ports, and records the launch; the story is needed when two plans have the leaf's id; before refusing a leaf for a needed leaf not merged, it asks GitHub at once about that leaf                                                                                                                                                                                                                                                                                 |
| `launch <leaf> --follow-up "<what to do>"`                                         | orchestrator            | gives a leaf whose agent finished to an agent again, in the same worktree, with a short brief; a PR that was ready is made a draft again                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `launch <leaf> --end "<reason>"` / `--agent <ref>` / `--usage <name>=<number>,…`   | orchestrator            | ends a launch whose agent will not report and that no check ends; notes the tool's reference to the agent, and what it cost                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `inbox add <story> --type <type> …`                                                | orchestrator            | keeps in the plan's inbox what the developer decided in the chat, once its shape and what it says against the plan are checked; before refusing a pick of leaves for a needed leaf not merged, it asks GitHub at once about that leaf                                                                                                                                                                                                                                                                                                                                                               |
| `inbox list <story> [--all]`                                                       | orchestrator            | prints the inbox items not acted on yet, or all of them                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `inbox done <story> <id>`                                                          | orchestrator            | marks an inbox item as acted on                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `question answer <story> <question> (--option <n> \| --words "<words>")`           | orchestrator            | records the developer's answer to a leaf's question, given in the chat; the page does the same when they answer there                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `question apply <story> <question> --how <how> [--ref <commit>] [--leaf <leaf>]`   | orchestrator            | says how the answer was applied (`commit`, `no-change`, `new-leaf`, `designer-asked`, `brief-note`) and takes it out of the inbox                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `review-comment done <story> <comment id>…`                                        | orchestrator            | marks comments the developer wrote in review threads of a leaf's pull request as handled: they no longer wait in `next` nor end `wait`. One that waits for nothing is left out and named; refused when none of them waits                                                                                                                                                                                                                                                                                                                                                                           |
| `decide <story> <leaf> "<what the developer decided>"`                             | orchestrator            | records what the developer decided for a leaf no agent was started on yet: the leaf's brief carries it, and the plan stays approved. Refused for a launched leaf, whose follow-up takes the decision                                                                                                                                                                                                                                                                                                                                                                                                |
| `cancel <story> <leaf> "<why, in the developer's words>"`                          | orchestrator            | records that the developer gave a leaf up, launched or not: it stays in the plan, which stays approved, and no longer counts. The leaves that need it stop waiting for it, other leaves may own its files, its feature branch does not wait for its merge, and nothing more is asked about it. Refused while an agent works on it, while its pull request is open, and once it is merged                                                                                                                                                                                                            |
| `agents <how many>`                                                                | developer, orchestrator | sets how many agents may work at the same time on any plan of the clone, in `.pr-tree/local/preferences.json`: from the next launch on, the agents already at work finish. Refused for anything but a whole number from 1                                                                                                                                                                                                                                                                                                                                                                           |
| `next <story>`                                                                     | orchestrator            | prints what waits for the orchestrator, in the order to do it, each item with what to run: the plan's changes and its approval from the inbox, the answers to apply, the reports to check, the cancelled checks to run again, the follow-ups and the picked leaves to launch, the wave to offer, the integration pull request to open, the merged leaves to clean up, the agents that left no trace, the stacked pull requests to retarget                                                                                                                                                          |
| `wait <story> [--timeout <seconds>] [--poll <seconds>]`                            | orchestrator            | blocks until the orchestrator's queue holds an item the orchestrator can act on, or gains a wave to offer or an agent that left no trace, then prints the queue as `next` does; after the timeout (540 seconds by default) it says nothing is new and ends with code 0, to be run again. The state is read again every 5 seconds by default (`--poll`); GitHub at its own pace, the review threads every `github.reviewCommentPollSeconds` (see _Following a story_, review comments)                                                                                                               |
| `cleanup <leaf> [--story <story>] [--stop-processes]`                              | orchestrator            | removes from this clone the worktree and the local branch of a leaf whose pull request is merged; refuses a worktree that holds changes not committed or files Git does not track, and a branch with commits the merged pull request does not hold; names the ignored files removed with the worktree; removes nothing while processes run from the worktree (working directory or command line inside it) and lists them, or ends them first (SIGTERM) with `--stop-processes`, which is the developer's call; removes the folder that came back where a worktree was removed, naming what it held |
| `run <setup\|checks\|smoke>`                                                       | agent                   | runs the commands the settings give for the leaf's package, or the smoke command the plan gives for the leaf, and records the run with its commit                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `capture before <folder or image>…`                                                | agent                   | copies the "before" captures of a `ui` leaf; refused once the leaf changed a file                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `lines [--moved <n>] [--accepted "<words>"]`                                       | agent                   | prints the leaf's weighted size, its raw count and the split by weight, against the plan's target and limit; `--moved` declares the lines the agent only moved, each weighed like its file, which are taken off the size; `--accepted` records the developer's own words accepting the size over the limit, which lets the gate pass while the leaf stays at that size or under                                                                                                                                                                                                                     |
| `step <id> start`                                                                  | agent                   | marks the start of a step whose proof is a file, so that it shows as running                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `findings <simplify\|review> <file>`                                               | agent                   | checks a findings file and keeps it as the step's proof                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `gate`                                                                             | agent                   | exits with 0 only when every step before the PR is done for the current commit                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| `pr-context`                                                                       | agent                   | prints a "where we are" block (no brief asks to paste it in the pull request): the ticket, the leaf's place in the plan, the leaves it builds on with their pull requests and what they export, the leaves built on it, and for a stacked pull request what its diff shows; in the settings' `language`                                                                                                                                                                                                                                                                                             |
| `report <file>`                                                                    | agent                   | checks the final report against the diff and the findings, and keeps it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `check <leaf> [--story <story>] [--file <check.json> [--usage <name>=<number>,…]]` | orchestrator            | prints what to read of a leaf whose agent reported (each existing file it changed, the report's soft spots, the questions, the unexplained threads); with `--file`, checks the `check.json` the orchestrator wrote and keeps it, ends a follow-up at work on the leaf, and with `--usage` notes what its agent cost                                                                                                                                                                                                                                                                                 |
| `status <story> [--json]`                                                          | anyone                  | prints what waits for the developer, then each leaf with its status, its checklist and its drift; `--json` prints the computed state                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `serve [--port <n>] [--new-token]`                                                 | developer               | starts the server of the clone and prints the address of the page; runs until Ctrl+C. Without `--port`, the port of the settings, or the next free one; the address keeps its token from one start to the next, `--new-token` draws a new one                                                                                                                                                                                                                                                                                                                                                       |

Agent commands take no story and no leaf: both come from the current branch, looked up in
the launch register of each plan. A branch no launch recorded is refused.

## Settings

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

### The fields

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

### Commands and placeholders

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

### How a leaf's size is counted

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

### Steps

Each key of `steps` is a step's id (see _The steps_):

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

### The developer's preferences

What a developer wants for themselves, as opposed to what the repo sets. Each is taken
from the first place that gives it: `.pr-tree/local/preferences.json` (this clone), then
`~/.config/pr-tree/preferences.json` (every repo), then the settings, then the default.

| Field                   | Default                  | What it sets                                                                                          | Read                            |
| ----------------------- | ------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------- |
| `lineTarget`            | `lineCap.target`         | The size the developer wants a leaf to stay under.                                                    | when a plan is started          |
| `lineLimit`             | `lineCap.limit`          | The size above which a leaf must be cut.                                                              | when a plan is started          |
| `tool`                  | `defaultTool`            | The AI tool, a key of the settings' `tools`.                                                          | when a plan is started          |
| `language`              | the settings' `language` | The language the developer reads the pages in.                                                        | when a plan is started          |
| `quickReviewUnder`      | 100                      | A review is called quick when other leaves wait for it and its diff is under this number of lines.    | when a plan is started          |
| `orchestratorLeafUnder` | 80                       | A leaf estimated under this number of lines may be written by the orchestrator itself, with no agent. | when a plan is started          |
| `targets`               | `"story"`                | Where a new plan sends its leaves' pull requests: `"story"` or `"sub-task"` (see _Planning a story_). | when a plan is started          |
| `agentsAtATime`         | 2                        | How many agents may work at the same time, on any plan of the clone.                                  | each time the state is computed |
| `standingRules`         | none                     | The rules the developer wants every agent to follow in any repo, one sentence each.                   | each time a brief is written    |

- **A preference read when a plan is started** only seeds new plans: it never changes a
  plan that exists.
- **`agentsAtATime`** is changed at any time with `pr-tree agents <n>` or the field of
  the page's settings (the cog, under the language), in
  `.pr-tree/local/preferences.json`. The agents already at work finish, even above a
  lower number.
- **`standingRules`** go in every brief written afterwards, in the slot
  `{standingRules}` that a repo's `.pr-tree/brief-fixed.md` must hold; `settings check`
  says how many were read.

## Files

Under `.pr-tree/local/plans/<story>/` of the main checkout:

| File                                 | Written by                                                   | Content                                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `sources/specs/<name>.md`            | `plan init`                                                  | the approved specs the plan is built on, copied                                                                           |
| `plan-brief.md`                      | `plan init`                                                  | what the orchestrator reads before it fills the plan                                                                      |
| `plan.json`                          | `plan init`, then the orchestrator; `plan approve` stamps it | the plan (type `Plan` of `scripts/lib/plan.mjs`)                                                                          |
| `render.json`                        | `plan render`                                                | the broken rules and warnings of the last render, the plan's hash, the leaves the developer decided                       |
| `briefs/<leaf>.md`                   | `plan init`, `plan render`, `plan approve`                   | the brief an agent receives for the leaf                                                                                  |
| `brief-hashes.json`                  | `plan init`, `plan render`, `plan approve`                   | the hash of each brief as written: what tells a brief edited by hand since                                                |
| `snapshot.html`                      | `snapshot`                                                   | the page of the plan, in one file                                                                                         |
| `plan.md`                            | `plan approve`                                               | the approved plan as a text to read                                                                                       |
| `plan-approved.json`                 | `plan approve`                                               | the plan as it was approved: what a launched leaf promised                                                                |
| `github.json`                        | `status`, `snapshot`, `report`, the server                   | what GitHub last said of the plan's pull requests, and when: reused during `github.pollSeconds`                           |
| `github-review-threads.json`         | the state's readers: `status`, `next`, `wait`, the server    | the review threads of the leaves' open pull requests, and when: reused during `github.reviewCommentPollSeconds`           |
| `review-comments.json`               | the state's readers, `review-comment done`                   | when the plan's review threads were first read, and the developer's comments the orchestrator marked handled              |
| `inbox/<time>-<type>-<random>.json`  | the server (from the page), `inbox add`                      | one decision of the developer, until the orchestrator acted on it (type `InboxItem` of `scripts/lib/inbox.mjs`)           |
| `leaves/<leaf>/check.json`           | `check --file`                                               | the orchestrator's check of a reported leaf (type `Check` of `scripts/lib/orchestratorCheck.mjs`)                         |
| `questions.json`                     | `report`, the inbox (an answer), `question apply`            | the questions the leaves' agents asked, each open, answered or applied (type `Question` of `scripts/lib/questions.mjs`)   |
| `launches.jsonl`                     | `launch`                                                     | one line per launch (type `Launch` of `scripts/lib/launches.mjs`); never rewritten                                        |
| `launch-notes.jsonl`                 | `launch --end`, `--agent`, `--usage`; `check --file`         | what is learnt of a launch afterwards: its end, its agent, its cost                                                       |
| `cancelled-leaves.jsonl`             | `cancel`                                                     | one line per leaf the developer gave up, with their reason (type `LeafCancellation` of `scripts/lib/cancelledLeaves.mjs`) |
| `leaves/<leaf>/follow-up-<n>.md`     | `launch --follow-up`                                         | the brief of a follow-up                                                                                                  |
| `leaves/<leaf>/runs.jsonl`           | `run`, `step`                                                | one line per command run or start marker                                                                                  |
| `leaves/<leaf>/captures/before/`     | `capture before`                                             | the images, and `captures.json` with their hash and commit                                                                |
| `leaves/<leaf>/findings-<step>.json` | `findings`, from the agent's file                            | the accepted findings (type `FindingsFile`)                                                                               |
| `leaves/<leaf>/report.json`          | `report`, from the agent's file                              | the accepted report (type `Report`)                                                                                       |
| `leaves/<leaf>/moved-lines.json`     | `lines --moved`                                              | the lines the agent declared as only moved (attested)                                                                     |
| `leaves/<leaf>/size-acceptance.json` | `lines --accepted`                                           | the developer's acceptance of a size over the limit: the size, their words, when (attested)                               |

`.pr-tree/local/server.json` names the server of the clone (port, process, token); only
its owner can read it. It stays when the server stops, so that the next start takes the
same token: deleting it, or `serve --new-token`, changes the page's address.

A launch line carries `base`, the ref the leaf's branch was created from: the leaf's diff
and its size are measured from the merge base of the branch and that ref.

## The steps

| #   | Id                   | Proof             | When it is done                                                                                                                                                                                                                                                                                                                                                                                       |
| --- | -------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `setup`              | command, observed | every command of the last run ended with 0, skipped ones aside                                                                                                                                                                                                                                                                                                                                        |
| 2   | `captures-before`    | file, observed    | `ui` leaves: at least one capture registered                                                                                                                                                                                                                                                                                                                                                          |
| 3   | `code`               | git, observed     | a commit, a size not over the limit, and checks run on one of the leaf's commits; failed over the limit                                                                                                                                                                                                                                                                                               |
| 4   | `checks`             | command, observed | the last run passed **on the branch's last commit**; a later commit makes it wait again, and so does a run whose every command was skipped                                                                                                                                                                                                                                                            |
| 5   | `smoke`              | command, observed | leaves whose plan gives a smoke command (`smokeRun`): its last run passed on the branch's last commit                                                                                                                                                                                                                                                                                                 |
| 6–7 | `simplify`, `review` | file, attested    | a findings file is accepted; fails if a kept finding's commit leaves the branch                                                                                                                                                                                                                                                                                                                       |
| 8   | `pr`                 | GitHub, observed  | the leaf's branch has a pull request, opened as a draft, reviewed by its own author (a review, or a comment holding `github.selfReviewMarker`; unless `steps.pr.selfReview` is `off`), into the branch computed for the leaf, or into the branch of the leaf it is stacked on                                                                                                                         |
| 9   | `captures-pr`        | GitHub, observed  | `ui` leaves: the PR's description holds at least one image                                                                                                                                                                                                                                                                                                                                            |
| 10  | `report`             | file, attested    | a report is accepted                                                                                                                                                                                                                                                                                                                                                                                  |
| 11  | `ci`                 | GitHub, observed  | every check of the PR's last commit passed or was skipped; a cancelled check shows as cancelled, to run again, and not as failed                                                                                                                                                                                                                                                                      |
| 12  | `orchestrator-check` | file, attested    | a `check.json` is accepted for the last commit of the leaf's PR: it names every existing file the leaf changed as read, and ties each departure from the design to a question; a commit that reaches the PR asks for a new one                                                                                                                                                                        |
| 13  | `developer-review`   | GitHub, observed  | the PR, opened as a draft, was marked ready (or carries `github.reviewedLabel`), and no push reached it since; it is the developer's move once the agent reported, the orchestrator checked, no question of the leaf waits, and no review comment or request for changes of the developer waits for the orchestrator                                                                                  |
| 14  | `merged`             | GitHub, observed  | the PR is merged; it is the developer's move once they reviewed it, unless something is under way on the leaf: an agent at work, a question, their request waiting for the orchestrator, the orchestrator's check, the CI running, failed or cancelled, a leaf it needs not merged, a base other than the leaf's own branch; never for a draft. The other steps not done are listed on the merge card |

A branch several leaves target has its own checklist of five steps: the branch is
pushed, its leaves are merged, its pull request to the main branch exists, that PR's
checks pass, it is merged.

The gate waits for steps 1 to 7. It also refuses the commits no review saw (those that
came after the last reviewed commit and are no kept finding's commit) and a tracked file
left with an uncommitted edit; once open, it names the files Git does not track, which
the PR will not hold. A size over the limit keeps it closed, unless the developer
accepted that size (`lines --accepted`); once the leaf grows past the accepted size, it
closes again. An acceptance is compared with the size counted the way it was recorded:
weighted, or raw for a `size-acceptance.json` without `lineKind`, written before the
count had weights.

What `findings` checks: the reviewed diff starts at the leaf's merge base and ends on one
of its commits (a review run from the main checkout sees nothing of the leaf); each kept
finding has its own commit on the branch, that the other findings step did not keep,
looked up by its hash, then by its subject,
which survives a branch brought up to date; a skipped finding has a reason. What `report`
checks: its size equals the computed one, its moved lines are those declared with
`lines --moved`, and its `overLimitAcceptance` repeats the words recorded with
`lines --accepted`; its files are those of the diff; every existing
file changed outside what the plan gives the leaf is in `sharedFilesTouched`; its
findings counts equal the accepted files'; its `prUrl` is the pull request of the leaf's
branch.

## Code

```
bin/pr-tree.mjs           the command
instructions/             all an orchestrator reads to plan a story (plan.md) and to run it (run.md)
adapters/                 per AI tool: how it loads the instructions and starts an agent
  claude-code/              its two skills, and the entry of the settings' `tools` that init writes
scripts/
  cli.mjs                 finds the command asked, turns how it stops into an exit code
  commands/               one file per command: reads, calls lib, writes, prints
  lib/                    one module per job
    settings.mjs            the repo's settings and the developer's preferences
    mainCheckout.mjs        the main checkout, and the leaf of the current branch
    plan.mjs                the plan's types and shape; where plans and leaves are kept
    planSources.mjs         the approved specs a plan is built on
    planBrief.mjs           plan-brief.md
    planRules.mjs           the rules of a plan: pure, the plan and the facts in, the broken rules out
    planRules/              the rules by group, and their catalog (id, group, sentence)
    targetBranches.mjs      the branch each leaf's PR targets
    planRender.mjs          a render: the facts gathered, the result kept
    approval.mjs            the approval's hash, and whether it still stands
    planSummary.mjs         plan.md
    planIndex.mjs           the index of the plans of the clone
    briefFixed.mjs          the fixed text of the briefs and its required slots
    brief.mjs, briefFiles.mjs  a leaf's brief, and the briefs on disk
    planPageData.mjs        what the page draws of a plan
    standalonePage.mjs      the page as one HTML file
    planPage.mjs            what the page draws: the plan, and what the Follow view needs
    launches.mjs            the launch register (read)
    gitFacts.mjs            the only module that runs Git
    githubFacts.mjs         the only module that runs gh: the pull requests of the plan's branches, their review threads
    githubCache.mjs         github.json, github-review-threads.json: what GitHub last said, and when to ask again
    neededMerges.mjs        asks GitHub at once about the needed leaves a command is about to refuse a leaf for
    processesOfFolder.mjs   the only module that runs ps and lsof: the processes that run from a worktree
    reviewComments.mjs      the developer's review comments that wait for the orchestrator; the « 🤖 » marker
    factsOfPlan.mjs         everything known of a plan, read once: Git, the files, GitHub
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
    integrationSteps.mjs    the checklist of a branch several leaves target
    leafStatus.mjs          a leaf's status, from its checklist
    developerQueue.mjs      what waits for the developer, in order
    developerMoveOfLeafStatus.mjs  the leaf statuses that are the developer's move, for the queue and the page
    pullRequestsWaitingOnOthers.mjs  the open pull requests that are not the developer's move, and why
    prContext.mjs           the "where we are" block of a pull request
    orchestratorQueue.mjs   what waits for the orchestrator, in order, with what to run
    orchestratorQueueOfBranches.mjs  its items about the leaves' branches: launches, merges, clean-up
    drift.mjs, driftText.mjs  what departs from the plan, and its text
    statusText.mjs          the state as text
    gate.mjs                what the gate waits for
    shape.mjs               checks the shape of a JSON file, lists every problem by its field
    jsonFiles.mjs           reads checked JSON files and JSON-lines files
    commandFailure.mjs      how a command stops, with the exit code that tells why
  server/                 the server of `serve`: the routes, the state of a story computed in
                          a process of its own, its stream of events, server.json
  page/                   the page: page.html, its styles, its texts in French and English,
                          and its scripts, modules pasted into the file as one script
templates/brief-fixed.md  the default fixed text of the briefs, written by init
tests/
  *.test.mjs              unit tests of the pure modules; functional tests that run each
                          command as a process in a Git repo built in a temporary folder;
                          tests of the page in a document without a browser (jsdom)
  e2e/                    the page opened in Firefox (Playwright): written by the real commands,
                          and served by the real server while GitHub changes
  fixtures/week-planning/ the breakdown of a real story, for the acceptance tests and the demo
  support/                the temporary repo, the plan fixtures, a real leaf (NC-1435), and
                          fakeGh/, the stand-in for gh that answers from files
  coverage/               istanbul on ES modules: a loader hook, and the run under nyc
  demo/                   the journeys of "Try it", and what they share
```

```
npm install           # development dependencies only: nyc, istanbul's instrumenter, typescript, jsdom, playwright
npm test              # node --test
npm run coverage      # the tests under nyc; fails under 100 % of statements, branches, functions, lines
npm run typecheck     # tsc on the JSDoc types
npx playwright install firefox   # once, for the next command
npm run e2e           # the page in Firefox; not part of the coverage figure
```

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

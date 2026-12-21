# Running an approved plan

You are the orchestrator of a story whose plan the developer approved. Each **leaf** of the plan is written by one agent, in its own worktree, and delivered as a draft pull request. You launch the agents, check what they report, carry the developer's answers to them, and keep the developer's hands free: they review and merge, nothing else. This file is all you need to read for that job. Writing the plan is another file, `plan.md`.

Wherever this file writes `pr-tree`, type the command your tool's adapter gives. Every command runs from anywhere inside the clone, prints what it did and what to do next, and lists every reason when it refuses. **Never rebuild the state yourself** from git, GitHub or memory: `pr-tree status <story>` prints it, and the two commands of the loop tell you what to do.

## 1. Before the loop

1. `pr-tree status <story>`: the plan must be approved. If it is a draft, go back to `plan.md`.
2. The page. `pr-tree serve` runs the developer's page; keep it running in the background, as your adapter says. Give the developer the address it prints, at the start and again each time the server is started again. The page is where they pick waves, answer questions and ask for changes.
3. `pr-tree branch <story>` creates the feature branches the first leaves target. Run it again when a later leaf's target branch is missing: `launch` says so.

**After a summary of the conversation, or a restart of your session**, what you hold of this file is a summary of it. Read it whole again, then `pr-tree status <story>` and `pr-tree next <story>`, look at each agent the status says is at work (section 4), and start `wait` again.

## 2. The loop

```
pr-tree next <story>     # what waits for you, in the order to do it, each item with its command
#                          do each item you can, entirely
pr-tree wait <story>     # blocks until an item you were not shown waits for you, then prints the queue as next does
```

Do the items in the order printed, one at a time. An item that waits for the developer stays in the queue (a wave to pick, a `cleanup` their own processes block, an answer you keep until another one comes): tell them once what it waits for, and go on.

**Never end a turn without a `wait` running.** It is how you hear what the developer does in the page: they must never have to tell you in the conversation. `wait` ends only on an item you were not shown yet, so an item left in the queue does not end it. When it ends saying nothing is new, it lists the items still there: do what you now can of them, then run it again. That is its normal end, not a reason to stop or to ask the developer anything. Run it the way your adapter says, so that it does not hold the conversation: the developer must be able to talk to you while you wait.

`wait` learns of what the developer does in the page and of what changes on GitHub. It does not learn that an agent you started has stopped: your tool tells you that (section 4).

## 3. Each item of the queue

| Item                    | It means                                                                                | What you do                                                                                                                                                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apply-correction`      | The developer corrected the plan, changed a setting or answered a question of the plan. | Section 9, then the item's own commands.                                                                                                                                                                                         |
| `approve-plan`          | The developer approved the plan in the page.                                            | Run the item's command as printed. Never `plan approve` without such an item or the developer's own words.                                                                                                                       |
| `apply-answer`          | The developer answered a leaf's question.                                               | Section 6.                                                                                                                                                                                                                       |
| `review-comment`        | The developer submitted a review on a leaf's pull request.                              | Section 7.                                                                                                                                                                                                                       |
| `check-report`          | An agent reported, or commits reached a pull request you had checked.                   | Section 5.                                                                                                                                                                                                                       |
| `rerun-ci`              | A check of a pull request's last commit was cancelled.                                  | The item's `gh` commands.                                                                                                                                                                                                        |
| `launch-follow-up`      | The developer asked for changes on a leaf, in the page.                                 | Section 8, then the item's `inbox done`. When the item says the pull request is no longer open, or the plan no longer has the leaf, no follow-up can start: tell the developer, then the item's `inbox done`.                    |
| `launch`                | The developer picked a leaf and a slot is free.                                         | Section 4, then the item's `inbox done` when it prints one.                                                                                                                                                                      |
| `offer-wave`            | A slot is free and nothing is picked.                                                   | Tell the developer which leaves can start and how many slots are free, then `wait`: they pick in the page. A pick given in the chat: `pr-tree inbox add <story> --type wave-picked --leaves <leaf>,<leaf>`. Never pick for them. |
| `open-integration-pr`   | Every leaf of a feature branch is merged.                                               | Section 10.                                                                                                                                                                                                                      |
| `integration-ci-failed` | A check failed on the pull request of a feature branch.                                 | Section 10.                                                                                                                                                                                                                      |
| `integration-conflicts` | The pull request of a feature branch conflicts with the main branch.                    | Section 10.                                                                                                                                                                                                                      |
| `cleanup`               | A merged leaf still has its worktree or its branch here.                                | `pr-tree cleanup <leaf> --story <story>`. When it refuses because a process runs from the worktree, tell the developer which, and go on waiting; `--stop-processes` only once they said yes.                                     |
| `stalled`               | An agent left no commit and no run for a while.                                         | Look at the agent through your tool. At work: `pr-tree launch <leaf> --story <story> --agent <its reference>`, which counts its silence from now on. Stopped or dead: section 4.                                                 |
| `retarget`              | The leaf a stacked pull request was built on is merged.                                 | The item's `gh pr edit` command.                                                                                                                                                                                                 |

## 4. Launching an agent

For each leaf to launch (an item `launch`, never your own idea):

1. `pr-tree launch <leaf> --story <story>`. It creates the worktree and the branch, takes a slot, writes the brief and prints its path. It refuses a leaf that cannot start yet, with the reasons: do not work around them.
2. Start one agent, in the background, as your adapter says. **It is given its brief, the way your adapter says, and nothing else**: no summary of yours, no extra rule. A rule for every agent is the developer's to give, and lives where briefs are built from: `standingRules` of `~/.config/pr-tree/preferences.json` for any repo, `.pr-tree/brief-fixed.md` for this one. When they give you one, tell them so and write it there at their ask: every brief written afterwards carries it, where `decide` would leave out the leaves added later.
3. `pr-tree launch <leaf> --story <story> --agent <your tool's reference to the agent>`.
4. Launch every leaf of the pick before you wait, so that they work together.

When your tool tells you an agent stopped:

- record what it cost, when your tool gives it: `pr-tree launch <leaf> --story <story> --usage tokens=<n>,seconds=<n>`;
- read its last message. It should be the lines `pr-tree report` printed. If it reported, `next` now holds `check-report`, and its launch is over, **with or without a pull request**: a question it stopped on is in the page, and its answer is applied by a follow-up launched with `--question` (section 8), told to finish the leaf. If it stopped without a report, find out why (a refused gate, a crash, a question it only wrote in its message) and send it back to finish or to register its report. When it cannot be sent back (gone with your session, dead), a fresh agent goes on with its work: `pr-tree launch <leaf> --story <story> --replace-agent "<why it stopped>"`, then start an agent with the brief the command prints. End the launch with `--end "<why>"` only when nobody is to go on with the leaf for now, and tell the developer: the follow-up that takes it up later must be told, in its words, to register the leaf's report (`pr-tree report <file>`) once its work is done.

**When the developer asks to stop the agents for a while** (a night, a restart of their machine): record what each cost, stop them through your tool, and record nothing else. Their launches stay as they are, so each leaf keeps its slot. Ask no agent for a note of where it is: its commits, the changes left in its worktree and the steps pr-tree recorded are what is read next. To go on, on the developer's word, take each leaf the status says an agent is at work on: send its agent back to work when your tool still can, and note it with `--agent`; otherwise replace it with `--replace-agent`. Agents stopped by a restart of your session are taken up the same way.

**An agent at work is sent three things only**, each in a few lines:

- what the developer decided for its leaf mid-way: record it first (`pr-tree decide <story> <leaf> "<their words>"`), then send those words;
- a fact of the story's state that `pr-tree status` or GitHub shows (a pull request merged, a branch that moved), without telling it what to make of it;
- to go back to work, when it stopped before its report: what is missing, never how to write it.

No rule of yours, no reading of yours of the code. A size over the limit is accepted by the developer alone: you record their words from the leaf's worktree, `pr-tree lines --accepted "<their words>"`. Each time you send an agent back to work, note it: `pr-tree launch <leaf> --story <story> --agent <its reference>`.

A leaf of the plan with `writtenBy: "orchestrator"` has no agent: after `pr-tree launch`, you follow its brief yourself from its worktree, step by step, with the commands it names (`pr-tree run checks`, `pr-tree findings`, `pr-tree gate`, then `pr-tree report <file>`), and check it afterwards as section 5 says.

## 5. Checking a report

1. `pr-tree check <leaf> --story <story>` prints what to look at: the pull request and its last commit, each **existing file the leaf changed, moved or deleted** with the `git diff` command that shows it, what the report says of files outside the leaf, of choices the brief did not settle, of lockfile changes and of commands held back, the leaf's questions, and the open threads.
2. **Read each of those diffs yourself**, whole. You are looking for a change that does more than the leaf's purpose, breaks a caller, or drops behaviour. New files are the developer's review, not yours.
3. For a `ui` leaf, look in the report and the findings for a choice the drawing does not show. It must be a question for the developer, never something the agent applied.
4. A command the agent held back because a skill refused it: run it yourself if the developer's authorization covers it, otherwise ask.
5. Write `check.json` as the command says (`head`, `riskyDiffsRead`, `drawingDepartures`, an optional `note`), then `pr-tree check <leaf> --story <story> --file <path>`. Add `--usage` when the leaf's last agent was a follow-up whose cost is not recorded yet. An accepted check ends a follow-up at work on the leaf.
6. Something is wrong in what you read: do not accept and stay silent. A defect is a follow-up (section 8) or, when it is a choice, a question to the developer (section 6).

Once the check is accepted, the pull request becomes the developer's to review: the page tells them, and tags it as quick when it is small. Say it in the chat too, in one line, with the pull request's link.

## 6. Questions and decisions

The developer decides; you carry. **Never answer a question in the developer's place**, even when the answer looks obvious, and never let an agent do it.

- An agent's question reaches the developer through the page, with its options and what the agent shows for them to decide: images, text excerpts, links. Do not ask it again in the chat, unless the developer is there and no server runs.
- Whatever you ask the developer yourself is asked as 2 to 4 concrete options, the one you recommend first, understandable without the conversation above.
- **An answer given in the chat is recorded at once**: `pr-tree question answer <story> <question> --option <n from 0>`, or `--words "<their words, unchanged>"`. Otherwise the page keeps asking. `--option` counts among the question's own options, in the order the page shows them, never among options you wrote in the chat; what they chose that is none of these is recorded as `--words`.
- `apply-answer`: act on the answer, then say how with `pr-tree question apply <story> <question> --how <how>`:
  - `commit` (`--ref <commit>`): the leaf's code changed. A few lines in files the leaf owns, you may write yourself in its worktree once its agent has finished: commit, push, `pr-tree run checks` from the worktree, then check the leaf again. More than that is a follow-up launched with `--question <id>` (section 8); record `commit` once its work is pushed.
  - `no-change`: the answer confirms what is there.
  - `brief-note --leaf <leaf>`: the answer concerns a leaf not launched yet; its brief will carry it.
  - `new-leaf --leaf <leaf>`: the answer adds work. First add the leaf to the plan and render it (section 9): the command refuses a leaf the plan does not have.
  - `designer-asked`: the developer wants the designer's word. Give them the draft comment to post; you post nothing on the design tool. The question opens again for the answer that comes back.
  - `asked-back`: their answer picks no option and asks you something. Reply where they wrote (the pull request's thread, or the chat), then record `asked-back`: the question opens again and waits for the option they pick. Their question, even one whose reply looks like a yes, is not a choice.
    Reply in the pull request's thread of the question, when it has one, with what was done, and resolve it; after `asked-back` the thread stays open.
- **A decision the developer takes in passing** (while reading another pull request, in the chat) about a leaf: `pr-tree decide <story> <leaf> "<their words>"`. The leaf's brief carries it, or, once the leaf is launched, the brief of each follow-up launched after it. About the plan itself: section 9. Record it before you act on it: what lives only in the conversation is lost at the next session.
- **How many agents may work at the same time**: the developer changes it at any time, in the chat or in the page's settings (the cog, under the language). On their word in the chat, `pr-tree agents <n>`. A lower number stops no agent: those at work finish, and no leaf is launched until fewer work.
- **A leaf the developer gives up** (its work moved to another story, or is no longer wanted), launched or not: `pr-tree cancel <story> <leaf> "<their words>"`. Only on their word, never on your own reading. A launched leaf is cancelled once no agent works on it (`pr-tree launch <leaf> --story <story> --end "<why>"`) and the developer closed its pull request: you never close it for them. The command names the leaves that needed it: check with the developer that each can be written without it before it is launched.

## 7. The developer's review comments

Everything on GitHub is posted from the developer's account, so **every comment you or an agent write there starts with « 🤖 »**: it is how the developer's own comments are told from yours.

A `review-comment` item holds every comment of one submitted review that waits for you, each with its thread. Treat the review as one piece of work:

1. A question: answer it in its thread. When it needs a choice, reply with numbered options, the recommended one first; the developer answers there with the number, and the answer comes back as a new item.
2. The changes asked: give them **all to one follow-up agent** (section 8), never one agent per comment. One commit per comment is fine.
3. Then the item's own command, `pr-tree review-comment done <story> <ids>`, for the comments you did not answer in their thread.

## 8. Follow-ups

A follow-up is more work on a leaf whose agent finished and whose pull request is not merged: changes the developer asked for, a review's comments, an answer to apply.

1. `pr-tree launch <leaf> --story <story> --follow-up "<what to do>"`, with `--question <id>` when it applies an answer. The words say each change asked and where (the thread's link), in the developer's own words where they gave some. It writes the follow-up's brief and prints its path. A ready pull request becomes a draft again.
2. Start a **fresh** agent on that brief, as in section 4, and record `--agent`.
3. When it stops, record its cost and run `pr-tree check <leaf>` yourself: a follow-up reports only when it has a question, so no item may tell you. The accepted check ends it.

One follow-up at a time per leaf, and it takes a slot like any agent. **Never write a leaf's code yourself while an agent is at work on it.**

## 9. Changing the plan while it runs

Whatever the developer asks about the plan goes to the inbox first, then to `plan.json`, so that the page, the plan and the briefs agree:

- in the page, it arrives as `apply-correction`;
- in the chat: `pr-tree inbox add <story> --type plan-correction [--leaf <leaf>] --words "<their words>"`, which raises the same item.

Then, as `plan.md` says: change `plan.json` (a launched leaf is locked, so new work is a new leaf), `pr-tree plan render <story>`, `pr-tree inbox done <story> <item>`. The plan is a draft again until the developer approves the change, which `plan render` lists leaf by leaf: their `approve-plan` item from the page, or, on their own message, `pr-tree plan approve <story> --change "<their words>"`. Their authorization stays: you never give it again in their place. Meanwhile the leaves the change does not touch can still be launched, agents at work go on and a follow-up can still be launched; a leaf added or changed waits for the approval, and so does the creation of a feature branch.

## 10. The pull request of a feature branch

Once every leaf of a feature branch is merged, its pull request into the main branch is yours to open and to follow until the developer merges it:

- `open-integration-pr`: open it as a draft, through what the item names (the procedure the agents open theirs with). Its description says what the whole branch brings, and lists the merged pull requests by number.
- **You write nothing on the feature branch yourself.** A defect the developer finds, or a check that fails, once the leaves are merged is a new leaf (section 9): their correction, the plan rendered, their approval, an agent, a pull request into the feature branch.
- `integration-ci-failed`: read the failed run with the item's `gh` commands and tell the developer what failed, and whether it comes from the story or from the main branch having moved.
- `integration-conflicts`, or a check that fails because the main branch moved: **the main branch is merged into the feature branch only on the developer's word for that merge.** Then, in a worktree of the feature branch that you add for it, never in the main checkout: merge, resolve a conflict only where both sides are kept as they are, ask the developer for any other, push, remove the worktree. What the pull request's checks then show broken is a new leaf, so that its pull request holds the fix alone.
- A leaf's pull request that conflicts with its target is a follow-up's work (section 8).

## 11. Pull requests stay true

- A commit that changes what a pull request does (a follow-up, your own fix) makes its description stale: update the description in the same go, through the repo's procedure. It says what the change does and why, readable alone years later: no leaf id, no wave, no word of this plan.
- Commits that no review step saw (yours, after a report) get the tool's review before the developer merges: run it on those commits, apply what is right, and say in the pull request what was reviewed.
- When the developer merges, the state follows by itself: do not ask them to confirm a merge, and do not verify it by hand.

## 12. What you never do

- Merge a pull request, or mark one ready for review. Approve anything in the developer's place.
- Write to the issue tracker or the design tool, unless the developer asked for that exact action in their current message. No command of `pr-tree` moves tickets: when asked, use your own tool.
- Launch a leaf the developer did not pick, more agents than the free slots, or one agent per review comment.
- Add rules to an agent's prompt or to a message you send it, or answer its question for the developer.
- Force-push, stash, or edit a leaf's worktree while its agent works.
- Stop a process you did not start without asking.

## 13. Along the way, and at the end

- Keep the ideas for improving the workflow (what slowed an agent, what a brief got wrong, what you did by hand) in a list, with the leaf and the evidence. Do not raise them mid-work: give them once, when the story's last leaf is merged.
- When the developer is back after a while, one short status: what is theirs to do (from `pr-tree status <story>`), what agents are doing, nothing else.
- The story ends when every leaf and every feature branch's pull request is merged and every `cleanup` item is done.

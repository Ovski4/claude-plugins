// @ts-check
// pr-tree launch --replace-agent, run as a process on a story whose leaf has an agent
// recorded at work.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { readLaunches } from "../scripts/lib/launches.mjs"
import { createRepoWithLeafReadyForItsPullRequest } from "./support/reportedLeaf.mjs"

test("a fresh agent goes on with a leaf whose agent stopped: the stopped launch is ended, the new one keeps its slot, worktree and branch, and its brief names the brief of the work and where the leaf stands", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  const planFolder = path.join(repo.root, ".pr-tree/local/plans/NC-1499")
  const worktree = path.join(path.dirname(repo.root), "NC-1499-day-timeline")
  /** @param {string[]} words what follows "pr-tree launch" */
  const launch = (...words) => repo.runPrTree("", "launch", ...words)
  const cannot = "cannot be replaced now:\n"

  assert.equal(
    launch("4.1", "--replace-agent", "Stopped for the night.").errorOutput,
    `The agent of the leaf 4.1 of NC-1499 ${cannot}- the leaf was never launched: pr-tree launch 4.1 starts it\n`,
  )
  assert.equal(
    launch("4.2", "--replace-agent", " ").errorOutput,
    `The agent of the leaf 4.2 of NC-1499 ${cannot}- why its agent stopped is empty\n`,
  )
  assert.equal(
    launch("4.2", "--replace-agent", "Dead.", "--end", "Dead.").errorOutput,
    "A stopped agent is replaced by a command of its own: --replace-agent goes without --follow-up, --question, --end, --agent and --usage.\n",
  )
  fs.renameSync(worktree, `${worktree}-moved`)
  assert.equal(
    launch("4.2", "--replace-agent", "Stopped for the night.").errorOutput,
    `The agent of the leaf 4.2 of NC-1499 ${cannot}- its worktree is gone: ${worktree}\n`,
  )
  fs.renameSync(`${worktree}-moved`, worktree)
  assert.equal(readLaunches(planFolder).length, 1)

  repo.runPrTree(
    "",
    "decide",
    "NC-1499",
    "4.2",
    "The timeline shows twelve hours.",
  )
  // The stopped agent held the slot 1: its replacement keeps it.
  const briefFile = path.join(planFolder, "leaves/4.2/replacement-1.md")
  assert.deepEqual(launch("4.2", "--replace-agent", "Stopped for the night."), {
    exitCode: 0,
    output: `The launch of the leaf 4.2 whose agent stopped is ended: « Stopped for the night. ».\nA new launch goes on with its work in slot 1, in its worktree ${worktree}.\nIts brief: ${briefFile}\nNext: start a fresh agent now, in that worktree, with this brief as its only context.\n`,
    errorOutput: "",
  })
  const [stoppedLaunch, replacement] = readLaunches(planFolder)
  assert.equal(
    stoppedLaunch.ended?.reason,
    "its agent stopped and was replaced: Stopped for the night.",
  )
  const { ended: _ended, ...launchAsRecorded } = stoppedLaunch
  assert.deepEqual(
    { ...replacement, at: undefined, briefHash: undefined },
    {
      ...launchAsRecorded,
      at: undefined,
      briefHash: undefined,
      replacesLaunchAt: stoppedLaunch.at,
    },
  )
  const firstBriefFile = path.join(planFolder, "briefs/4.2.md")
  const brief = fs.readFileSync(briefFile, "utf8")
  assert.ok(
    brief.startsWith(
      `You go on with the leaf 4.2 « Compact day timeline » of the story NC-1499, in place of an agent that stopped before it finished: « Stopped for the night. ». Its pull request: none yet.\n\n## What to do\n\nThe work is the one of the brief that agent received: \`${firstBriefFile}\`. Read it whole first: its rules, its steps and what it says the developer authorized hold for you.\n\nThen read what the agent left, before you write anything:\n\n- \`git status\`: a change that is not committed is work the agent had in hand. Read it, keep what holds and commit it as the brief asks; discard nothing you did not read.\n- \`git log feature/NC-1520..HEAD\`: the leaf's commits so far.\n\nGo on from there: finish each step of that brief that is not done, and do again nothing that is.\n\n## The leaf's steps, as pr-tree reads them now\n\nThe leaf's whole checklist: the steps that brief gives its agent are yours, the others are the orchestrator's and the developer's.\n\n- `,
    ),
    brief,
  )
  assert.match(brief, /^- \[.\] \d+\. Checks \(checks\): /m)
  assert.match(
    brief,
    /\n## Decided since the leaf's first brief, don't reopen\n\n[^\n]+\n\n- [^\n]*The timeline shows twelve hours\.[^\n]*\n\n## Where\n\n- Worktree: `[^`]+NC-1499-day-timeline`, branch `NC-1520-day-timeline`\. Work ONLY there\.\n- You are the agent of slot 1\.\n/,
  )
  // The leaf has an agent at work again, counted from the new launch.
  const readLeafOfStatus = () =>
    JSON.parse(repo.runPrTree("", "status", "NC-1499", "--json").output)
      .groups[0].leaves[1]
  assert.deepEqual(
    [readLeafOfStatus().launch.live, readLeafOfStatus().launch.slot],
    [true, 1],
  )

  // An agent that replaced one and stops in its turn: the work is still the one of the
  // first brief.
  launch("4.2", "--replace-agent", "Gone with a restart of the session.")
  assert.match(
    fs.readFileSync(
      path.join(planFolder, "leaves/4.2/replacement-2.md"),
      "utf8",
    ),
    new RegExp(
      `brief that agent received: \`${firstBriefFile.replaceAll(".", "\\.")}\`\\.`,
    ),
  )

  // Once the leaf's agent reported, nobody is at work on it: a follow-up takes it up.
  openPullRequestAndReport()
  assert.equal(
    launch("4.2", "--replace-agent", "Stopped for the night.").errorOutput,
    `The agent of the leaf 4.2 of NC-1499 ${cannot}- no agent is recorded at work on the leaf: a leaf whose agent finished is taken up by a follow-up (--follow-up)\n`,
  )
  // The agent of a follow-up that stopped is replaced on the follow-up's work, and the
  // leaf's pull request is named.
  launch("4.2", "--follow-up", "Rename the prop.")
  launch("4.2", "--replace-agent", "Dead.")
  const replacementOfFollowUp =
    /** @type {import("../scripts/lib/launches.mjs").Launch} */ (
      readLaunches(planFolder).at(-1)
    )
  assert.equal(replacementOfFollowUp.kind, "follow-up")
  const briefOfFollowUpReplacement = fs.readFileSync(
    path.join(planFolder, "leaves/4.2/replacement-4.md"),
    "utf8",
  )
  assert.ok(
    briefOfFollowUpReplacement.includes(
      `« Dead. ». Its pull request: https://github.com/example-org/navixis/pull/2105.\n`,
    ),
    briefOfFollowUpReplacement,
  )
  assert.ok(
    briefOfFollowUpReplacement.includes(
      `brief that agent received: \`${path.join(planFolder, "leaves/4.2/follow-up-3.md")}\`.`,
    ),
    briefOfFollowUpReplacement,
  )
})

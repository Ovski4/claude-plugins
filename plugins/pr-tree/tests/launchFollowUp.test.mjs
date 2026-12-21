// @ts-check
// pr-tree launch --follow-up, run as a process on a story taken to its agent's report
// with the real commands.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { readLaunches } from "../scripts/lib/launches.mjs"
import {
  buildReadyEvent,
  readGithubCalls,
  writeGithubAnswers,
} from "./support/githubFixtures.mjs"
import { openPullRequestOfLaunchedLeaf } from "./support/launchedLeaf.mjs"
import {
  createRepoWithLeafReadyForItsPullRequest,
  PULL_REQUEST_BODY,
} from "./support/reportedLeaf.mjs"

test("a follow-up takes up a reported leaf in its worktree, with a short brief that ends with the checks, and makes its ready PR a draft again; the orchestrator's check of its work ends it", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  const planFolder = path.join(repo.root, ".pr-tree/local/plans/NC-1499")
  const worktree = path.join(path.dirname(repo.root), "NC-1499-day-timeline")
  /** @param {string} leafId */
  const takeUp = (leafId) =>
    repo.runPrTree("", "launch", leafId, "--follow-up", "Rename the prop.")
  const cannot = "The leaf 4.2 of NC-1499 cannot be taken up now:\n"
  assert.equal(
    takeUp("4.2").errorOutput,
    `${cannot}- its agent is still at work: a follow-up waits for its launch to end, by its agent's report, by the orchestrator's check of a follow-up's work (pr-tree check), or by pr-tree launch --end\n`,
  )
  assert.equal(
    takeUp("4.1").errorOutput,
    "The leaf 4.1 of NC-1499 cannot be taken up now:\n- it was never launched: a follow-up takes up a leaf whose agent finished\n",
  )

  openPullRequestAndReport()
  assert.equal(
    repo.runPrTree("", "launch", "4.2", "--follow-up", " ").errorOutput,
    `${cannot}- what the follow-up is for is empty\n`,
  )
  fs.renameSync(worktree, `${worktree}-moved`)
  assert.equal(
    takeUp("4.2").errorOutput,
    `${cannot}- its worktree is gone: ${worktree}\n`,
  )
  fs.renameSync(`${worktree}-moved`, worktree)

  // The developer marked the PR ready: a GitHub that refuses to make it a draft again
  // launches nothing.
  const readyPullRequest = {
    body: PULL_REQUEST_BODY,
    isDraft: false,
    events: [buildReadyEvent("2026-11-27T10:12:29Z")],
  }
  openPullRequestOfLaunchedLeaf(repo, readyPullRequest)
  repo.runPrTree("", "status", "NC-1499")
  writeGithubAnswers(repo, { failure: "gh: not logged in" })
  assert.deepEqual(takeUp("4.2"), {
    exitCode: 2,
    output: "",
    errorOutput:
      "The pull request #2105 could not be made a draft again: gh: not logged in. Nothing was launched: run the command again.\n",
  })
  assert.equal(readLaunches(planFolder).length, 1)

  openPullRequestOfLaunchedLeaf(repo, readyPullRequest)
  const briefFile = path.join(planFolder, "leaves/4.2/follow-up-1.md")
  assert.deepEqual(takeUp("4.2"), {
    exitCode: 0,
    output: `The leaf 4.2 is taken up in slot 0, in its worktree ${worktree}.\nIts pull request #2105 is a draft again: its review is asked again once the follow-up's work is checked.\nIts brief: ${briefFile}\nNext: start a fresh agent now, in that worktree, with this brief as its only context.\n`,
    errorOutput: "",
  })
  assert.ok(readGithubCalls(repo).includes("pr ready"))
  assert.match(
    fs.readFileSync(briefFile, "utf8"),
    /^You take up the leaf 4\.2 « Compact day timeline » of the story NC-1499, whose agent finished\. Its pull request: https:\/\/github\.com\/example-org\/navixis\/pull\/2105\.\n\n## What to do\n\nRename the prop\.\n/,
  )
  assert.match(
    fs.readFileSync(briefFile, "utf8"),
    /^- You are the agent of slot 0\.$/m,
  )
  // Whatever the follow-up is for, its last step runs the leaf's checks.
  assert.match(
    fs.readFileSync(briefFile, "utf8"),
    /\n## Steps\n\n1\. One commit per change, then push\.\n2\. Review of your own commits only: `pr-tree step review start`, then `\/code-review medium` from inside the worktree, with the diff from `\w{7,40}` \(where the leaf's last review ended\) to your last commit as explicit target\. [^\n]+ its `target\.base` being `\w{7,40}`, and register it: `pr-tree findings review <file>` adds them to the leaf's earlier ones\.\n3\. Reply in the PR threads you settle, each reply starting with « 🤖 », and resolve them\.\n4\. Only when a question is left for the developer: write a report that asks it, with a title of a few words that names what is to decide, and register it with `pr-tree report <file>`\. A question shows what it is about, for the developer to decide from the page: at least one image of the screen as it is today [^\n]+ then undo the trial: none of it stays in your commits\.\n5\. Checks, last, on your last commit: `pr-tree run checks`, then `pr-tree gate`\. A commit made afterwards asks for them again\.\n$/,
  )
  const [firstRun, followUp] = readLaunches(planFolder)
  assert.deepEqual(
    { ...followUp, at: undefined, briefHash: undefined },
    {
      ...firstRun,
      at: undefined,
      briefHash: undefined,
      slot: 0,
      kind: "follow-up",
    },
  )
  // An agent works on the leaf again, and its PR waits for a review again.
  const readLeafOfStatus = () =>
    JSON.parse(repo.runPrTree("", "status", "NC-1499", "--json").output)
      .groups[0].leaves[1]
  const leaf = readLeafOfStatus()
  assert.deepEqual(
    [leaf.launch.live, leaf.pr.isDraft, leaf.status],
    [true, true, "running"],
  )

  // The follow-up's agent pushed its commit and wrote no report: the orchestrator's
  // check of the pull request at that commit ends the launch.
  /** @param {string[]} words what follows "pr-tree check 4.2" */
  const check = (...words) => {
    const { exitCode, output, errorOutput } = repo.runPrTree(
      "",
      "check",
      "4.2",
      ...words,
    )
    return `${exitCode} ${output}${errorOutput}`
  }
  repo.write(
    path.join(worktree, "services/frontend/src/dayTimeline.tsx"),
    "export const hoursShown = 12\n",
  )
  const followUpCommit = repo.commitAll(
    worktree,
    "refactor(frontend): rename the prop | NC-1520",
  )
  openPullRequestOfLaunchedLeaf(repo, { body: PULL_REQUEST_BODY })
  const checkFile = path.join(path.dirname(repo.root), "check.json")
  repo.write(checkFile, {
    head: followUpCommit,
    riskyDiffsRead: ["services/frontend/src/dayTimeline.tsx"],
    drawingDepartures: "none",
  })
  assert.deepEqual(
    [
      check("--usage", "tokens=81717,seconds=135"),
      check("--file", checkFile, "--usage", "a lot"),
    ],
    [
      "2 --usage goes with --file: what the leaf's agent cost is noted when its check is registered.\n",
      '2 "a lot" is not what an agent cost: give names and whole numbers, as tokens=120302,seconds=346.\n',
    ],
  )
  assert.equal(readLeafOfStatus().launch.live, true)
  assert.equal(
    check("--file", checkFile, "--usage", "tokens=81717,seconds=135"),
    `0 Check accepted for the leaf 4.2, at ${followUpCommit}. A commit that reaches its pull request asks for a new check.\nThe launch of the leaf 4.2 is ended: follow-up checked at ${followUpCommit.slice(0, 7)}. Its slot is free; the leaf keeps what its agent recorded.\nThe agent of the leaf 4.2 cost 81717 tokens, 135 seconds.\n`,
  )
  const endedFollowUp = readLaunches(planFolder).at(-1)
  assert.deepEqual(
    [endedFollowUp?.kind, endedFollowUp?.ended?.reason, endedFollowUp?.usage],
    [
      "follow-up",
      `follow-up checked at ${followUpCommit.slice(0, 7)}`,
      { tokens: 81717, seconds: 135 },
    ],
  )
  // No agent is at work any more: the pull request is the developer's to review.
  assert.deepEqual(
    [readLeafOfStatus().launch.live, readLeafOfStatus().status],
    [false, "to-review"],
  )
  // A check registered again, no follow-up at work: it ends nothing, and still notes
  // what the last agent cost.
  assert.equal(
    check("--file", checkFile, "--usage", "seconds=140"),
    `0 Check accepted for the leaf 4.2, at ${followUpCommit}. A commit that reaches its pull request asks for a new check.\nThe agent of the leaf 4.2 cost 140 seconds.\n`,
  )
  assert.deepEqual(readLaunches(planFolder).at(-1)?.usage, {
    tokens: 81717,
    seconds: 140,
  })

  // A follow-up ended, then a PR left a draft and one merged. In a repo that turned the
  // review step off meanwhile, the next follow-up has no review of its own commits.
  const settingsFile = path.join(repo.root, ".pr-tree/settings.json")
  repo.write(settingsFile, {
    ...JSON.parse(fs.readFileSync(settingsFile, "utf8")),
    steps: { review: { enabled: false } },
  })
  // What the developer decided for the leaf since its first agent was started is in
  // no brief yet: each follow-up launched from then on carries it.
  repo.runPrTree("", "decide", "NC-1499", "4.2", "No animation on the bars.")
  assert.match(
    takeUp("4.2").output,
    /^The leaf 4\.2 is taken up in slot 0, in its worktree .*\nIts brief: .*follow-up-2\.md\n/,
  )
  assert.match(
    fs.readFileSync(path.join(planFolder, "leaves/4.2/follow-up-2.md"), "utf8"),
    /\n## What to do\n\nRename the prop\.\n\n## Decided since the leaf's first brief, don't reopen\n\nThe developer decided this for the leaf after its first agent was started: the first brief does not have it, and it holds for you\.\n\n- No animation on the bars\. \(decided by the developer on \d{4}-\d\d-\d\d\)\n\n## Where\n/,
  )
  assert.doesNotMatch(fs.readFileSync(briefFile, "utf8"), /## Decided since/)
  assert.match(
    fs.readFileSync(path.join(planFolder, "leaves/4.2/follow-up-2.md"), "utf8"),
    /\n## Steps\n\n1\. One commit per change, then push\.\n2\. Reply in the PR threads you settle, /,
  )
  repo.runPrTree("", "launch", "4.2", "--end", "resumed by hand")
  openPullRequestOfLaunchedLeaf(repo, {
    ...readyPullRequest,
    state: "MERGED",
    mergedAt: "2026-11-27T11:00:00Z",
  })
  assert.equal(
    takeUp("4.2").errorOutput,
    `${cannot}- its pull request is merged: what is left goes to another leaf\n`,
  )
})

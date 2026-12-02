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

test("a follow-up takes up a reported leaf in its worktree, with a short brief, and makes its ready PR a draft again", (testContext) => {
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
    `${cannot}- its agent is still at work: a follow-up waits for its report, or for its launch to be ended\n`,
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
    output: `The leaf 4.2 is taken up in slot 0, in its worktree ${worktree}.\nIts pull request #2105 is a draft again: its review is asked again once the follow-up reports.\nIts brief: ${briefFile}\nNext: start an agent now, in that worktree, with this brief as its only context; or resume the leaf's own agent with it, when the tool can.\n`,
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
  const leaf = JSON.parse(
    repo.runPrTree("", "status", "NC-1499", "--json").output,
  ).groups[0].leaves[1]
  assert.deepEqual(
    [leaf.launch.live, leaf.pr.isDraft, leaf.status],
    [true, true, "running"],
  )

  // A follow-up ended, then a PR left a draft and one merged.
  repo.runPrTree("", "launch", "4.2", "--end", "resumed by hand")
  assert.match(
    takeUp("4.2").output,
    /^The leaf 4\.2 is taken up in slot 0, in its worktree .*\nIts brief: .*follow-up-2\.md\n/,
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

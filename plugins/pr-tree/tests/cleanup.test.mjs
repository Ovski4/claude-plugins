// @ts-check
// pr-tree cleanup run as a process on a story taken to its agent's report: what it
// refuses, what it removes from the clone, and what the orchestrator's queue says of it.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { writeGithubAnswers } from "./support/githubFixtures.mjs"
import {
  LEAF_BRANCH,
  openPullRequestOfLaunchedLeaf,
} from "./support/launchedLeaf.mjs"
import { createRepoWithLeafReadyForItsPullRequest } from "./support/reportedLeaf.mjs"

test("cleanup refuses a leaf that is not merged or whose worktree holds work, then removes its worktree and its branch", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  const worktree = fs.realpathSync(
    path.join(path.dirname(repo.root), "NC-1499-day-timeline"),
  )
  /**
   * @param {string} folder where the command is run from
   * @param {string[]} words what follows "pr-tree cleanup"
   */
  const cleanupFrom = (folder, ...words) => {
    const { exitCode, output, errorOutput } = repo.runPrTree(
      folder,
      "cleanup",
      ...words,
    )
    return `${exitCode} ${output}${errorOutput}`.replaceAll(
      worktree,
      "<worktree>",
    )
  }
  /** @returns {string[]} the types of the orchestrator's queue */
  const listQueueTypes = () =>
    JSON.parse(
      repo.runPrTree("", "status", "NC-1499", "--json").output,
    ).orchestratorQueue.map((/** @type {{ type: string }} */ item) => item.type)
  const hasBranch = () =>
    repo.git("", "branch", "--list", LEAF_BRANCH).includes(LEAF_BRANCH)
  const REFUSED = "2 The leaf 4.2 of NC-1499 cannot be cleaned up now:\n"

  assert.equal(
    cleanupFrom("", "4.1"),
    "2 The leaf 4.1 of NC-1499 cannot be cleaned up now:\n- it was never launched\n",
  )
  assert.equal(
    cleanupFrom("", "4.2"),
    `${REFUSED}- its branch has no pull request\n`,
  )
  openPullRequestAndReport()
  assert.equal(
    cleanupFrom("", "4.2"),
    `${REFUSED}- its pull request #2105 is not merged\n`,
  )
  writeGithubAnswers(repo, { failure: "gh: not logged in" })
  assert.equal(
    cleanupFrom("", "4.2"),
    "2 GitHub could not be read, so nothing says the leaf's pull request is merged: gh: not logged in. Run the command again.\n",
  )

  openPullRequestOfLaunchedLeaf(repo, {
    state: "MERGED",
    mergedAt: "2026-11-27T09:30:00Z",
  })
  const trackedFile = path.join(
    worktree,
    "services/frontend/src/dayTimeline.tsx",
  )
  const committedText = fs.readFileSync(trackedFile, "utf8")
  fs.writeFileSync(trackedFile, "export const hours = 6\n")
  fs.writeFileSync(path.join(worktree, "notes.md"), "to keep\n")
  assert.equal(
    cleanupFrom(worktree, "4.2"),
    `${REFUSED}- its worktree <worktree> holds changes that are not committed\n- its worktree <worktree> holds files Git does not track: notes.md\n- the command is run from the worktree to remove: run it from the main checkout\n`,
  )
  fs.writeFileSync(trackedFile, committedText)
  fs.rmSync(path.join(worktree, "notes.md"))

  // A commit the merged pull request does not hold, and the branch checked out in the
  // main checkout.
  const mergedHead = repo.git("", "rev-parse", LEAF_BRANCH)
  fs.writeFileSync(trackedFile, "export const hours = 8\n")
  const laterHead = repo.commitAll(worktree, "fix: after the merge")
  assert.equal(
    cleanupFrom("", "4.2"),
    `${REFUSED}- its branch ${LEAF_BRANCH} is at ${laterHead}, which the merged pull request #2105 (at ${mergedHead}) does not hold: push or drop these commits first\n`,
  )
  repo.git(worktree, "reset", "--quiet", "--hard", mergedHead)
  repo.git(worktree, "checkout", "--quiet", "--detach")
  repo.git("", "checkout", "--quiet", LEAF_BRANCH)
  assert.equal(
    cleanupFrom("", "4.2"),
    `${REFUSED}- its branch ${LEAF_BRANCH} is checked out in the main checkout: check out another branch there\n`,
  )
  repo.git("", "checkout", "--quiet", "main")
  repo.git(worktree, "checkout", "--quiet", LEAF_BRANCH)

  assert.equal(listQueueTypes().includes("cleanup"), true)
  assert.equal(
    cleanupFrom("", "4.2"),
    `0 Removed from this clone, for the leaf 4.2: the worktree <worktree> and the branch ${LEAF_BRANCH}. Its folder in the plan is kept.\nRemoved with the worktree, ignored by Git: setup.log.\n`,
  )
  assert.deepEqual(
    [
      fs.existsSync(worktree),
      hasBranch(),
      listQueueTypes().includes("cleanup"),
    ],
    [false, false, false],
  )
  assert.equal(
    cleanupFrom("", "4.2"),
    "0 Nothing to clean up: this clone has neither the worktree nor the branch of the leaf 4.2.\n",
  )

  // What a clean-up done half by hand leaves: the branch alone, then the worktree alone.
  repo.git("", "branch", LEAF_BRANCH, "main")
  assert.equal(
    cleanupFrom("", "4.2"),
    `0 Removed from this clone, for the leaf 4.2: the branch ${LEAF_BRANCH}. Its folder in the plan is kept.\n`,
  )
  repo.git("", "worktree", "add", "--quiet", "--detach", worktree, "main")
  assert.equal(
    cleanupFrom("", "4.2"),
    "0 Removed from this clone, for the leaf 4.2: the worktree <worktree>. Its folder in the plan is kept.\n",
  )
  assert.deepEqual([fs.existsSync(worktree), hasBranch()], [false, false])
})

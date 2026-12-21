// @ts-check
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { readLeafCancellations } from "../scripts/lib/cancelledLeaves.mjs"
import {
  createRepoWithLaunchedLeaf,
  openPullRequestOfLaunchedLeaf,
} from "./support/launchedLeaf.mjs"
import { buildLeaf } from "./support/planFixtures.mjs"
import { ISO_TIME } from "./support/temporaryRepo.mjs"

test("cancel records that the developer gave a leaf up, launched or not, and the plan is unchanged; another leaf may then write its files", (testContext) => {
  const { repo, planFolder } = createRepoWithLaunchedLeaf(testContext)
  const planFile = path.join(planFolder, "plan.json")
  const planBefore = fs.readFileSync(planFile, "utf8")
  /** @param {string} leafId @param {string} reason */
  const cancel = (leafId, reason) =>
    repo.runPrTree("", "cancel", "NC-1499", leafId, reason)
  /** @param {string} leafId @param {string} reason */
  const refuse = (leafId, reason) => {
    const { exitCode, errorOutput } = cancel(leafId, reason)
    return `${exitCode} ${errorOutput}`
  }

  assert.equal(
    refuse("9.9", " "),
    "2 The leaf 9.9 of NC-1499 is not cancelled:\n- the plan has no such leaf\n- the reason it is cancelled for is empty\n",
  )
  // A leaf no agent was started on.
  assert.deepEqual(cancel("4.1", " No longer wanted. "), {
    exitCode: 0,
    output:
      "The leaf 4.1 is cancelled, in the developer's words: « No longer wanted. » It stays in the plan, and the plan is unchanged.\nThese leaves need it and no longer wait for it: 4.2. Check with the developer that each can be written without it.\n",
    errorOutput: "",
  })
  assert.equal(
    refuse("4.1", "Again."),
    "2 The leaf 4.1 of NC-1499 is not cancelled:\n- it is cancelled already: « No longer wanted. »\n",
  )

  // A launched leaf: no agent at work, and no pull request left to merge.
  const notCancelled = "2 The leaf 4.2 of NC-1499 is not cancelled:\n"
  assert.equal(
    refuse("4.2", "Covered by NC-1672."),
    `${notCancelled}- an agent is at work on it: end its launch first (pr-tree launch 4.2 --story NC-1499 --end "<why>")\n`,
  )
  repo.runPrTree("", "launch", "4.2", "--end", "the leaf is given up")
  /** @param {Parameters<typeof openPullRequestOfLaunchedLeaf>[1]} changes */
  const answerPullRequest = (changes) => {
    openPullRequestOfLaunchedLeaf(repo, changes)
    fs.rmSync(path.join(planFolder, "github.json"), { force: true })
  }
  answerPullRequest({})
  assert.equal(
    refuse("4.2", "Covered by NC-1672."),
    `${notCancelled}- its pull request #2105 is open: the developer closes it first\n`,
  )
  answerPullRequest({
    isDraft: false,
    state: "MERGED",
    mergedAt: "2026-11-27T11:00:00Z",
  })
  assert.equal(
    refuse("4.2", "Covered by NC-1672."),
    `${notCancelled}- its pull request #2105 is merged\n`,
  )
  answerPullRequest({ state: "CLOSED" })
  assert.equal(
    cancel("4.2", "Covered by NC-1672.").output,
    "The leaf 4.2 is cancelled, in the developer's words: « Covered by NC-1672. » It stays in the plan, and the plan is unchanged.\nWhat its agent wrote stays on the branch NC-1520-day-timeline. A leaf that takes its work up names that branch as its sourceToCopy, with what to leave out of it.\n",
  )

  const cancellations = readLeafCancellations(planFolder)
  assert.deepEqual(
    cancellations.map(({ leaf, reason }) => [leaf, reason]),
    [
      ["4.1", "No longer wanted."],
      ["4.2", "Covered by NC-1672."],
    ],
  )
  assert.match(cancellations[0].at, ISO_TIME)
  assert.equal(fs.readFileSync(planFile, "utf8"), planBefore)

  // A cancelled leaf is not launched, and the status shows it with its reason alone.
  const launchOfCancelledLeaf = repo.runPrTree("", "launch", "4.1")
  assert.match(
    launchOfCancelledLeaf.errorOutput,
    /- the developer gave it up: « No longer wanted\. »\n/,
  )
  const statusLines = repo.runPrTree("", "status", "NC-1499").output.split("\n")
  assert.match(statusLines[1], /^2 leaves: 0 merged, 2 cancelled, /)
  assert.deepEqual(
    statusLines.filter((line) => line.includes("cancelled, in the")).length,
    2,
  )
  assert.deepEqual(
    statusLines.filter(
      (line) => /^ {2}(\[|-)/.test(line) && /\(code\)/.test(line),
    ),
    [],
  )

  // Another leaf may write, in the same wave, the file of a leaf the developer gave up.
  const plan = JSON.parse(planBefore)
  repo.write(planFile, {
    ...plan,
    leaves: [
      ...plan.leaves,
      buildLeaf({
        id: "4.3",
        slug: "day-timeline-again",
        owns: [plan.leaves[1].owns[0]],
        specs: undefined,
      }),
    ],
  })
  const sameFileInSameWave =
    /- F2 \(4\.2, 4\.3\): services\/frontend\/src\/dayTimeline\.tsx is owned by the leaves 4\.2 and 4\.3, which are both in the wave 2/
  const renderPlan = () =>
    repo.runPrTree("", "plan", "render", "NC-1499").errorOutput
  assert.doesNotMatch(renderPlan(), sameFileInSameWave)
  fs.rmSync(path.join(planFolder, "cancelled-leaves.jsonl"))
  assert.match(renderPlan(), sameFileInSameWave)
})

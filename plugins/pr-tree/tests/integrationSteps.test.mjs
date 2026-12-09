// @ts-check
// The checklist of a feature branch: pushed, its leaves merged, its pull request to the
// main branch, that pull request's checks, its merge.
import assert from "node:assert/strict"
import { test } from "node:test"
import { computeIntegrationSteps } from "../scripts/lib/integrationSteps.mjs"
import { buildCheckRun, buildPrFacts } from "./support/githubFixtures.mjs"

/**
 * @param {Parameters<typeof buildPrFacts>[0] | null} pullRequest null for a branch
 *   without a pull request
 * @param {object} [facts]
 * @param {boolean} [facts.isPushed]
 * @param {number} [facts.mergedLeafCount] of the branch's 3 leaves
 * @returns {string[]} "branch: done", one per step
 */
const listStepStates = (
  pullRequest,
  { isPushed = true, mergedLeafCount = 3 } = {},
) =>
  computeIntegrationSteps({
    featureBranch: {
      isPushed,
      pr: pullRequest
        ? buildPrFacts({ number: 2140, base: "main", ...pullRequest })
        : null,
    },
    mainBranch: "main",
    leaves: { merged: mergedLeafCount, total: 3 },
  }).map((step) => `${step.id}: ${step.state}`)

test("a feature branch waits for its push, its leaves and its pull request, in that order", () => {
  assert.deepEqual(
    computeIntegrationSteps({
      featureBranch: { isPushed: false, pr: null },
      mainBranch: "main",
      leaves: { merged: 1, total: 3 },
    }),
    [
      {
        id: "branch",
        state: "waiting",
        proof: "git",
        level: "observed",
        at: null,
        facts: {},
      },
      {
        id: "leaves-merged",
        state: "waiting",
        proof: "github",
        level: "observed",
        at: null,
        facts: { merged: 1, total: 3 },
      },
      {
        id: "pr",
        state: "waiting",
        proof: "github",
        level: "observed",
        at: null,
        facts: {},
      },
      {
        id: "ci",
        state: "waiting",
        proof: "github",
        level: "observed",
        at: null,
        facts: {},
      },
      {
        id: "merged",
        state: "waiting",
        proof: "github",
        level: "observed",
        at: null,
        facts: {},
      },
    ],
  )
  assert.deepEqual(listStepStates(null), [
    "branch: done",
    "leaves-merged: done",
    "pr: waiting",
    "ci: waiting",
    "merged: waiting",
  ])
})

test("the pull request of a feature branch is the developer's to merge once its leaves are merged and its checks passed", () => {
  const checksRunning = { checks: [buildCheckRun("tests", "")] }
  assert.deepEqual(listStepStates(checksRunning), [
    "branch: done",
    "leaves-merged: done",
    "pr: done",
    "ci: running",
    "merged: waiting",
  ])
  assert.deepEqual(listStepStates({}).slice(3), ["ci: done", "merged: yours"])
  // Opened early, while a leaf is still to merge: not to merge yet.
  assert.deepEqual(listStepStates({}, { mergedLeafCount: 2 }), [
    "branch: done",
    "leaves-merged: waiting",
    "pr: done",
    "ci: done",
    "merged: waiting",
  ])

  // Once merged, the branch may be gone from the remote: its pull request proves it was pushed.
  const merged = computeIntegrationSteps({
    featureBranch: {
      isPushed: false,
      pr: buildPrFacts({
        base: "main",
        state: "MERGED",
        mergedAt: "2026-11-28T09:30:00Z",
      }),
    },
    mainBranch: "main",
    leaves: { merged: 3, total: 3 },
  })
  assert.deepEqual(
    merged.map((step) => step.state),
    ["done", "done", "done", "done", "done"],
  )
  assert.deepEqual(
    [merged[4].at, merged[4].facts],
    ["2026-11-28T09:30:00Z", { mergedAt: "2026-11-28T09:30:00Z" }],
  )
})

test("a pull request of the feature branch that is closed, or goes elsewhere than the main branch, fails its step", () => {
  assert.deepEqual(listStepStates({ state: "CLOSED" }).slice(2), [
    "pr: failed",
    "ci: done",
    "merged: waiting",
  ])
  const intoAnotherBranch = computeIntegrationSteps({
    featureBranch: {
      isPushed: true,
      pr: buildPrFacts({ number: 2140, base: "develop" }),
    },
    mainBranch: "main",
    leaves: { merged: 3, total: 3 },
  })
  assert.deepEqual(intoAnotherBranch[2], {
    id: "pr",
    state: "failed",
    proof: "github",
    level: "observed",
    at: null,
    facts: {
      number: 2140,
      url: "https://github.com/example-org/navixis/pull/2140",
      prState: "open",
      isDraft: true,
      base: "develop",
      mainBranch: "main",
    },
  })
  assert.equal(intoAnotherBranch[4].state, "waiting")
})

// @ts-check
// The one word that says where a leaf stands, and which of the leaves it needs are there.
import assert from "node:assert/strict"
import { test } from "node:test"
import { listLeavesOfState } from "../scripts/lib/computeState.mjs"
import { buildCheckRun } from "./support/githubFixtures.mjs"
import {
  computeStateOfPlan,
  FACTS_OF_LEAF_NEVER_LAUNCHED,
  NC_1435_CHECKS_RUN,
  NC_1435_SETUP_RUN,
} from "./support/leafFactsFixtures.mjs"
import { buildQuestion } from "./support/questionFixtures.mjs"
import {
  buildFactsOfReportedLeaf,
  buildStackedPlan,
  FEATURE_BRANCH,
  MARKED_READY,
} from "./support/stackedStory.mjs"

const NEVER_LAUNCHED = FACTS_OF_LEAF_NEVER_LAUNCHED

/**
 * @param {Record<string, import("../scripts/lib/leafFacts.mjs").LeafFacts>} factsOfLeaves
 *   of the leaves 2, 3 and 4
 * @param {import("../scripts/lib/plan.mjs").Plan} [plan]
 * @returns {string[]} the status of the leaves 2, 3 and 4
 */
const listStatuses = (factsOfLeaves, plan = buildStackedPlan()) =>
  listLeavesOfState(computeStateOfPlan({ plan, factsOfLeaves })).map(
    (leaf) => leaf.status,
  )

test("a leaf never launched is launchable, blocked by what it needs, or only planned while the plan is a draft", () => {
  const nothingLaunched = {
    2: NEVER_LAUNCHED,
    3: NEVER_LAUNCHED,
    4: NEVER_LAUNCHED,
  }
  assert.deepEqual(listStatuses(nothingLaunched), [
    "launchable",
    "blocked",
    "blocked",
  ])
  assert.deepEqual(
    listStatuses(nothingLaunched, buildStackedPlan({ approval: undefined })),
    ["planned", "blocked", "blocked"],
  )
})

test("a leaf the developer gave up is cancelled whatever was done of it: it asks nothing more, and blocks neither the leaves that need it nor the feature branch", () => {
  const factsOfLeaves = {
    2: NEVER_LAUNCHED,
    // Its agent reported and its pull request waits for a review.
    3: buildFactsOfReportedLeaf("3"),
    4: NEVER_LAUNCHED,
  }
  const plan = buildStackedPlan()
  /** @param {import("../scripts/lib/computeState.mjs").State} state */
  const listMovesOnLeaf3 = (state) =>
    state.developerQueue
      .filter(({ node }) => node?.kind === "leaf" && node.id === "3")
      .map(({ type }) => type)
  assert.deepEqual(
    listMovesOnLeaf3(computeStateOfPlan({ plan, factsOfLeaves })),
    ["review"],
  )
  const state = computeStateOfPlan({
    plan,
    factsOfLeaves,
    leafCancellations: [
      {
        leaf: "3",
        reason: "Covered by the story NC-1672.",
        at: "2026-11-27T08:00:00.000Z",
      },
    ],
  })
  assert.deepEqual(
    listLeavesOfState(state).map(({ status, needs, cancellation }) => ({
      status,
      needs,
      cancellation,
    })),
    [
      { status: "launchable", needs: [], cancellation: null },
      {
        status: "cancelled",
        needs: [{ leaf: "2", met: false }],
        cancellation: {
          reason: "Covered by the story NC-1672.",
          at: "2026-11-27T08:00:00.000Z",
        },
      },
      {
        status: "launchable",
        needs: [{ leaf: "3", met: true }],
        cancellation: null,
      },
    ],
  )
  assert.deepEqual(listMovesOnLeaf3(state), [])
  assert.deepEqual(
    [...state.orchestratorQueue, ...state.drift].filter(
      (item) => "leaf" in item && item.leaf === "3",
    ),
    [],
  )
  assert.deepEqual(state.counts, {
    leaves: 3,
    merged: 0,
    cancelled: 1,
    running: 0,
    yours: 0,
  })
  assert.deepEqual(
    state.groups[0].integration?.steps.find(
      (step) => step.id === "leaves-merged",
    )?.facts,
    { merged: 0, total: 2 },
  )
})

test("a leaf goes from running to reported, to review, ready, mergeable and merged; reviewed with a failed CI, it waits for the developer's request for changes", () => {
  const leaf3AtEachMoment = [
    // Its agent is at work.
    buildFactsOfReportedLeaf("3", null, { report: null }),
    // It reported, and GitHub has no pull request of its branch.
    buildFactsOfReportedLeaf("3", null),
    buildFactsOfReportedLeaf("3"),
    // Reviewed, and it still targets the branch of the leaf 2.
    buildFactsOfReportedLeaf("3", MARKED_READY),
    buildFactsOfReportedLeaf("3", { ...MARKED_READY, base: FEATURE_BRANCH }),
    buildFactsOfReportedLeaf("3", { state: "MERGED", base: FEATURE_BRANCH }),
    buildFactsOfReportedLeaf("3", {
      ...MARKED_READY,
      checks: [buildCheckRun("tests", "FAILURE")],
    }),
  ]
  assert.deepEqual(
    leaf3AtEachMoment.map(
      (factsOfLeaf3) =>
        listStatuses({
          2: buildFactsOfReportedLeaf("2", { state: "MERGED" }),
          3: factsOfLeaf3,
          4: NEVER_LAUNCHED,
        })[1],
    ),
    [
      "running",
      "reported",
      "to-review",
      "ready",
      "mergeable",
      "merged",
      "ci-failed",
    ],
  )
})

test("a question for the developer comes before a failed step, which comes before a question for the orchestrator, ready, running and reported; the developer's queue and count agree", () => {
  const ciFailed = { checks: [buildCheckRun("e2e", "FAILURE")] }
  const checksRunFailed = {
    ...NC_1435_CHECKS_RUN,
    commands: [{ ...NC_1435_CHECKS_RUN.commands[0], exitCode: 1 }],
  }
  const leaf2AtEachMoment = [
    // Its CI failed: an open question first, then a question answered.
    buildFactsOfReportedLeaf("2", ciFailed, {
      questions: [buildQuestion("2/1", "open")],
    }),
    buildFactsOfReportedLeaf("2", ciFailed, {
      questions: [buildQuestion("2/1", "answered")],
    }),
    // Reviewed, and it targets the main branch instead of the feature branch.
    buildFactsOfReportedLeaf("2", { ...MARKED_READY, base: "main" }),
    // Its CI failed while its agent is at work, then before the orchestrator's check.
    buildFactsOfReportedLeaf("2", ciFailed, { report: null }),
    buildFactsOfReportedLeaf("2", ciFailed, { check: null }),
    // Its checks failed, and it has no pull request.
    buildFactsOfReportedLeaf("2", null, {
      runs: [NC_1435_SETUP_RUN, checksRunFailed],
    }),
  ]
  assert.deepEqual(
    leaf2AtEachMoment.map((factsOfLeaf2) => {
      const state = computeStateOfPlan({
        plan: buildStackedPlan(),
        factsOfLeaves: {
          2: factsOfLeaf2,
          3: buildFactsOfReportedLeaf("3", null),
          4: buildFactsOfReportedLeaf("4", null),
        },
      })
      return [
        listLeavesOfState(state)[0].status,
        state.developerQueue.map(({ type }) => type).join(", "),
        state.counts.yours,
      ]
    }),
    [
      ["question", "answer", 1],
      ["failed", "", 0],
      ["failed", "", 0],
      ["failed", "", 0],
      ["failed", "", 0],
      ["failed", "", 0],
    ],
  )
})

test("a need is met by a merged leaf, and by the open pull request of the leaf stacked on", () => {
  /** @param {Parameters<typeof buildFactsOfReportedLeaf>[1]} pullRequestOfLeaf2 */
  const describeLeaves3And4 = (pullRequestOfLeaf2) =>
    listLeavesOfState(
      computeStateOfPlan({
        plan: buildStackedPlan(),
        factsOfLeaves: {
          2: buildFactsOfReportedLeaf("2", pullRequestOfLeaf2),
          3: NEVER_LAUNCHED,
          4: NEVER_LAUNCHED,
        },
      }),
    )
      .slice(1)
      .map(({ status, needs, stackedOn }) => ({ status, needs, stackedOn }))
  const leaf4Blocked = {
    status: "blocked",
    needs: [{ leaf: "3", met: false }],
    stackedOn: null,
  }
  assert.deepEqual(describeLeaves3And4(null), [
    { status: "blocked", needs: [{ leaf: "2", met: false }], stackedOn: "2" },
    leaf4Blocked,
  ])
  for (const pullRequestOfLeaf2 of [
    {},
    { state: /** @type {const} */ ("MERGED") },
  ])
    assert.deepEqual(describeLeaves3And4(pullRequestOfLeaf2), [
      {
        status: "launchable",
        needs: [{ leaf: "2", met: true }],
        stackedOn: "2",
      },
      leaf4Blocked,
    ])
})

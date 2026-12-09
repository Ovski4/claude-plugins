// @ts-check
// A pull request the developer reviewed is theirs to merge, unless something is under
// way on it; what holds its merge is told under the developer's queue.
import assert from "node:assert/strict"
import { test } from "node:test"
import { describeState } from "../scripts/lib/statusText.mjs"
import { listEnglishStepLabels } from "../scripts/lib/stepCatalog.mjs"
import { buildCheckRun, buildPrFacts } from "./support/githubFixtures.mjs"
import {
  buildSettings,
  computeStateOfPlan,
  NC_1435_SETUP_RUN,
} from "./support/leafFactsFixtures.mjs"
import { buildLeaf } from "./support/planFixtures.mjs"
import { buildQuestion } from "./support/questionFixtures.mjs"
import {
  buildFactsOfReportedLeaf,
  buildStackedPlan,
  FEATURE_BRANCH,
  MARKED_READY,
} from "./support/stackedStory.mjs"

/** The stacked story with two more leaves, 5 and 6, that need no other leaf. */
function buildPlanOfFiveLeaves() {
  const stackedPlan = buildStackedPlan()
  const [leaf5, leaf6] = [
    { id: "5", slug: "seed-logs", ticket: "NC-1437" },
    { id: "6", slug: "seed-timings", ticket: "NC-1438" },
  ].map((changes) =>
    buildLeaf({ ...stackedPlan.leaves[0], owns: [], ...changes }),
  )
  return buildStackedPlan({ leaves: [...stackedPlan.leaves, leaf5, leaf6] })
}

/**
 * @param {import("../scripts/lib/computeState.mjs").State} state
 * @returns {[string, string, string][]} per leaf, its status and the state of its steps
 *   "developer-review" and "merged"
 */
const listStatusAndLastSteps = (state) =>
  state.groups
    .flatMap((group) => group.leaves)
    .map(({ id, status, steps }) => [
      id,
      status,
      steps
        .filter((step) => ["developer-review", "merged"].includes(step.id))
        .map((step) => step.state)
        .join(", "),
    ])

test("a reviewed pull request is the developer's to merge while steps before the review are not done, and its card lists them; a failed step leaves a review the developer's move", () => {
  const state = computeStateOfPlan({
    plan: buildPlanOfFiveLeaves(),
    factsOfLeaves: {
      // Its checks never ran on its commits, so neither are its code and tests done,
      // and its CI reported no check.
      2: buildFactsOfReportedLeaf(
        "2",
        { ...MARKED_READY, checks: null },
        { runs: [NC_1435_SETUP_RUN] },
      ),
      3: buildFactsOfReportedLeaf("3", null),
      4: buildFactsOfReportedLeaf("4", null),
      // Not reviewed, and its CI failed.
      5: buildFactsOfReportedLeaf("2", {
        number: 2105,
        checks: [buildCheckRun("e2e", "FAILURE")],
      }),
      6: buildFactsOfReportedLeaf("2", null),
    },
  })
  assert.deepEqual(listStatusAndLastSteps(state), [
    ["2", "mergeable", "done, yours"],
    ["3", "reported", "waiting, waiting"],
    ["4", "reported", "waiting, waiting"],
    ["5", "to-review", "yours, waiting"],
    ["6", "reported", "waiting, waiting"],
  ])
  assert.deepEqual(
    state.developerQueue.map(({ type, node, stepsNotDone }) => [
      type,
      node,
      stepsNotDone,
    ]),
    [
      ["merge", { kind: "leaf", id: "2" }, ["code", "checks", "ci"]],
      ["review", { kind: "leaf", id: "5" }, undefined],
    ],
  )
  assert.deepEqual(state.pullRequestsWaitingOnOthers, [])
  assert.equal(state.counts.yours, 2)
  assert.match(
    describeState(state, listEnglishStepLabels({})),
    /\n {2}1\. merge the leaf 2: #2102 \S+; steps not done: Code and tests, Checks, PR checks; /,
  )
})

test("the merge of a reviewed pull request waits for its CI, an answer, the orchestrator's check, the leaves it needs and its new base; each is told under the queue, but a failed CI is the developer's to send back", () => {
  const ciRunningSince = "2026-11-27T09:50:00Z"
  const fiveLeaves = computeStateOfPlan({
    plan: buildPlanOfFiveLeaves(),
    factsOfLeaves: {
      2: {
        ...buildFactsOfReportedLeaf("2"),
        pr: buildPrFacts(
          {
            ...MARKED_READY,
            number: 2102,
            base: FEATURE_BRANCH,
            checks: [buildCheckRun("e2e", "")],
          },
          ciRunningSince,
        ),
      },
      // It needs the leaf 2.
      3: buildFactsOfReportedLeaf("3", MARKED_READY),
      // It needs the leaf 3, and its CI failed: its own CI is the developer's move, who
      // asks for changes.
      4: buildFactsOfReportedLeaf("4", {
        ...MARKED_READY,
        checks: [buildCheckRun("e2e", "FAILURE")],
      }),
      5: buildFactsOfReportedLeaf("2", {
        ...MARKED_READY,
        number: 2105,
        checks: [buildCheckRun("e2e", "CANCELLED")],
      }),
      // Every question answered: the first answer waits since the question was asked.
      6: buildFactsOfReportedLeaf(
        "2",
        { ...MARKED_READY, number: 2106 },
        {
          questions: [
            buildQuestion("6/1", "answered"),
            {
              ...buildQuestion("6/2", "answered"),
              answer: {
                option: 0,
                at: "2026-11-27T08:50:00.000Z",
                via: "page",
                inboxItem: "20261127T085000000Z-00-question-answer-a1b2c3",
              },
            },
          ],
        },
      ),
    },
    factsOfFeatureBranches: {
      [FEATURE_BRANCH]: {
        isPushed: true,
        pr: buildPrFacts({ number: 2140, base: "main" }),
      },
    },
  })
  assert.deepEqual(listStatusAndLastSteps(fiveLeaves), [
    ["2", "ready", "done, waiting"],
    ["3", "ready", "done, waiting"],
    ["4", "ci-failed", "done, waiting"],
    ["5", "ready", "done, waiting"],
    ["6", "question", "done, waiting"],
  ])
  assert.deepEqual(
    fiveLeaves.developerQueue.map(({ type, node, prNumber, since }) => [
      type,
      node,
      prNumber,
      since,
    ]),
    [["ci-failed", { kind: "leaf", id: "4" }, 2104, "2026-11-27T10:00:00Z"]],
  )
  assert.equal(fiveLeaves.counts.yours, 1)
  assert.match(
    describeState(fiveLeaves, listEnglishStepLabels({})),
    /\n {2}1\. ask for changes on the leaf 4: its CI failed on its last commit, it cannot be merged as it is: #2104 https:\/\/\S+\n/,
  )
  assert.deepEqual(
    fiveLeaves.pullRequestsWaitingOnOthers.map(
      ({ prNumber, url, ...wait }) => wait,
    ),
    [
      {
        node: { kind: "leaf", id: "2" },
        reason: "ci-running",
        since: ciRunningSince,
      },
      {
        node: { kind: "leaf", id: "3" },
        reason: "leaf-merge",
        since: null,
        leaves: ["2"],
      },
      { node: { kind: "leaf", id: "5" }, reason: "ci-rerun", since: null },
      {
        node: { kind: "leaf", id: "6" },
        reason: "answer-apply",
        since: "2026-11-27T08:30:00.000Z",
      },
      {
        node: { kind: "integration", branch: FEATURE_BRANCH },
        reason: "leaf-merge",
        since: null,
        leaves: ["2", "3", "4", "5", "6"],
      },
    ],
  )
})

test("a reviewed pull request also waits for the orchestrator's check of its last commit and, once the leaf it is stacked on is merged, for its new base", () => {
  const state = computeStateOfPlan({
    plan: buildStackedPlan(),
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", { ...MARKED_READY, state: "MERGED" }),
      // Its pull request still targets the branch of the leaf 2.
      3: buildFactsOfReportedLeaf("3", MARKED_READY),
      // Marked ready before the orchestrator checked it.
      4: buildFactsOfReportedLeaf("4", MARKED_READY, { check: null }),
    },
  })
  assert.deepEqual(listStatusAndLastSteps(state), [
    ["2", "merged", "done, done"],
    ["3", "ready", "done, waiting"],
    ["4", "ready", "done, waiting"],
  ])
  assert.deepEqual(state.developerQueue, [])
  assert.deepEqual(
    state.pullRequestsWaitingOnOthers.map(({ node, reason, since }) => [
      node.kind === "leaf" && node.id,
      reason,
      since,
    ]),
    [
      ["3", "retarget", null],
      ["4", "orchestrator-check", "2026-11-27T08:30:00.000Z"],
    ],
  )
})

test("once its leaves are merged, the pull request of a feature branch waits for its CI, running or failed; without any check, its status tells it", () => {
  const ciRunningSince = "2026-11-27T09:50:00Z"
  const listWaitOfFeatureBranch = (/** @type {object[] | null} */ checks) =>
    computeStateOfPlan({
      plan: buildStackedPlan(),
      factsOfLeaves: Object.fromEntries(
        /** @type {const} */ (["2", "3", "4"]).map((leafId) => [
          leafId,
          buildFactsOfReportedLeaf(leafId, { state: "MERGED" }),
        ]),
      ),
      factsOfFeatureBranches: {
        [FEATURE_BRANCH]: {
          isPushed: true,
          pr: buildPrFacts(
            { number: 2140, base: "main", checks },
            ciRunningSince,
          ),
        },
      },
    }).pullRequestsWaitingOnOthers.map(({ node, reason, since }) => [
      node,
      reason,
      since,
    ])
  assert.deepEqual(listWaitOfFeatureBranch([buildCheckRun("e2e", "")]), [
    [
      { kind: "integration", branch: FEATURE_BRANCH },
      "ci-running",
      ciRunningSince,
    ],
  ])
  assert.deepEqual(listWaitOfFeatureBranch([buildCheckRun("e2e", "FAILURE")]), [
    [{ kind: "integration", branch: FEATURE_BRANCH }, "ci-failed", null],
  ])
  assert.deepEqual(listWaitOfFeatureBranch(null), [
    [{ kind: "integration", branch: FEATURE_BRANCH }, "other", null],
  ])
})

test("a pull request whose agent was ended before it reported is tagged with the status of its leaf", () => {
  const factsOfLeaf2 = buildFactsOfReportedLeaf("2", {}, { report: null })
  const state = computeStateOfPlan({
    plan: buildStackedPlan(),
    factsOfLeaves: {
      2: {
        ...factsOfLeaf2,
        launches: [
          {
            ...factsOfLeaf2.launches[0],
            ended: { at: "2026-11-27T08:30:00.000Z", reason: "it died" },
          },
        ],
      },
      3: buildFactsOfReportedLeaf("3", null),
      4: buildFactsOfReportedLeaf("4", null),
    },
  })
  assert.deepEqual(listStatusAndLastSteps(state)[0], [
    "2",
    "reported",
    "waiting, waiting",
  ])
  assert.deepEqual(
    state.pullRequestsWaitingOnOthers.map(({ node, reason }) => [node, reason]),
    [[{ kind: "leaf", id: "2" }, "other"]],
  )
})

test("a reviewed pull request whose CI failed waits for the orchestrator's check of its last commit before it is the developer's to send back", () => {
  const state = computeStateOfPlan({
    plan: buildStackedPlan(),
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", { ...MARKED_READY, state: "MERGED" }),
      3: buildFactsOfReportedLeaf("3", { state: "MERGED" }),
      // Marked ready before the orchestrator checked it.
      4: buildFactsOfReportedLeaf(
        "4",
        { ...MARKED_READY, checks: [buildCheckRun("e2e", "FAILURE")] },
        { check: null },
      ),
    },
  })
  assert.deepEqual(listStatusAndLastSteps(state)[2], [
    "4",
    "failed",
    "done, waiting",
  ])
  assert.deepEqual(state.developerQueue, [])
  assert.equal(state.counts.yours, 0)
  assert.deepEqual(
    state.pullRequestsWaitingOnOthers.map(({ node, reason }) => [node, reason]),
    [[{ kind: "leaf", id: "4" }, "orchestrator-check"]],
  )
})

test("a reviewed pull request whose CI failed is the developer's to send back though it targets a wrong branch; a draft is never theirs to merge, labelled reviewed or not", () => {
  /**
   * @param {Parameters<typeof buildFactsOfReportedLeaf>[1]} pullRequestOfLeaf2
   * @param {import("../scripts/lib/settings.mjs").Settings} [settings]
   */
  const describeLeaf2 = (pullRequestOfLeaf2, settings = buildSettings()) => {
    const state = computeStateOfPlan({
      plan: buildStackedPlan(),
      factsOfLeaves: {
        2: buildFactsOfReportedLeaf("2", pullRequestOfLeaf2),
        3: buildFactsOfReportedLeaf("3", null),
        4: buildFactsOfReportedLeaf("4", null),
      },
      settings,
    })
    return [
      ...listStatusAndLastSteps(state)[0],
      state.developerQueue.map(({ type }) => type).join(", "),
      state.counts.yours,
    ]
  }
  // Not stacked, it targets the main branch instead of the feature branch: its step
  // "pr" failed, and its CI too.
  assert.deepEqual(
    describeLeaf2({
      ...MARKED_READY,
      base: "main",
      checks: [buildCheckRun("e2e", "FAILURE")],
    }),
    ["2", "ci-failed", "done, waiting", "ci-failed", 1],
  )
  const withReviewedLabel = buildSettings({
    github: { reviewedLabel: "reviewed" },
  })
  const labels = [{ name: "reviewed", addedAt: "2026-11-27T10:00:00Z" }]
  assert.deepEqual(describeLeaf2({ labels }, withReviewedLabel), [
    "2",
    "ready",
    "done, waiting",
    "",
    0,
  ])
  assert.deepEqual(
    describeLeaf2({ labels, isDraft: false }, withReviewedLabel),
    ["2", "mergeable", "done, yours", "merge", 1],
  )
})

// @ts-check
// The open pull requests that are not the developer's move, and what each waits for.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildCheckRun, buildPrFacts } from "./support/githubFixtures.mjs"
import { buildInboxItem } from "./support/inboxFixtures.mjs"
import { computeStateOfPlan } from "./support/leafFactsFixtures.mjs"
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
 * @param {string} leafId
 * @param {string} commentId
 * @param {string} writtenAt
 * @returns {import("../scripts/lib/reviewComments.mjs").ReviewCommentToHandle} a
 *   comment of the developer that opens a review thread of the leaf's pull request
 */
const buildReviewCommentToHandle = (leafId, commentId, writtenAt) => ({
  leaf: leafId,
  pr: 2100 + Number(leafId),
  threadUrl: `https://github.com/example-org/navixis/pull/${2100 + Number(leafId)}#discussion_${commentId}`,
  file: "services/frontend/src/dayTimeline.tsx",
  line: 42,
  comment: {
    id: commentId,
    url: `https://github.com/example-org/navixis/pull/${2100 + Number(leafId)}#discussion_${commentId}`,
    author: "dev-account",
    writtenAt,
    text: "Rename it.",
  },
  earlierComments: [],
})

test("a pull request that waits for several things is told the one that leaves it the farthest from the developer's review", () => {
  const factsOfLeaf2 = buildFactsOfReportedLeaf("2")
  const neverChecked = { check: null }
  const state = computeStateOfPlan({
    plan: buildPlanOfFiveLeaves(),
    factsOfLeaves: {
      // A follow-up is at work, the developer commented and asked for changes.
      2: {
        ...factsOfLeaf2,
        launches: [
          ...factsOfLeaf2.launches,
          {
            ...factsOfLeaf2.launches[0],
            kind: "follow-up",
            at: "2026-11-27T08:50:00.000Z",
          },
        ],
      },
      // Not checked, the developer commented twice and asked for changes.
      3: buildFactsOfReportedLeaf("3", {}, neverChecked),
      // Not checked, the developer asked for changes.
      4: buildFactsOfReportedLeaf("4", {}, neverChecked),
      // Not checked, and pushed to two minutes before its agent reported.
      5: {
        ...buildFactsOfReportedLeaf("2", {}, neverChecked),
        pr: buildPrFacts(
          { number: 2105, base: FEATURE_BRANCH },
          "2026-11-27T08:28:00Z",
        ),
      },
      6: buildFactsOfReportedLeaf("2", null),
    },
    factsOfFeatureBranches: {
      [FEATURE_BRANCH]: {
        isPushed: true,
        pr: buildPrFacts({ number: 2140, base: "main" }),
      },
    },
    inboxItems: ["2", "3", "4"].map((leaf) =>
      buildInboxItem("changes-requested", { leaf, words: "Rename it." }),
    ),
    reviewCommentsToHandle: [
      buildReviewCommentToHandle("2", "PRRC_1", "2026-11-27T08:52:00Z"),
      buildReviewCommentToHandle("3", "PRRC_2", "2026-11-27T08:58:00Z"),
      buildReviewCommentToHandle("3", "PRRC_3", "2026-11-27T08:56:00Z"),
    ],
  })
  assert.deepEqual(state.developerQueue, [])
  assert.deepEqual(state.pullRequestsWaitingOnOthers, [
    {
      node: { kind: "leaf", id: "2" },
      prNumber: 2102,
      url: "https://github.com/example-org/navixis/pull/2102",
      reason: "agent-at-work",
      since: "2026-11-27T08:50:00.000Z",
    },
    {
      node: { kind: "leaf", id: "3" },
      prNumber: 2103,
      url: "https://github.com/example-org/navixis/pull/2103",
      reason: "review-comment-answer",
      since: "2026-11-27T08:56:00Z",
    },
    {
      node: { kind: "leaf", id: "4" },
      prNumber: 2104,
      url: "https://github.com/example-org/navixis/pull/2104",
      reason: "follow-up-launch",
      since: "2026-11-27T08:45:00.000Z",
    },
    {
      node: { kind: "leaf", id: "5" },
      prNumber: 2105,
      url: "https://github.com/example-org/navixis/pull/2105",
      reason: "orchestrator-check",
      since: "2026-11-27T08:28:00Z",
    },
    {
      node: { kind: "integration", branch: "feature/NC-1499" },
      prNumber: 2140,
      url: "https://github.com/example-org/navixis/pull/2140",
      reason: "leaf-merge",
      since: null,
      leaves: ["2", "3", "4", "5", "6"],
    },
  ])
})

test("only an open pull request the developer's queue does not tell is listed; one whose wait has no reason of its own is listed without a date", () => {
  const state = computeStateOfPlan({
    plan: buildPlanOfFiveLeaves(),
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", { state: "MERGED" }),
      // Its question is the developer's to answer: the queue tells it.
      3: buildFactsOfReportedLeaf(
        "3",
        {},
        { questions: [buildQuestion("3/1", "open")] },
      ),
      // Reviewed, and the leaf 3 it needs is not merged.
      4: buildFactsOfReportedLeaf("4", MARKED_READY),
      // Not checked, and GitHub does not say when it was last pushed to.
      5: buildFactsOfReportedLeaf("2", { number: 2105 }, { check: null }),
      // Reviewed, and it targets the main branch instead of the feature branch.
      6: buildFactsOfReportedLeaf("2", {
        ...MARKED_READY,
        number: 2106,
        base: "main",
      }),
    },
    factsOfFeatureBranches: {
      [FEATURE_BRANCH]: { isPushed: true, pr: null },
    },
  })
  assert.deepEqual(
    state.developerQueue.map(({ type, node }) => [type, node]),
    [["answer", { kind: "leaf", id: "3" }]],
  )
  assert.deepEqual(state.pullRequestsWaitingOnOthers, [
    {
      node: { kind: "leaf", id: "4" },
      prNumber: 2104,
      url: "https://github.com/example-org/navixis/pull/2104",
      reason: "leaf-merge",
      since: null,
      leaves: ["3"],
    },
    {
      node: { kind: "leaf", id: "5" },
      prNumber: 2105,
      url: "https://github.com/example-org/navixis/pull/2105",
      reason: "orchestrator-check",
      since: "2026-11-27T08:30:00.000Z",
    },
    {
      node: { kind: "leaf", id: "6" },
      prNumber: 2106,
      url: "https://github.com/example-org/navixis/pull/2106",
      reason: "other",
      since: null,
    },
  ])
})

test("a pull request to review or to merge is not the developer's move while what they asked on it waits for the orchestrator", () => {
  const state = computeStateOfPlan({
    plan: buildStackedPlan(),
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", MARKED_READY),
      3: buildFactsOfReportedLeaf("3"),
      4: buildFactsOfReportedLeaf("4"),
    },
    inboxItems: ["2", "3"].map((leaf) =>
      buildInboxItem("changes-requested", { leaf, words: "Rename it." }),
    ),
    reviewCommentsToHandle: [
      buildReviewCommentToHandle("3", "PRRC_2", "2026-11-27T08:58:00Z"),
    ],
  })
  const leaves = state.groups.flatMap((group) => group.leaves)
  assert.deepEqual(
    leaves.map(({ id, status, steps }) => [
      id,
      status,
      steps
        .filter((step) => ["developer-review", "merged"].includes(step.id))
        .map((step) => step.state),
    ]),
    [
      ["2", "ready", ["done", "waiting"]],
      ["3", "reported", ["waiting", "waiting"]],
      ["4", "to-review", ["yours", "waiting"]],
    ],
  )
  assert.deepEqual(
    state.developerQueue.map(({ type, node }) => [type, node]),
    [["review", { kind: "leaf", id: "4" }]],
  )
  assert.deepEqual(
    state.pullRequestsWaitingOnOthers.map(({ node, reason, since }) => [
      node,
      reason,
      since,
    ]),
    [
      [
        { kind: "leaf", id: "2" },
        "follow-up-launch",
        "2026-11-27T08:45:00.000Z",
      ],
      [
        { kind: "leaf", id: "3" },
        "review-comment-answer",
        "2026-11-27T08:58:00Z",
      ],
    ],
  )
  assert.deepEqual(state.counts, {
    leaves: 3,
    merged: 0,
    cancelled: 0,
    running: 0,
    yours: 1,
  })
})

test("a reviewed pull request whose CI failed is not the developer's to send back while an agent is at work on it, an answer waits to be applied, or what the developer asked waits for the orchestrator", () => {
  const ciFailed = {
    ...MARKED_READY,
    checks: [buildCheckRun("e2e", "FAILURE")],
  }
  const factsOfLeaf2 = buildFactsOfReportedLeaf("2", ciFailed)
  const state = computeStateOfPlan({
    plan: buildPlanOfFiveLeaves(),
    factsOfLeaves: {
      // A follow-up is at work.
      2: {
        ...factsOfLeaf2,
        launches: [
          ...factsOfLeaf2.launches,
          {
            ...factsOfLeaf2.launches[0],
            kind: "follow-up",
            at: "2026-11-27T08:50:00.000Z",
          },
        ],
      },
      3: buildFactsOfReportedLeaf("3", ciFailed, {
        questions: [buildQuestion("3/1", "answered")],
      }),
      // The developer commented.
      4: buildFactsOfReportedLeaf("4", ciFailed),
      // The developer asked for changes.
      5: buildFactsOfReportedLeaf("2", { ...ciFailed, number: 2105 }),
      // Nothing is under way.
      6: buildFactsOfReportedLeaf("2", { ...ciFailed, number: 2106 }),
    },
    inboxItems: [
      buildInboxItem("changes-requested", { leaf: "5", words: "Rename it." }),
    ],
    reviewCommentsToHandle: [
      buildReviewCommentToHandle("4", "PRRC_1", "2026-11-27T08:52:00Z"),
    ],
  })
  assert.deepEqual(
    state.groups
      .flatMap((group) => group.leaves)
      .map(({ id, status }) => [id, status]),
    [
      ["2", "failed"],
      ["3", "failed"],
      ["4", "failed"],
      ["5", "failed"],
      ["6", "ci-failed"],
    ],
  )
  assert.deepEqual(
    state.developerQueue.map(({ type, node }) => [type, node]),
    [["ci-failed", { kind: "leaf", id: "6" }]],
  )
  assert.deepEqual(
    state.pullRequestsWaitingOnOthers.map(({ node, reason }) => [node, reason]),
    [
      [{ kind: "leaf", id: "2" }, "agent-at-work"],
      [{ kind: "leaf", id: "3" }, "answer-apply"],
      [{ kind: "leaf", id: "4" }, "review-comment-answer"],
      [{ kind: "leaf", id: "5" }, "follow-up-launch"],
    ],
  )
  assert.equal(state.counts.yours, 1)
})

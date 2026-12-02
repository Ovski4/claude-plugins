// @ts-check
// What waits for the developer, and in which order.
import assert from "node:assert/strict"
import { test } from "node:test"
import { describeState } from "../scripts/lib/statusText.mjs"
import { listEnglishStepLabels } from "../scripts/lib/stepCatalog.mjs"
import { buildPrFacts } from "./support/githubFixtures.mjs"
import {
  computeStateOfPlan,
  FACTS_OF_LEAF_NEVER_LAUNCHED,
} from "./support/leafFactsFixtures.mjs"
import { buildLeaf } from "./support/planFixtures.mjs"
import { buildReportOfNc1435 } from "./support/sessionFixtures.mjs"
import {
  buildFactsOfReportedLeaf,
  buildStackedPlan,
  FEATURE_BRANCH,
  MARKED_READY,
} from "./support/stackedStory.mjs"

const STEP_LABELS = listEnglishStepLabels({})

test("merges come before reviews, and among reviews the one that unblocks leaves, then the oldest", () => {
  const stackedPlan = buildStackedPlan()
  // A fourth leaf nobody waits for, reported before the others.
  const leaf5 = buildLeaf({
    ...stackedPlan.leaves[0],
    id: "5",
    slug: "seed-logs",
    ticket: "NC-1437",
    owns: [],
  })
  const factsOfLeaf5 = buildFactsOfReportedLeaf(
    "2",
    { number: 2109 },
    {
      report: {
        report: buildReportOfNc1435(),
        acceptedAt: "2026-11-27T08:05:00.000Z",
      },
    },
  )
  const state = computeStateOfPlan({
    plan: buildStackedPlan({
      leaves: [leaf5, ...stackedPlan.leaves],
      settings: { ...stackedPlan.settings, quickReviewUnder: 200 },
    }),
    factsOfLeaves: {
      5: factsOfLeaf5,
      2: buildFactsOfReportedLeaf("2", MARKED_READY),
      3: buildFactsOfReportedLeaf("3"),
      4: buildFactsOfReportedLeaf("4"),
    },
  })
  assert.deepEqual(state.developerQueue, [
    {
      type: "merge",
      node: { kind: "leaf", id: "2" },
      prNumber: 2102,
      url: "https://github.com/example-org/navixis/pull/2102",
      unblocks: ["3"],
      lines: 176,
      isQuick: false,
      since: "2026-11-27T10:00:00Z",
    },
    {
      type: "review",
      node: { kind: "leaf", id: "3" },
      prNumber: 2103,
      url: "https://github.com/example-org/navixis/pull/2103",
      unblocks: ["4"],
      lines: 176,
      isQuick: true,
      since: "2026-11-27T08:30:00.000Z",
    },
    {
      type: "review",
      node: { kind: "leaf", id: "5" },
      prNumber: 2109,
      url: "https://github.com/example-org/navixis/pull/2109",
      unblocks: [],
      lines: 176,
      isQuick: false,
      since: "2026-11-27T08:05:00.000Z",
    },
    {
      type: "review",
      node: { kind: "leaf", id: "4" },
      prNumber: 2104,
      url: "https://github.com/example-org/navixis/pull/2104",
      unblocks: [],
      lines: 176,
      isQuick: false,
      since: "2026-11-27T08:30:00.000Z",
    },
  ])
  assert.deepEqual(state.counts, { leaves: 4, merged: 0, running: 0, yours: 4 })
  assert.deepEqual(describeState(state, STEP_LABELS).split("\n").slice(1, 9), [
    "4 leaves: 0 merged, 0 with an agent at work, 4 waiting for you; 0 of 2 slot(s) taken; 3 drift(s) from the plan",
    "",
    "Your move, in this order:",
    "  1. merge the leaf 2: #2102 https://github.com/example-org/navixis/pull/2102; 3 wait(s) for it",
    "  2. review the leaf 3: #2103 https://github.com/example-org/navixis/pull/2103; quick, 176 lines; 4 wait(s) for it",
    "  3. review the leaf 5: #2109 https://github.com/example-org/navixis/pull/2109",
    "  4. review the leaf 4: #2104 https://github.com/example-org/navixis/pull/2104",
    "",
  ])
})

test("the pull request of a feature branch is to merge once its leaves are, after the leaves' own merges", () => {
  const merged = /** @type {const} */ ({
    state: "MERGED",
    base: FEATURE_BRANCH,
  })
  const integrationPr = buildPrFacts({
    number: 2140,
    base: "main",
    isDraft: false,
  })
  const state = computeStateOfPlan({
    plan: buildStackedPlan(),
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", merged),
      3: buildFactsOfReportedLeaf("3", merged),
      4: buildFactsOfReportedLeaf("4", merged),
    },
    factsOfFeatureBranches: {
      [FEATURE_BRANCH]: { isPushed: true, pr: integrationPr },
    },
  })
  assert.deepEqual(state.developerQueue, [
    {
      type: "merge",
      node: { kind: "integration", branch: FEATURE_BRANCH },
      prNumber: 2140,
      url: "https://github.com/example-org/navixis/pull/2140",
      unblocks: [],
      lines: null,
      isQuick: false,
      since: null,
    },
  ])
  assert.deepEqual(state.counts, { leaves: 3, merged: 3, running: 0, yours: 0 })
  assert.deepEqual(
    state.groups.map(({ kind, branch, ticket, integration, leaves }) => ({
      kind,
      branch,
      ticket,
      integrationPr: integration?.pr?.number,
      leafIds: leaves.map((leaf) => leaf.id),
    })),
    [
      {
        kind: "feature",
        branch: FEATURE_BRANCH,
        ticket: "NC-1499",
        integrationPr: 2140,
        leafIds: ["2", "3", "4"],
      },
    ],
  )

  const describeIntegrationSteps = (
    /** @type {Parameters<typeof buildPrFacts>[0]} */ integrationPrChanges,
  ) =>
    describeState(
      computeStateOfPlan({
        plan: buildStackedPlan(),
        factsOfLeaves: {
          2: buildFactsOfReportedLeaf("2", merged),
          3: buildFactsOfReportedLeaf("3", merged),
          4: buildFactsOfReportedLeaf("4", merged),
        },
        factsOfFeatureBranches: {
          [FEATURE_BRANCH]: {
            isPushed: false,
            pr: buildPrFacts({ number: 2140, ...integrationPrChanges }),
          },
        },
      }),
      STEP_LABELS,
    )
      .split("\n")
      .filter((line) => / [35]\. .*\((pr|merged)\): /.test(line))
      .map((line) => line.trim())
  assert.deepEqual(
    describeIntegrationSteps({
      base: "main",
      isDraft: false,
      state: "MERGED",
      mergedAt: "2026-11-28T09:30:00Z",
    }),
    [
      "[x] 3. PR to the main branch (pr): done, observed by github; #2140 merged, into main",
      "[x] 5. Merged (merged): done, observed by github; merged 2026-11-28T09:30:00Z",
    ],
  )
  assert.deepEqual(describeIntegrationSteps({ base: "develop" }), [
    "[!] 3. PR to the main branch (pr): failed, observed by github; #2140 draft, into develop; it must target main",
    "[ ] 5. Merged (merged): waiting, observed by github",
  ])

  // Nothing waits for the developer while agents work or nothing is launched.
  const idle = computeStateOfPlan({
    plan: buildStackedPlan(),
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", null, { report: null }),
      3: FACTS_OF_LEAF_NEVER_LAUNCHED,
      4: FACTS_OF_LEAF_NEVER_LAUNCHED,
    },
  })
  assert.deepEqual(idle.developerQueue, [])
  assert.deepEqual(idle.counts, { leaves: 3, merged: 0, running: 1, yours: 0 })
})

test("a leaf alone in its sub-task goes to the main branch, and its merge comes before the feature branch's when both wait", () => {
  const [leaf2, , leaf4] = buildStackedPlan().leaves
  // The leaves 2 and 4 share a sub-task, and so a feature branch; the leaf 5 is alone.
  const plan = buildStackedPlan({
    leaves: [
      { ...leaf2, ticket: "NC-1520" },
      { ...leaf4, ticket: "NC-1520", needs: ["2"] },
      buildLeaf({ ...leaf2, id: "5", slug: "seed-logs", ticket: "NC-1437" }),
    ],
  })
  const merged = /** @type {const} */ ({
    state: "MERGED",
    base: "feature/NC-1520",
  })
  const state = computeStateOfPlan({
    plan,
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", merged),
      4: buildFactsOfReportedLeaf("4", merged),
      5: buildFactsOfReportedLeaf("2", { ...MARKED_READY, base: "main" }),
    },
    factsOfFeatureBranches: {
      "feature/NC-1520": {
        isPushed: true,
        pr: buildPrFacts({ number: 2140, base: "main", isDraft: false }),
      },
    },
  })
  assert.deepEqual(
    state.groups.map(({ kind, branch, ticket, integration, leaves }) => ({
      kind,
      branch,
      ticket,
      hasIntegration: integration !== null,
      leafIds: leaves.map((leaf) => leaf.id),
    })),
    [
      {
        kind: "feature",
        branch: "feature/NC-1520",
        ticket: "NC-1520",
        hasIntegration: true,
        leafIds: ["2", "4"],
      },
      {
        kind: "main",
        branch: "main",
        ticket: null,
        hasIntegration: false,
        leafIds: ["5"],
      },
    ],
  )
  const lines = describeState(state, STEP_LABELS).split("\n")
  assert.deepEqual(lines.slice(3, 6), [
    "Your move, in this order:",
    "  1. merge the leaf 5: #2102 https://github.com/example-org/navixis/pull/2102",
    "  2. merge the feature branch feature/NC-1520: #2140 https://github.com/example-org/navixis/pull/2140",
  ])
  assert.ok(lines.includes("To main: 1 leaf"))
  assert.ok(
    lines.includes("  [@] 5. Merged (merged): yours, observed by github"),
  )
})

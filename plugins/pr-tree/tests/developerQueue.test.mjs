// @ts-check
// What waits for the developer, and in which order.
import assert from "node:assert/strict"
import { test } from "node:test"
import { hashPlan } from "../scripts/lib/approval.mjs"
import { listLeavesOfState } from "../scripts/lib/computeState.mjs"
import { NOTHING_OF_A_PULL_REQUEST } from "../scripts/lib/developerQueue.mjs"
import { describeState } from "../scripts/lib/statusText.mjs"
import {
  findStepOfChecklist,
  listEnglishStepLabels,
} from "../scripts/lib/stepCatalog.mjs"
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
/** The three leaves of the stacked story, none launched. */
const FACTS_OF_LEAVES_NEVER_LAUNCHED = {
  2: FACTS_OF_LEAF_NEVER_LAUNCHED,
  3: FACTS_OF_LEAF_NEVER_LAUNCHED,
  4: FACTS_OF_LEAF_NEVER_LAUNCHED,
}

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
      lines: 129,
      isQuick: false,
      since: "2026-11-27T10:00:00Z",
      // What the rule of the step "merged" found not done, as the leaf's checklist says.
      stepsNotDone: findStepOfChecklist(
        /** @type {import("../scripts/lib/computeState.mjs").LeafState} */ (
          listLeavesOfState(state).find((leaf) => leaf.id === "2")
        ).steps,
        "merged",
      ).facts.stepsNotDone,
    },
    {
      type: "review",
      node: { kind: "leaf", id: "3" },
      prNumber: 2103,
      url: "https://github.com/example-org/navixis/pull/2103",
      unblocks: ["4"],
      lines: 129,
      isQuick: true,
      since: "2026-11-27T08:30:00.000Z",
    },
    {
      type: "review",
      node: { kind: "leaf", id: "5" },
      prNumber: 2109,
      url: "https://github.com/example-org/navixis/pull/2109",
      unblocks: [],
      lines: 129,
      isQuick: false,
      since: "2026-11-27T08:05:00.000Z",
    },
    {
      type: "review",
      node: { kind: "leaf", id: "4" },
      prNumber: 2104,
      url: "https://github.com/example-org/navixis/pull/2104",
      unblocks: [],
      lines: 129,
      isQuick: false,
      since: "2026-11-27T08:30:00.000Z",
    },
  ])
  assert.deepEqual(state.counts, {
    leaves: 4,
    merged: 0,
    cancelled: 0,
    running: 0,
    yours: 4,
  })
  assert.deepEqual(describeState(state, STEP_LABELS).split("\n").slice(1, 9), [
    "4 leaves: 0 merged, 0 with an agent at work, 4 waiting for you; 0 of 2 slot(s) taken; 3 drift(s) from the plan",
    "",
    "Your move, in this order:",
    "  1. merge the leaf 2: #2102 https://github.com/example-org/navixis/pull/2102; 3 wait(s) for it",
    "  2. review the leaf 3: #2103 https://github.com/example-org/navixis/pull/2103; quick, 129 lines; 4 wait(s) for it",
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
  assert.deepEqual(state.counts, {
    leaves: 3,
    merged: 3,
    cancelled: 0,
    running: 0,
    yours: 0,
  })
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
  assert.deepEqual(idle.counts, {
    leaves: 3,
    merged: 0,
    cancelled: 0,
    running: 1,
    yours: 0,
  })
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

test("the plan comes first: its questions to decide, then its approval once it breaks no rule; what the inbox holds already does not wait", () => {
  const draft = buildStackedPlan({
    approval: undefined,
    questions: [
      {
        id: "p1",
        about: [],
        text: "One PR per sub-task?",
        options: ["Yes", "No"],
      },
      {
        id: "p2",
        about: [],
        text: "Keep the legend?",
        options: ["Yes", "No"],
        answer: 0,
      },
    ],
  })
  /** @param {import("../scripts/lib/plan.mjs").Plan} plan */
  const buildCleanRender = (plan) => ({
    at: "2026-11-27T08:00:00.000Z",
    planHash: hashPlan(plan),
    problems: [],
    warnings: [],
    leavesDecidedByDeveloper: [],
  })
  /**
   * @param {Partial<Parameters<typeof computeStateOfPlan>[0]>} facts
   * @param {import("../scripts/lib/plan.mjs").Plan} [plan]
   */
  const listTypes = (facts, plan = draft) =>
    computeStateOfPlan({
      plan,
      factsOfLeaves: FACTS_OF_LEAVES_NEVER_LAUNCHED,
      ...facts,
    }).developerQueue.map((item) => item.type)
  const state = computeStateOfPlan({
    plan: draft,
    factsOfLeaves: FACTS_OF_LEAVES_NEVER_LAUNCHED,
    render: buildCleanRender(draft),
  })
  assert.deepEqual(state.developerQueue, [
    {
      ...NOTHING_OF_A_PULL_REQUEST,
      type: "decide",
      planQuestion: {
        id: "p1",
        text: "One PR per sub-task?",
        options: ["Yes", "No"],
      },
    },
    { ...NOTHING_OF_A_PULL_REQUEST, type: "approve" },
  ])
  assert.deepEqual(describeState(state, STEP_LABELS).split("\n").slice(3, 6), [
    "Your move, in this order:",
    "  1. decide the plan's question p1: One PR per sub-task? (0: Yes; 1: No)",
    "  2. approve the plan: in the page, or in the chat with your authorization in your own words",
  ])
  /** @param {object} given */
  const buildInboxItem = (given) =>
    /** @type {import("../scripts/lib/inbox.mjs").InboxItem} */ ({
      id: "20261127T090000000Z-00-item-0a1b2c",
      at: "2026-11-27T09:00:00.000Z",
      via: "page",
      ...given,
    })
  assert.deepEqual(
    [
      // Never rendered, rendered as another plan, or breaking a rule: not to approve.
      listTypes({}),
      listTypes({
        render: { ...buildCleanRender(draft), planHash: "another" },
      }),
      listTypes({
        render: {
          ...buildCleanRender(draft),
          problems: [
            { rule: "Q1", leafIds: [], subject: "p1", text: "p1 waits" },
          ],
        },
      }),
      // The developer's answer and approval wait for the orchestrator.
      listTypes({
        render: buildCleanRender(draft),
        inboxItems: [
          buildInboxItem({ type: "plan-answer", question: "p1", option: 0 }),
          buildInboxItem({
            type: "plan-approved",
            authorization: "Yes.",
            planHash: hashPlan(draft),
          }),
        ],
      }),
    ],
    [["decide"], ["decide"], ["decide"], []],
  )
  // An approved plan is not to approve again.
  const approved = buildStackedPlan()
  assert.deepEqual(
    listTypes({ render: buildCleanRender(approved) }, approved).includes(
      "approve",
    ),
    false,
  )
})

test("the wave to pick comes after the answers: the leaves that can be launched, and how many at most", () => {
  const state = computeStateOfPlan({
    plan: buildStackedPlan(),
    factsOfLeaves: FACTS_OF_LEAVES_NEVER_LAUNCHED,
  })
  assert.deepEqual(state.developerQueue, [
    {
      type: "pick-wave",
      node: null,
      prNumber: null,
      url: null,
      unblocks: [],
      lines: null,
      isQuick: false,
      since: null,
      wave: { leaves: ["2"], freeSlots: 2, proposed: ["2"] },
    },
  ])
  assert.equal(
    describeState(state, STEP_LABELS).split("\n")[4],
    "  1. pick the leaves to launch, 2 at most: 2",
  )
})

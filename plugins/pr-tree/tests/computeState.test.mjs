// @ts-check
// The checklist of a leaf computed from its facts, and the state of a plan.
import assert from "node:assert/strict"
import { test } from "node:test"
import { hashPlan } from "../scripts/lib/approval.mjs"
import {
  computeLeafChecklist,
  listLeavesOfState,
} from "../scripts/lib/computeState.mjs"
import {
  buildFactsOfNc1435,
  buildSettings,
  computeLeafOfNc1435,
  computeStateOfPlan,
  listStateOfEachStep,
  FACTS_OF_LEAF_NEVER_LAUNCHED,
  GITHUB_JUST_READ,
  NC_1435_CHECKS_RUN,
  NC_1435_LEAF,
  NC_1435_PLACE,
  NC_1435_SETUP_RUN,
} from "./support/leafFactsFixtures.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"
import {
  NC_1435_COMMITS,
  NC_1435_GIT_FACTS,
  NC_1435_MERGE_BASE,
} from "./support/sessionFixtures.mjs"

const PLAN_SETTINGS = buildPlan().settings

/**
 * @param {import("../scripts/lib/computeState.mjs").LeafChecklist} leafState
 * @param {string} stepId
 */
const stepOf = (leafState, stepId) =>
  /** @type {import("../scripts/lib/computeState.mjs").StepState} */ (
    leafState.steps.find((step) => step.id === stepId)
  )

/** The leaf while its agent works: no report yet. */
const AGENT_AT_WORK = { report: null }

test("a leaf whose agent did every step shows each proof, and waits for what GitHub will say", () => {
  assert.deepEqual(computeLeafOfNc1435({}), {
    id: "3",
    title: "History leftovers",
    ticket: "NC-1435",
    kind: "logic",
    lane: "seed:clean",
    lines: {
      count: 129,
      rawCount: 176,
      weightedShares: [{ weight: 0.5, rawLines: 95 }],
      countedOn: "branch",
      estimate: 180,
      target: 300,
      limit: 400,
    },
    questions: [],
    questionsWaitFor: null,
    launch: {
      live: false,
      slot: 0,
      since: "2026-11-27T08:02:11.000Z",
      branch: "NC-1435-history-leftovers",
      base: "NC-1434-seed-serial-selection",
      worktree: "/home/dev/navixis/.claude/worktrees/NC-1394-1435",
    },
    steps: [
      {
        id: "setup",
        state: "done",
        proof: "command",
        level: "observed",
        at: "2026-11-27T08:03:00.000Z",
        facts: {
          commands: ["pnpm install"],
          skippedCommands: [],
          seconds: 41.2,
        },
      },
      {
        id: "captures-before",
        state: "not-applicable",
        proof: "file",
        level: "observed",
        at: null,
        facts: {},
      },
      {
        id: "code",
        state: "done",
        proof: "git",
        level: "observed",
        at: null,
        facts: {
          commits: 5,
          lines: 129,
          rawLines: 176,
          weightedShares: [{ weight: 0.5, rawLines: 95 }],
          movedLines: 0,
          zone: "within-target",
          countedOn: "branch",
          target: 300,
          limit: 400,
          excluded: ["**/*.css"],
        },
      },
      {
        id: "checks",
        state: "done",
        proof: "command",
        level: "observed",
        at: "2026-11-27T08:20:00.000Z",
        facts: {
          commands: ["pnpm --filter @nexelec/e2e exec vitest run"],
          skippedCommands: ["pnpm exec oxlint {files}"],
          seconds: 12.5,
          head: "e97645a67ffeeddccbbaa9988776655443322110",
          commitsSince: 0,
        },
      },
      {
        id: "smoke",
        state: "not-applicable",
        proof: "command",
        level: "observed",
        at: null,
        facts: {},
      },
      {
        id: "simplify",
        state: "done",
        proof: "file",
        level: "attested",
        at: "2026-11-27T08:10:00.000Z",
        facts: {
          kept: 2,
          skipped: 2,
          questions: 0,
          base: "c7cffd9c4",
          head: "4bafb6e80",
        },
      },
      {
        id: "review",
        state: "done",
        proof: "file",
        level: "attested",
        at: "2026-11-27T08:15:00.000Z",
        facts: {
          kept: 2,
          skipped: 2,
          questions: 1,
          base: "c7cffd9c4",
          head: "9cb639531",
          note: "5 findings: one important, four nits.",
        },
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
        id: "captures-pr",
        state: "not-applicable",
        proof: "github",
        level: "observed",
        at: null,
        facts: {},
      },
      {
        id: "report",
        state: "done",
        proof: "file",
        level: "attested",
        at: "2026-11-27T08:30:00.000Z",
        facts: {
          prUrl: "https://github.com/example-org/navixis/pull/2105",
          diffLines: 176,
          questions: 2,
        },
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
        // The fixtures' check is of a pull request, and this leaf shows none.
        id: "orchestrator-check",
        state: "waiting",
        proof: "file",
        level: "attested",
        at: "2026-11-27T08:40:00.000Z",
        facts: {
          head: "10e7f9c91a7209a0f723fccf607189070c7a786a",
          riskyDiffsRead: 0,
          drawingDepartures: 0,
        },
      },
      {
        id: "developer-review",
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
  })
})

test("a leaf that was never launched waits on every step, and has no size yet", () => {
  const leafState = computeLeafChecklist(
    NC_1435_LEAF,
    FACTS_OF_LEAF_NEVER_LAUNCHED,
    PLAN_SETTINGS,
    buildSettings(),
    NC_1435_PLACE,
  )
  assert.deepEqual(leafState.lines, {
    count: null,
    rawCount: null,
    weightedShares: [],
    countedOn: null,
    estimate: 180,
    target: 300,
    limit: 400,
  })
  assert.deepEqual(leafState.launch, {
    live: false,
    slot: null,
    since: null,
    branch: null,
    base: null,
    worktree: null,
  })
  assert.deepEqual(
    [...new Set(Object.values(listStateOfEachStep(leafState)))].sort(),
    ["not-applicable", "waiting"],
  )
})

test("while an agent works, its first step not done is running, and so is a step it marked the start of", () => {
  const justLaunched = computeLeafOfNc1435({
    ...AGENT_AT_WORK,
    runs: [],
    findings: { simplify: null, review: null },
    git: {
      ...NC_1435_GIT_FACTS,
      head: NC_1435_MERGE_BASE,
      commits: [],
      changedFiles: [],
    },
  })
  assert.deepEqual(
    [justLaunched.launch.live, justLaunched.launch.since],
    [true, "2026-11-27T08:02:11.000Z"],
  )
  assert.deepEqual(listStateOfEachStep(justLaunched), {
    setup: "running",
    "captures-before": "not-applicable",
    code: "waiting",
    checks: "waiting",
    smoke: "not-applicable",
    simplify: "waiting",
    review: "waiting",
    pr: "waiting",
    "captures-pr": "not-applicable",
    report: "waiting",
    ci: "waiting",
    "orchestrator-check": "waiting",
    "developer-review": "waiting",
    merged: "waiting",
  })

  // The checks passed; the agent started both reviews and registered neither.
  const reviewing = computeLeafOfNc1435({
    ...AGENT_AT_WORK,
    runs: [
      NC_1435_SETUP_RUN,
      NC_1435_CHECKS_RUN,
      {
        kind: "marker",
        step: "review",
        mark: "start",
        at: "2026-11-27T08:21:00.000Z",
        head: NC_1435_COMMITS[4].sha,
      },
    ],
    findings: { simplify: null, review: null },
  })
  assert.deepEqual(
    [
      listStateOfEachStep(reviewing).simplify,
      listStateOfEachStep(reviewing).review,
      listStateOfEachStep(reviewing).report,
    ],
    ["running", "running", "waiting"],
  )
})

test("the code step runs from the moment the setup is done, for a ui leaf too, and waits when the setup failed", () => {
  const uiLeaf = buildLeaf()
  const untouchedBranch = {
    ...NC_1435_GIT_FACTS,
    head: NC_1435_MERGE_BASE,
    commits: [],
    changedFiles: [],
  }
  const afterSetup = computeLeafOfNc1435(
    {
      ...AGENT_AT_WORK,
      runs: [NC_1435_SETUP_RUN],
      findings: { simplify: null, review: null },
      git: untouchedBranch,
    },
    { leaf: uiLeaf },
  )
  assert.deepEqual(
    [
      listStateOfEachStep(afterSetup)["captures-before"],
      listStateOfEachStep(afterSetup).code,
      listStateOfEachStep(afterSetup).checks,
    ],
    ["running", "running", "waiting"],
  )

  const withCaptures = computeLeafOfNc1435(
    {
      ...AGENT_AT_WORK,
      runs: [NC_1435_SETUP_RUN],
      findings: { simplify: null, review: null },
      git: untouchedBranch,
      beforeCaptures: {
        takenAt: "2026-11-27T08:04:00.000Z",
        head: NC_1435_MERGE_BASE,
        captures: [
          { file: "week.png", sha256: "6c13" },
          { file: "day.png", sha256: "a0f6" },
        ],
      },
    },
    { leaf: uiLeaf },
  )
  assert.deepEqual(stepOf(withCaptures, "captures-before"), {
    id: "captures-before",
    state: "done",
    proof: "file",
    level: "observed",
    at: "2026-11-27T08:04:00.000Z",
    facts: { captures: ["week.png", "day.png"], head: NC_1435_MERGE_BASE },
  })
  // Captures registered with no image do not make the step done.
  const withEmptyCaptures = computeLeafOfNc1435(
    {
      ...AGENT_AT_WORK,
      runs: [NC_1435_SETUP_RUN],
      git: untouchedBranch,
      beforeCaptures: {
        takenAt: "2026-11-27T08:04:00.000Z",
        head: NC_1435_MERGE_BASE,
        captures: [],
      },
    },
    { leaf: uiLeaf },
  )
  assert.equal(
    listStateOfEachStep(withEmptyCaptures)["captures-before"],
    "running",
  )

  const failedSetup = computeLeafOfNc1435({
    ...AGENT_AT_WORK,
    runs: [
      {
        ...NC_1435_SETUP_RUN,
        commands: [
          { command: "pnpm install", exitCode: 1, skipped: false, seconds: 3 },
        ],
      },
    ],
    git: untouchedBranch,
  })
  assert.deepEqual(stepOf(failedSetup, "setup").facts, {
    commands: ["pnpm install"],
    skippedCommands: [],
    seconds: 3,
    failedCommand: "pnpm install",
  })
  assert.deepEqual(
    [
      listStateOfEachStep(failedSetup).setup,
      listStateOfEachStep(failedSetup).code,
    ],
    ["failed", "waiting"],
  )
})

test("the state of a plan holds its story, its approval and its leaves, with the steps the repo turned off as not applicable", () => {
  const plan = buildPlan({ leaves: [NC_1435_LEAF, buildLeaf()] })
  const state = computeStateOfPlan({
    plan,
    settings: buildSettings({ steps: { simplify: { enabled: false } } }),
    factsOfLeaves: {
      3: buildFactsOfNc1435(),
      4.2: FACTS_OF_LEAF_NEVER_LAUNCHED,
    },
  })
  assert.deepEqual(
    {
      story: state.story,
      generatedAt: state.generatedAt,
      plan: state.plan,
      sources: state.sources,
      leafIds: listLeavesOfState(state).map((leaf) => leaf.id),
    },
    {
      story: { key: "NC-1499", title: "FLOW regulation editor: planning mode" },
      generatedAt: "2026-11-27T09:00:00.000Z",
      plan: {
        hash: hashPlan(plan),
        status: "approved",
        approvedAt: "2026-11-26",
        changedSinceApproval: false,
        change: null,
        tool: "claude-code",
      },
      sources: { github: GITHUB_JUST_READ },
      leafIds: ["3", "4.2"],
    },
  )
  assert.equal(
    listStateOfEachStep(listLeavesOfState(state)[0]).simplify,
    "not-applicable",
  )
  assert.deepEqual(
    computeStateOfPlan({
      plan: { ...plan, approval: undefined, leaves: [] },
      factsOfLeaves: {},
    }).plan,
    {
      hash: hashPlan({ ...plan, leaves: [] }),
      status: "draft",
      approvedAt: null,
      changedSinceApproval: false,
      change: null,
      tool: "claude-code",
    },
  )
  // A plan that changed after its approval is a draft again, and says when it was approved.
  assert.deepEqual(
    computeStateOfPlan({ plan: { ...plan, leaves: [] }, factsOfLeaves: {} })
      .plan,
    {
      hash: hashPlan({ ...plan, leaves: [] }),
      status: "draft",
      approvedAt: "2026-11-26",
      changedSinceApproval: true,
      change: null,
      tool: "claude-code",
    },
  )
  // With the copy kept at the approval, the state says how the plan differs from it.
  assert.deepEqual(
    computeStateOfPlan({
      plan: { ...plan, leaves: [] },
      approvedPlan: plan,
      factsOfLeaves: {},
    }).plan.change,
    {
      addedLeafIds: [],
      removedLeafIds: plan.leaves.map((leaf) => leaf.id),
      changedLeaves: [],
      changedOutsideLeaves: [],
    },
  )
})

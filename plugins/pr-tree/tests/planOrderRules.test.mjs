// @ts-check
// Each rule is shown on a plan that breaks it and nothing else, wherever one break does
// not entail another.
// This file: the order of the work (N, S, W, X), the plan's settings (P, T, Q), what
// may not change (K), and the warnings.
import assert from "node:assert/strict"
import { test } from "node:test"
import { listPlanWarnings } from "../scripts/lib/planRules.mjs"
import { buildSettings } from "./support/leafFactsFixtures.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"
import {
  SETTINGS_FILE,
  buildFacts,
  CONTRACT_LEAF,
  WEEK_GRID_LEAF,
  buildPlanWith,
  listProblems,
} from "./support/planRulesFixtures.mjs"

test("N1 and N2: needs name leaves of the plan without a cycle, and the contract goes first and alone", () => {
  assert.deepEqual(listProblems(buildPlanWith({ needs: ["4.1", "9"] })), [
    'N1 4.2: the leaf 4.2 needs the leaf "9", which the plan does not have',
  ])
  // A cycle also breaks the order of the waves: one of its leaves comes before its need.
  assert.deepEqual(
    listProblems(
      buildPlan({
        leaves: [{ ...CONTRACT_LEAF, needs: ["4.2"] }, buildLeaf()],
      }),
    ),
    [
      "N1 4.1: the leaf 4.1 needs itself, directly or through the leaves it needs",
      "N3 4.1,4.2: the leaf 4.1 is in the wave 1 and needs the leaf 4.2 of the wave 2: its wave is 3 at the earliest",
      "N1 4.2: the leaf 4.2 needs itself, directly or through the leaves it needs",
    ],
  )
  assert.deepEqual(
    listProblems(
      buildPlanWith({}, [{ ...WEEK_GRID_LEAF, needs: [], wave: 2 }]),
    ),
    [
      "N2 4.3: the leaf 4.3 needs no contract leaf (4.1), directly or not: the contract goes first",
    ],
  )
  assert.deepEqual(
    listProblems(
      buildPlanWith({}, [
        {
          ...WEEK_GRID_LEAF,
          kind: "contract",
          needs: [],
          wave: 1,
          specs: undefined,
        },
      ]),
    ),
    [
      "N2 4.1,4.3: the contract leaf 4.1 shares the wave 1 with other leaves: a contract goes alone",
    ],
  )
})

test("N3: a leaf comes after the leaves it needs, and after the PR of their feature branch when it is another's", () => {
  assert.deepEqual(
    listProblems(buildPlanWith({}, [{ ...WEEK_GRID_LEAF, wave: 2 }])),
    [
      "N3 4.3,4.2: the leaf 4.3 is in the wave 2 and needs the leaf 4.2 of the wave 2: its wave is 3 at the earliest",
    ],
  )
  /** @param {number} firstWave the wave of the first leaf of the sub-task NC-1521 */
  const buildPlanOfTwoSubTasks = (firstWave) =>
    buildPlanWith({}, [
      {
        ...WEEK_GRID_LEAF,
        id: "5.1",
        slug: "month-grid",
        ticket: "NC-1521",
        needs: ["4.1"],
        wave: firstWave,
        owns: [
          { path: "services/frontend/src/monthGrid.tsx", change: "create" },
        ],
      },
      {
        ...WEEK_GRID_LEAF,
        id: "5.2",
        slug: "month-header",
        ticket: "NC-1521",
        needs: ["5.1"],
        wave: firstWave + 1,
        owns: [
          { path: "services/frontend/src/monthHeader.tsx", change: "create" },
        ],
      },
    ])
  assert.deepEqual(listProblems(buildPlanOfTwoSubTasks(3)), [
    "N3 5.1,4.1: the leaf 5.1 is in the wave 3 and needs the leaf 4.1, whose branch feature/NC-1520 reaches the main branch after its last leaf: its wave is 4 at the earliest",
  ])
  assert.deepEqual(listProblems(buildPlanOfTwoSubTasks(4)), [])
})

test("S1: a leaf is stacked on one leaf it needs, of the same target branch, which is not stacked itself", () => {
  assert.deepEqual(listProblems(buildPlanWith({ stackedOn: "4.1" })), [])
  assert.deepEqual(listProblems(buildPlanWith({ stackedOn: "9" })), [
    "S1 4.2: the leaf 4.2 is stacked on the leaf 9, which is not one of the leaves it needs",
  ])
  assert.deepEqual(
    listProblems(
      buildPlanWith({ stackedOn: "4.1" }, [
        { ...WEEK_GRID_LEAF, stackedOn: "4.2" },
      ]),
    ),
    [
      "S1 4.3: the leaf 4.3 is stacked on the leaf 4.2, itself stacked on the leaf 4.1: one level only",
    ],
  )
  // The sub-task NC-1521 has two leaves, so a branch of its own.
  const leafOfOtherSubTask = {
    ...WEEK_GRID_LEAF,
    ticket: "NC-1521",
    needs: ["4.1"],
    wave: 4,
  }
  assert.deepEqual(
    listProblems(
      buildPlanWith({}, [
        { ...leafOfOtherSubTask, id: "5.1", stackedOn: "4.1" },
        {
          ...leafOfOtherSubTask,
          id: "5.2",
          slug: "month-grid",
          owns: [
            { path: "services/frontend/src/monthGrid.tsx", change: "create" },
          ],
        },
      ]),
    ),
    [
      "S1 5.1: the leaf 5.1 is stacked on the leaf 4.1, whose PR targets another branch (feature/NC-1520, not feature/NC-1521)",
    ],
  )
})

test("W1 and X1: a wave holds no more leaves than agents, and no two of its leaves use the same exclusive resource", () => {
  const secondLeafOfWave = { ...WEEK_GRID_LEAF, needs: ["4.1"], wave: 2 }
  const plan = buildPlanWith({}, [secondLeafOfWave])
  assert.deepEqual(
    listProblems({
      ...plan,
      settings: { ...plan.settings, agentsPerWave: 1 },
    }),
    [
      "W1 4.2,4.3: the wave 2 has 2 leaves written by an agent, for 1 agents at a time",
    ],
  )
  assert.deepEqual(listProblems(buildPlanWith({ uses: ["gpu"] })), [
    'X1 4.2: the leaf 4.2 uses "gpu", which is not an exclusive resource of the settings (e2e-stack)',
  ])
  assert.deepEqual(
    listProblems(
      buildPlanWith({ uses: ["e2e-stack"] }, [
        { ...secondLeafOfWave, uses: ["e2e-stack"] },
      ]),
    ),
    [
      'X1 4.2,4.3: several leaves of the wave 2 use "e2e-stack", which one agent at a time may use',
    ],
  )
})

test("P1, T1 and Q1: the plan's settings hold together, its tool knows every step, and no question waits", () => {
  const plan = buildPlan()
  assert.deepEqual(
    listProblems({
      ...plan,
      settings: { ...plan.settings, lineTarget: 500, agentsPerWave: 0 },
    }),
    [
      "W1 4.2: the wave 2 has 1 leaves written by an agent, for 0 agents at a time",
      "P1 : in the plan's settings, the line target (500) is over the line limit (400)",
      "P1 : in the plan's settings, agentsPerWave must be at least 1",
    ],
  )
  assert.deepEqual(
    listProblems({ ...plan, settings: { ...plan.settings, tool: "codex" } }),
    [
      'T1 : the plan\'s tool "codex" is not a key of "tools" in the settings (claude-code)',
    ],
  )
  // A name every object has is no tool of the settings either.
  assert.deepEqual(
    listProblems({
      ...plan,
      settings: { ...plan.settings, tool: "constructor" },
    }),
    [
      'T1 : the plan\'s tool "constructor" is not a key of "tools" in the settings (claude-code)',
    ],
  )
  const settingsWithoutReviewName = {
    ...SETTINGS_FILE,
    tools: { "claude-code": { steps: { simplify: "/simplify" } } },
  }
  assert.deepEqual(
    listProblems(plan, { settings: buildSettings(settingsWithoutReviewName) }),
    [
      'T1 : nobody knows how to do the step "review" with the tool claude-code: name it in "tools.claude-code.steps" of the settings, or write .pr-tree/prompts/review.md',
    ],
  )
  // The repo's prompt for the step is enough, and so is turning the step off.
  assert.deepEqual(
    listProblems(plan, {
      settings: buildSettings(settingsWithoutReviewName),
      stepsWithPrompt: ["review"],
    }),
    [],
  )
  assert.deepEqual(
    listProblems(plan, {
      settings: buildSettings({
        ...settingsWithoutReviewName,
        steps: { review: { enabled: false } },
      }),
    }),
    [],
  )

  const question = {
    id: "p1",
    about: ["4.2"],
    text: "Does the timeline keep its 24 columns on a phone?",
    options: ["Yes", "No, 12"],
  }
  assert.deepEqual(
    listProblems({
      ...plan,
      questions: [
        question,
        { ...question, id: "p2", answer: 2 },
        { ...question, id: "p3", answer: 1 },
      ],
    }),
    [
      'Q1 4.2: the question p1 waits for the developer\'s answer: "Does the timeline keep its 24 columns on a phone?"',
      "Q1 4.2: the question p2 is answered with the option 2, which it does not have: its options go from 0 to 1",
    ],
  )
})

test("K1 and K2: what the developer decided and what a launched leaf promised do not change", () => {
  const decidedLeaf = buildLeaf({ decidedBy: "developer" })
  assert.deepEqual(
    listProblems(buildPlanWith({ decidedBy: "developer" }), {
      leavesDecidedByDeveloper: [decidedLeaf],
    }),
    [],
  )
  assert.deepEqual(
    listProblems(buildPlanWith({ decidedBy: "developer", estimateLines: 90 }), {
      leavesDecidedByDeveloper: [decidedLeaf],
    }),
    [
      "K1 4.2: the leaf 4.2 was decided by the developer and differs from what they decided: only a new correction of theirs changes it",
    ],
  )

  const launchedLeaves = [buildLeaf()]
  // A launched leaf may still change what its agent's work does not rest on.
  assert.deepEqual(
    listProblems(buildPlanWith({ title: "Day timeline", wave: 3 }), {
      launchedLeaves,
    }),
    [],
  )
  assert.deepEqual(
    listProblems(
      buildPlanWith({
        kind: "logic",
        slug: "day-title",
        owns: [
          { path: "services/frontend/src/dayTimeline.tsx", change: "modify" },
        ],
      }),
      { launchedLeaves },
    ),
    [
      'K2 4.2: the leaf 4.2 was launched and its "slug" changed since: add a leaf for the remainder instead',
      'K2 4.2: the leaf 4.2 was launched and its "owns" changed since: add a leaf for the remainder instead',
      'K2 4.2: the leaf 4.2 was launched and its "kind" changed since: add a leaf for the remainder instead',
    ],
  )
  assert.deepEqual(
    listProblems(buildPlan({ leaves: [CONTRACT_LEAF] }), { launchedLeaves }),
    [
      "K2 4.2: the leaf 4.2 was launched and is no longer in the plan: a launched leaf keeps its id",
    ],
  )
})

test("warnings name a very small leaf, a lane with one leaf and a file modified outside the leaf's package", () => {
  assert.deepEqual(
    listPlanWarnings(
      buildPlanWith({
        estimateLines: 12,
        lane: "Day view",
        owns: [
          { path: "packages/pure/src/hours.ts", change: "modify" },
          { path: "packages/pure/src/minutes.ts", change: "delete" },
          { path: "packages/pure/src/minutes.ts", change: "create" },
          { path: "services/frontend/src/dayTimeline.tsx", change: "modify" },
        ],
      }),
      buildFacts(),
    ),
    [
      {
        rule: "lane-with-one-leaf",
        leafIds: ["4.1"],
        subject: "Week view",
        text: 'the lane "Week view" has a single leaf, 4.1',
      },
      {
        rule: "small-leaf",
        leafIds: ["4.2"],
        subject: "12",
        text: "the leaf 4.2 is estimated at 12 lines: it may be merged with another leaf",
      },
      {
        rule: "lane-with-one-leaf",
        leafIds: ["4.2"],
        subject: "Day view",
        text: 'the lane "Day view" has a single leaf, 4.2',
      },
      {
        rule: "modify-outside-package",
        leafIds: ["4.2"],
        subject: "packages/pure/src/hours.ts",
        text: "the leaf 4.2 modifies packages/pure/src/hours.ts, outside its package frontend (services/frontend)",
      },
      {
        rule: "modify-outside-package",
        leafIds: ["4.2"],
        subject: "packages/pure/src/minutes.ts",
        text: "the leaf 4.2 deletes packages/pure/src/minutes.ts, outside its package frontend (services/frontend)",
      },
    ],
  )
  // A package that is the whole repo, or written with a slash at its end, holds its files.
  const modifiesDayTimeline = buildPlanWith({ lane: "Week view" })
  for (const packagePath of [".", "./", "services/frontend/"])
    assert.deepEqual(
      listPlanWarnings(
        modifiesDayTimeline,
        buildFacts({
          settings: buildSettings({
            ...SETTINGS_FILE,
            packages: { frontend: { path: packagePath } },
          }),
        }),
      ),
      [],
    )
  // A leaf of a package the settings do not declare is a problem, not a warning.
  assert.deepEqual(
    listPlanWarnings(
      buildPlanWith({ package: "backend-client" }),
      buildFacts(),
    ),
    [],
  )
})

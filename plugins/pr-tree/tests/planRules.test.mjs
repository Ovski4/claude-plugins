// @ts-check
// Each rule is shown on a plan that breaks it and nothing else, wherever one break does
// not entail another.
// This file: what a leaf says by itself (L, O1) and the files the leaves own (F).
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  listPlanProblems,
  listPlanWarnings,
} from "../scripts/lib/planRules.mjs"
import { buildSettings } from "./support/leafFactsFixtures.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"
import {
  buildFacts,
  CONTRACT_LEAF,
  WEEK_GRID_LEAF,
  buildPlanWith,
  listProblems,
} from "./support/planRulesFixtures.mjs"

test("a plan that holds every rule has no problem and no warning", () => {
  assert.deepEqual(listPlanProblems(buildPlan(), buildFacts()), [])
  assert.deepEqual(listPlanWarnings(buildPlan(), buildFacts()), [])
  assert.deepEqual(listProblems(buildPlan({ leaves: [] })), [])
})

test("L1: leaf ids and slugs are unique, and a slug is made of lowercase words joined by hyphens", () => {
  assert.deepEqual(
    listPlanProblems(
      buildPlanWith({}, [{ ...WEEK_GRID_LEAF, slug: "day-timeline" }]),
      buildFacts(),
    ),
    [
      {
        rule: "L1",
        leafIds: ["4.2", "4.3"],
        subject: "day-timeline",
        text: 'the leaf slug "day-timeline" is used by several leaves: each leaf has its own',
      },
    ],
  )
  assert.deepEqual(
    listProblems(
      buildPlanWith({}, [{ ...WEEK_GRID_LEAF, id: "4.2", needs: ["4.1"] }]),
    ),
    [
      'L1 4.2,4.2: the leaf id "4.2" is used by several leaves: each leaf has its own',
    ],
  )
  assert.deepEqual(listProblems(buildPlanWith({ slug: "Day_Timeline" })), [
    'L1 4.2: the leaf 4.2 has the slug "Day_Timeline": a slug is made of lowercase letters and digits, in words joined by hyphens',
  ])
})

test("L2: a leaf has a purpose of one sentence, a package of the settings and a ticket of the story", () => {
  assert.deepEqual(
    listProblems(
      buildPlanWith({
        purpose: "Draw one day.\nAnd the week header.",
        package: "backend-client",
      }),
    ),
    [
      "L2 4.2: the leaf 4.2 has a purpose of several lines: one sentence says the one purpose of a leaf",
      'L2 4.2: the leaf 4.2 is of the package "backend-client", which the settings do not declare (packages: frontend, e2e)',
    ],
  )
  assert.deepEqual(
    listProblems(buildPlanWith({ ticket: "NC-9999" }), {
      knownTickets: ["NC-1520"],
    }),
    [
      "L2 4.2: the leaf 4.2 has the ticket NC-9999, which is neither the story nor one of its sub-tasks",
    ],
  )
  // The story's own key is a ticket of the story, and without Jira any ticket is taken.
  assert.deepEqual(
    listProblems(buildPlanWith({ ticket: "NC-1499" }), {
      knownTickets: ["NC-1520"],
    }),
    [],
  )
  assert.deepEqual(listProblems(buildPlanWith({ ticket: "NC-9999" })), [])
})

test("L3 to L6 and O1: the estimate, the specs of a screen, the tests, the smoke command and who writes the leaf", () => {
  assert.deepEqual(listProblems(buildPlanWith({ estimateLines: 320 })), [
    "L3 4.2: the leaf 4.2 is estimated at 320 lines, over the target of 300: split it",
  ])
  assert.deepEqual(listProblems(buildPlanWith({ specs: undefined })), [
    "L4 4.2: the leaf 4.2 has a screen and names no approved specs file",
  ])
  assert.deepEqual(
    listProblems(
      buildPlanWith({
        specs: {
          file: "sources/specs/draft.md",
          components: ["DayTimeline"],
          designLinks: [],
        },
      }),
    ),
    [
      "L4 4.2: the leaf 4.2 names the specs file sources/specs/draft.md, which is not one of the plan's sources (sources/specs/editor-modes.md)",
    ],
  )
  assert.deepEqual(
    listProblems(
      buildPlanWith({
        specs: {
          file: "sources/specs/editor-modes.md",
          components: ["DayTimeline", "DayHeader"],
          designLinks: [],
        },
      }),
    ),
    [
      'L4 4.2: the leaf 4.2 implements "DayHeader", which is no section of sources/specs/editor-modes.md',
    ],
  )
  assert.deepEqual(listProblems(buildPlanWith({ tests: [] })), [
    "L5 4.2: the leaf 4.2 expects no test",
  ])
  assert.deepEqual(
    listProblems(
      buildPlanWith({
        smokeRun: "PORT={port.storybook} pnpm smoke {file} {port.api}",
      }),
    ),
    [
      "L6 4.2: the leaf 4.2 has a smoke command with an unknown placeholder: {file}",
      "L6 4.2: the leaf 4.2 has a smoke command with an unknown placeholder: {port.api}",
    ],
  )
  assert.deepEqual(
    listProblems(
      buildPlan({
        leaves: [{ ...CONTRACT_LEAF, estimateLines: 80 }, buildLeaf()],
      }),
    ),
    [
      "O1 4.1: the leaf 4.1 is left to the orchestrator and estimated at 80 lines: only a leaf under 80 lines is",
    ],
  )
})

test("a problem names what the settings and the sources offer, or says they offer nothing", () => {
  assert.deepEqual(
    listProblems(buildPlanWith({ uses: ["e2e-stack"] }), {
      settings: buildSettings({}),
      specsSources: [],
    }),
    [
      'L2 4.1: the leaf 4.1 is of the package "frontend", which the settings do not declare (packages: none)',
      'L2 4.2: the leaf 4.2 is of the package "frontend", which the settings do not declare (packages: none)',
      "L4 4.2: the leaf 4.2 names the specs file sources/specs/editor-modes.md, which is not one of the plan's sources (none)",
      'X1 4.2: the leaf 4.2 uses "e2e-stack", which is not an exclusive resource of the settings (none)',
      'T1 : the plan\'s tool "claude-code" is not a key of "tools" in the settings (none)',
    ],
  )
})

test("F1 and F2: no file is created twice, nor owned by two leaves that could be written at the same time", () => {
  const ownsDayTimeline = /** @type {const} */ ([
    { path: "services/frontend/src/dayTimeline.tsx", change: "modify" },
  ])
  assert.deepEqual(
    listProblems(
      buildPlanWith({}, [
        {
          ...WEEK_GRID_LEAF,
          owns: [
            {
              path: "services/frontend/src/dayTimeline.test.tsx",
              change: "create",
            },
          ],
        },
      ]),
    ),
    [
      "F1 4.2,4.3: services/frontend/src/dayTimeline.test.tsx is created by several leaves: 4.2, 4.3",
    ],
  )
  // A leaf may create the file a leaf the developer gave up was to create.
  assert.deepEqual(
    listProblems(
      buildPlanWith({}, [
        {
          ...WEEK_GRID_LEAF,
          owns: [
            {
              path: "services/frontend/src/dayTimeline.test.tsx",
              change: "create",
            },
          ],
        },
      ]),
      { cancelledLeafIds: ["4.2"] },
    ),
    [],
  )
  assert.deepEqual(
    listProblems(
      buildPlanWith({}, [
        {
          ...WEEK_GRID_LEAF,
          owns: [...ownsDayTimeline],
          needs: ["4.1"],
          wave: 2,
        },
      ]),
    ),
    [
      "F2 4.2,4.3: services/frontend/src/dayTimeline.tsx is owned by the leaves 4.2 and 4.3, which are both in the wave 2: two agents would write it at the same time",
    ],
  )
  assert.deepEqual(
    listProblems(
      buildPlanWith({}, [
        { ...WEEK_GRID_LEAF, owns: [...ownsDayTimeline], needs: ["4.1"] },
      ]),
    ),
    [
      "F2 4.2,4.3: services/frontend/src/dayTimeline.tsx is owned by the leaves 4.2 and 4.3, which do not need one another: two agents would write it at the same time",
    ],
  )
  // No agent will write the files of a leaf the developer gave up.
  assert.deepEqual(
    listProblems(
      buildPlanWith({}, [
        { ...WEEK_GRID_LEAF, owns: [...ownsDayTimeline], needs: ["4.1"] },
      ]),
      { cancelledLeafIds: ["4.3"] },
    ),
    [],
  )
  // A path listed twice by one leaf is that leaf's problem, not two owners of the file.
  assert.deepEqual(
    listProblems(
      buildPlanWith({
        owns: [...ownsDayTimeline, ...ownsDayTimeline],
        uses: ["e2e-stack", "e2e-stack"],
      }),
    ),
    [
      "F1 4.2: the leaf 4.2 lists services/frontend/src/dayTimeline.tsx several times among the files it owns",
    ],
  )
  // A leaf may modify again the file of a leaf it needs.
  assert.deepEqual(
    listProblems(
      buildPlanWith({}, [{ ...WEEK_GRID_LEAF, owns: [...ownsDayTimeline] }]),
    ),
    [],
  )
})

test("F3: a created file is new, a modified one exists or is created by a leaf the leaf needs", () => {
  assert.deepEqual(
    listProblems(
      buildPlanWith({
        owns: [
          { path: "services/frontend/src/week.tsx", change: "create" },
          { path: "services/frontend/src/missing.tsx", change: "modify" },
          { path: "services/frontend/src/planning.ts", change: "modify" },
          { path: "services/frontend/src/gone.tsx", change: "delete" },
          { path: "services/frontend/src/dayTimeline.tsx", change: "delete" },
        ],
      }),
    ),
    [
      "F3 4.2: the leaf 4.2 creates services/frontend/src/week.tsx, which exists already",
      "F3 4.2: the leaf 4.2 modifies services/frontend/src/missing.tsx, which neither exists nor is created by a leaf it needs",
      "F3 4.2: the leaf 4.2 deletes services/frontend/src/gone.tsx, which neither exists nor is created by a leaf it needs",
    ],
  )
  // A launched leaf found its files when it started: what it created since exists.
  const createsWeek = buildPlanWith({
    owns: [{ path: "services/frontend/src/week.tsx", change: "create" }],
  })
  assert.deepEqual(
    listProblems(createsWeek, { launchedLeaves: [createsWeek.leaves[1]] }),
    [],
  )
})

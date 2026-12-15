// @ts-check
// The plan, settings and facts the tests of the plan's rules break one rule at a time.
import { listPlanProblems } from "../../scripts/lib/planRules.mjs"
import { buildSettings } from "./leafFactsFixtures.mjs"
import { buildLeaf, buildPlan } from "./planFixtures.mjs"

export const SETTINGS_FILE = {
  packages: {
    frontend: { path: "services/frontend" },
    e2e: { path: "e2e" },
  },
  tools: {
    "claude-code": {
      steps: { simplify: "/simplify", review: "/code-review medium" },
    },
  },
  exclusiveResources: ["e2e-stack"],
  agentSlots: { ports: { storybook: 6008 } },
}
const PATHS_IN_REPO = [
  "services/frontend/src/dayTimeline.tsx",
  "services/frontend/src/week.tsx",
  "packages/pure/src/hours.ts",
]

/**
 * @param {Partial<import("../../scripts/lib/planRules.mjs").PlanFacts>} [changes]
 * @returns {import("../../scripts/lib/planRules.mjs").PlanFacts}
 */
export const buildFacts = (changes = {}) => ({
  settings: buildSettings(SETTINGS_FILE),
  stepsWithPrompt: [],
  specsSources: [
    {
      file: "sources/specs/editor-modes.md",
      sections: ["DayTimeline", "WeekGrid"],
    },
  ],
  knownTickets: null,
  isPathInRepo: (path) => PATHS_IN_REPO.includes(path),
  leavesDecidedByDeveloper: [],
  launchedLeaves: [],
  mergedLeafIds: [],
  cancelledLeafIds: [],
  ...changes,
})

export const CONTRACT_LEAF = buildPlan().leaves[0]
/** A third leaf of the same sub-task, written after the day timeline, in its own file. */
export const WEEK_GRID_LEAF = buildLeaf({
  id: "4.3",
  slug: "week-grid",
  title: "Week grid",
  owns: [{ path: "services/frontend/src/weekGrid.tsx", change: "create" }],
  needs: ["4.2"],
  wave: 3,
})

/**
 * The plan of the fixtures with its day timeline leaf changed, and more leaves after it.
 * @param {Partial<import("../../scripts/lib/plan.mjs").Leaf>} [changesOfDayTimeline]
 * @param {import("../../scripts/lib/plan.mjs").Leaf[]} [moreLeaves]
 */
export const buildPlanWith = (changesOfDayTimeline = {}, moreLeaves = []) =>
  buildPlan({
    leaves: [CONTRACT_LEAF, buildLeaf(changesOfDayTimeline), ...moreLeaves],
  })

/**
 * @param {import("../../scripts/lib/planRules.mjs").PlanProblem[]} problems
 * @returns {string[]} "F1 4.2,4.3: text"
 */
export const describe = (problems) =>
  problems.map(
    ({ rule, leafIds, text }) => `${rule} ${leafIds.join(",")}: ${text}`,
  )

/**
 * @param {import("../../scripts/lib/plan.mjs").Plan} plan
 * @param {Partial<import("../../scripts/lib/planRules.mjs").PlanFacts>} [factChanges]
 */
export const listProblems = (plan, factChanges) =>
  describe(listPlanProblems(plan, buildFacts(factChanges)))

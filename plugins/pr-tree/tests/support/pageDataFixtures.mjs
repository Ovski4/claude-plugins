// @ts-check
// What the page receives for the fixtures' plan, as `pr-tree snapshot` would write it.
import { buildPlanPageData } from "../../scripts/lib/planPageData.mjs"
import { buildSettings } from "./leafFactsFixtures.mjs"
import { buildPlan } from "./planFixtures.mjs"

/**
 * @param {object} [options]
 * @param {import("../../scripts/lib/plan.mjs").Plan} [options.plan]
 * @param {import("../../scripts/lib/planRules.mjs").PlanProblem[]} [options.problems]
 * @param {import("../../scripts/lib/planRules.mjs").PlanProblem[]} [options.warnings]
 * @returns {import("../../scripts/lib/planPageData.mjs").PlanPageData}
 */
export const buildPageData = ({
  plan = buildPlan(),
  problems = [],
  warnings = [],
} = {}) =>
  buildPlanPageData({
    plan,
    settings: buildSettings({
      tools: { "claude-code": { steps: {} }, codex: { steps: {} } },
    }),
    render: {
      at: "2026-11-26T10:00:00.000Z",
      planHash: "0f3a",
      problems,
      warnings,
      leavesDecidedByDeveloper: [],
    },
    briefOfLeaf: Object.fromEntries(
      plan.leaves.map((leaf) => [
        leaf.id,
        `The brief of the leaf ${leaf.id}.\n`,
      ]),
    ),
    specsSources: [
      {
        file: "sources/specs/editor-modes.md",
        approvedOn: "2026-11-26",
        sha256: "d5a5",
        components: [],
      },
    ],
  })

// @ts-check
// What the page receives for the fixtures' plan, as `pr-tree snapshot` would write it.
import { buildPlanPageData } from "../../scripts/lib/planPageData.mjs"
import { buildSettings } from "./leafFactsFixtures.mjs"
import { buildPlan } from "./planFixtures.mjs"

/** A question of the plan about the fixtures' leaf 4.2, without an answer. */
export const QUESTION_ABOUT_DAY_TIMELINE = {
  id: "p1",
  about: ["4.2"],
  text: "Does the timeline keep its 24 columns on a phone?",
  options: ["Yes", "No, 12"],
}
/** A rule the fixtures' leaf 4.2 breaks, as `plan render` keeps it. */
export const PROBLEM_OF_DAY_TIMELINE = {
  rule: "L3",
  leafIds: ["4.2"],
  subject: "500",
  text: "the leaf 4.2 is estimated at 500 lines, over the target of 300: split it",
}

/**
 * @param {object} [options]
 * @param {import("../../scripts/lib/plan.mjs").Plan} [options.plan]
 * @param {import("../../scripts/lib/planRules.mjs").PlanProblem[]} [options.problems]
 * @param {import("../../scripts/lib/planRules.mjs").PlanProblem[]} [options.warnings]
 * @param {Record<string, string>} [options.briefOfLeaf] the briefs that differ from the
 *   fixtures' own
 * @returns {import("../../scripts/lib/planPageData.mjs").PlanPageData}
 */
export const buildPageData = ({
  plan = buildPlan(),
  problems = [],
  warnings = [],
  briefOfLeaf = {},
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
    briefOfLeaf: {
      ...Object.fromEntries(
        plan.leaves.map((leaf) => [
          leaf.id,
          `The brief of the leaf ${leaf.id}.\n`,
        ]),
      ),
      ...briefOfLeaf,
    },
    specsSources: [
      {
        file: "sources/specs/editor-modes.md",
        approvedOn: "2026-11-26",
        sha256: "d5a5",
        components: [],
      },
    ],
  })

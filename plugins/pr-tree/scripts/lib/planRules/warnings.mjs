// @ts-check
// What is worth a second look in a plan and does not hold its approval back.
import { keepProblems } from "../commandFailure.mjs"
import { listRepeatedValues } from "../shape.mjs"

// Under this estimate a leaf that is no contract may be too small to be worth a PR.
const SMALL_LEAF_LINES = 20

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
export function listWarnings({ plan, facts }) {
  const lanesWithSeveralLeaves = listRepeatedValues(
    plan.leaves.map((leaf) => leaf.lane),
  )
  return plan.leaves.flatMap((leaf) => {
    const packagePath = facts.settings.packages[leaf.package]?.path
    /**
     * @param {string} rule
     * @param {string} subject
     * @param {string} text
     */
    const warning = (rule, subject, text) => ({
      rule,
      leafIds: [leaf.id],
      subject,
      text,
    })
    return keepProblems([
      leaf.kind !== "contract" &&
        leaf.estimateLines < SMALL_LEAF_LINES &&
        warning(
          "small-leaf",
          String(leaf.estimateLines),
          `the leaf ${leaf.id} is estimated at ${leaf.estimateLines} lines: it may be merged with another leaf`,
        ),
      !lanesWithSeveralLeaves.includes(leaf.lane) &&
        warning(
          "lane-with-one-leaf",
          leaf.lane,
          `the lane "${leaf.lane}" has a single leaf, ${leaf.id}`,
        ),
      ...(packagePath === undefined ? [] : leaf.owns).map(
        ({ path, change }) =>
          change === "modify" &&
          !path.startsWith(`${packagePath}/`) &&
          warning(
            "modify-outside-package",
            path,
            `the leaf ${leaf.id} modifies ${path}, outside its package ${leaf.package} (${packagePath})`,
          ),
      ),
    ])
  })
}

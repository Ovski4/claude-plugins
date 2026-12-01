// @ts-check
// What the page draws of a story's plan, read from its plan folder: for the page written
// as a file and for the one the server answers with.
import { hashPlan } from "./approval.mjs"
import { readBrief } from "./briefFiles.mjs"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "./commandFailure.mjs"
import { buildPlanPageData } from "./planPageData.mjs"
import { readPlanRender } from "./planRender.mjs"
import { readSpecsSources } from "./planSources.mjs"

/**
 * @param {object} input
 * @param {string} input.story the story's key, for the command a refusal names
 * @param {string} input.planFolder
 * @param {import("./plan.mjs").Plan} input.plan
 * @param {import("./settings.mjs").Settings} input.settings
 * @returns {import("./planPageData.mjs").PlanPageData}
 * @throws {CommandFailure} when the plan changed since it was last rendered, or never
 *   was: the page shows the broken rules of the render, which must be those of the plan
 *   as it is
 */
export function readPlanPageData({ story, planFolder, plan, settings }) {
  const render = readPlanRender(planFolder)
  if (render?.planHash !== hashPlan(plan))
    throw new CommandFailure(
      `plan.json ${render ? "changed since it was last rendered" : "was never rendered"}: run pr-tree plan render ${story} first, so that the page shows the plan as it is.`,
      EXIT_CODE_NOT_USABLE,
    )
  return buildPlanPageData({
    plan,
    settings,
    render,
    briefOfLeaf: Object.fromEntries(
      plan.leaves.map((leaf) => [leaf.id, readBrief(planFolder, leaf.id)]),
    ),
    specsSources: readSpecsSources(planFolder),
  })
}

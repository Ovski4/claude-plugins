// @ts-check
// What the page draws of a story's plan, read from its plan folder: for the page written
// as a file and for the one the server answers with.
import { hashPlan } from "./approval.mjs"
import { listLeavesWithEditedBrief, readBrief } from "./briefFiles.mjs"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "./commandFailure.mjs"
import { buildPlanPageData } from "./planPageData.mjs"
import { readApprovedPlan, readPlanRender } from "./planRender.mjs"
import { readSpecsSources } from "./planSources.mjs"
import { INTEGRATION_STEPS } from "./integrationSteps.mjs"
import { listStepsForPage } from "./stepCatalog.mjs"

/**
 * @typedef {object} FollowPageData what the Follow view of the page draws
 * @property {import("./computeState.mjs").State | null} state the state of the plan
 *   when the page was written; null in a page a server gives, which receives it live
 * @property {string | null} token what the page's requests to its server carry; null in
 *   a page written as a file, which is not live
 * @property {string | null} plansIndexHref the address of the list of the clone's plans,
 *   when the server that gives the page has one; null otherwise, and in a page written
 *   as a file
 * @property {string} mainBranch the repo's main branch
 * @property {import("./stepCatalog.mjs").PageStep[]} steps the steps of a leaf, in order
 * @property {{ id: string, label: { en: string, fr: string } }[]} integrationSteps the
 *   steps of a feature branch, in order
 */
/**
 * @typedef {import("./planPageData.mjs").PlanPageData & { follow: FollowPageData }} PageData
 * Everything the page draws: the plan, and how it is followed.
 */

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
  const briefOfLeaf = Object.fromEntries(
    plan.leaves.map((leaf) => [leaf.id, readBrief(planFolder, leaf.id)]),
  )
  return buildPlanPageData({
    plan,
    settings,
    render,
    briefOfLeaf,
    leafIdsWithEditedBrief: listLeavesWithEditedBrief(planFolder, briefOfLeaf),
    specsSources: readSpecsSources(planFolder),
    approvedPlan: readApprovedPlan(planFolder),
  })
}

/**
 * @param {object} input
 * @param {import("./planPageData.mjs").PlanPageData} input.planPageData
 * @param {import("./settings.mjs").Settings} input.settings
 * @param {import("./computeState.mjs").State | null} input.state
 * @param {string | null} input.token
 * @param {string | null} [input.plansIndexHref]
 * @returns {PageData}
 */
export const addFollowToPageData = ({
  planPageData,
  settings,
  state,
  token,
  plansIndexHref = null,
}) => ({
  ...planPageData,
  follow: {
    state,
    token,
    plansIndexHref,
    mainBranch: settings.mainBranch,
    steps: listStepsForPage(settings.steps),
    integrationSteps: INTEGRATION_STEPS.map(({ id, label }) => ({ id, label })),
  },
})

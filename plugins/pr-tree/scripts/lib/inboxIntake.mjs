// @ts-check
// Taking in what the developer gave, from the page or from the chat: every item is
// checked, its shape then what it says against the plan, and they are kept only when
// all of them hold.
import { EXIT_CODE_NOT_USABLE, failOnProblems } from "./commandFailure.mjs"
import { listGivenItemProblems, writeInboxItem } from "./inbox.mjs"
import { listItemProblemsAgainstPlan } from "./inboxRules.mjs"
import { readPlanRender } from "./planRender.mjs"

/**
 * @param {object} input
 * @param {unknown[]} input.givens the items as given, one or several
 * @param {"page" | "chat"} input.via
 * @param {import("./settings.mjs").Settings} input.settings
 * @param {string} input.planFolder
 * @param {import("./plan.mjs").Plan} input.plan
 * @param {() => import("./computeState.mjs").State} input.readState gives the state of
 *   the plan; called only when an item needs it
 * @returns {import("./inbox.mjs").InboxItem[]} the items kept, in the order given
 * @throws {import("./commandFailure.mjs").CommandFailure} when an item is refused, with
 *   every reason: nothing is kept then
 */
export function keepGivenItems({
  givens,
  via,
  settings,
  planFolder,
  plan,
  readState,
}) {
  const planAsItIs = {
    plan,
    toolNames: Object.keys(settings.tools),
    render: readPlanRender(planFolder),
    readState,
  }
  const problems = givens.flatMap((given, position) => {
    const shapeProblems = listGivenItemProblems(given)
    const problemsOfItem = shapeProblems.length
      ? shapeProblems
      : listItemProblemsAgainstPlan(
          /** @type {import("./inbox.mjs").GivenItem} */ (given),
          planAsItIs,
        )
    return problemsOfItem.map((problem) =>
      givens.length > 1 ? `item ${position + 1}: ${problem}` : problem,
    )
  })
  failOnProblems(
    givens.length > 1
      ? "The items are refused, and none was kept"
      : "The item is refused",
    problems,
    EXIT_CODE_NOT_USABLE,
  )
  const now = new Date().toISOString()
  return givens.map((given) =>
    writeInboxItem(
      planFolder,
      /** @type {import("./inbox.mjs").GivenItem} */ (given),
      via,
      now,
    ),
  )
}

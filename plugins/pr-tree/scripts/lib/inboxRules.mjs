// @ts-check
// What an inbox item says against the plan it is given for: an item the plan or its
// state contradicts is refused before it is kept, with every reason, so that the
// orchestrator never finds in the inbox something it cannot act on. Pure.
import { findApprovalState, hashPlan } from "./approval.mjs"
import { keepProblems } from "./commandFailure.mjs"
import { listLeavesOfState } from "./computeState.mjs"
import { listRepeatedValues } from "./shape.mjs"

/**
 * @typedef {object} PlanAsItIs what an item is checked against
 * @property {import("./plan.mjs").Plan} plan
 * @property {string[]} toolNames the AI tools of the repo's settings
 * @property {import("./planRender.mjs").PlanRender | null} render the last render of the
 *   plan; null when it never was
 * @property {() => import("./computeState.mjs").State} readState reads the state of the
 *   plan, which asks Git and may ask GitHub: called only for the items that need it
 */

/** @type {Record<import("./inbox.mjs").InboxType, (given: any, planAsItIs: PlanAsItIs) => (string | false)[]>} */
const PROBLEMS_OF_TYPE = {
  "plan-correction": ({ leaf }, { plan }) => [
    leaf !== undefined &&
      !plan.leaves.some((each) => each.id === leaf) &&
      `the plan has no leaf "${leaf}"`,
  ],
  "plan-setting": ({ setting, value }, { toolNames }) => [
    setting === "tool"
      ? !toolNames.includes(value) &&
        `the tool "${value}" is not one of the settings': ${toolNames.join(", ")}`
      : !(Number.isInteger(value) && value >= 1) &&
        `${setting} must be a whole number, 1 or more`,
  ],
  "plan-answer": ({ question, option, words }, { plan }) => {
    const asked = plan.questions.find((each) => each.id === question)
    return [
      !asked && `the plan has no question "${question}"`,
      asked?.answer !== undefined &&
        `the question ${question} is answered already`,
      option === undefined &&
        words === undefined &&
        "an answer is an option, the developer's own words, or both",
      asked !== undefined &&
        option !== undefined &&
        option >= asked.options.length &&
        `the question ${question} has ${asked.options.length} options, counted from 0: none is at ${option}`,
    ]
  },
  "plan-approved": ({ planHash }, { plan, render }) => {
    const currentHash = hashPlan(plan)
    return [
      findApprovalState(plan) === "approved" && "the plan is approved already",
      planHash !== currentHash &&
        "the plan changed since the page showed it: read it again, then approve it",
      render?.planHash !== currentHash &&
        "the plan was not rendered as it is: its rules were not checked",
      render?.planHash === currentHash &&
        render.problems.length > 0 &&
        `the plan breaks ${render.problems.length} rule(s)`,
    ]
  },
  "wave-picked": ({ leaves }, { readState }) => {
    const state = readState()
    const leavesOfState = listLeavesOfState(state)
    const freeSlots = state.slots.total - state.slots.taken
    return [
      ...listRepeatedValues(leaves).map(
        (leafId) => `the leaf ${leafId} is picked twice`,
      ),
      ...leaves.map((/** @type {string} */ leafId) => {
        const leaf = leavesOfState.find((each) => each.id === leafId)
        if (!leaf) return `the plan has no leaf "${leafId}"`
        return (
          leaf.status !== "launchable" &&
          `the leaf ${leafId} cannot be launched now: its status is "${leaf.status}"`
        )
      }),
      leaves.length > freeSlots &&
        `${leaves.length} leaves are picked for ${freeSlots} free slot(s)`,
    ]
  },
  "changes-requested": ({ leaf: leafId }, { readState }) => {
    const leaf = listLeavesOfState(readState()).find(
      (each) => each.id === leafId,
    )
    if (!leaf) return [`the plan has no leaf "${leafId}"`]
    return [
      leaf.pr === null && `the leaf ${leafId} has no pull request to change`,
      leaf.launch.live &&
        `an agent is still at work on the leaf ${leafId}: ask once it finished`,
      leaf.status === "merged" &&
        `the pull request of the leaf ${leafId} is merged: what is left goes to another leaf`,
    ]
  },
}

/**
 * @param {import("./inbox.mjs").GivenItem} given an item of the right shape
 * @param {PlanAsItIs} planAsItIs
 * @returns {string[]} why the item cannot be kept; none when it can
 */
export const listItemProblemsAgainstPlan = (given, planAsItIs) =>
  keepProblems(PROBLEMS_OF_TYPE[given.type](given, planAsItIs))

const TYPES_CHECKED_AGAINST_STATE = ["wave-picked", "changes-requested"]

/**
 * @param {unknown} given an item as given, of any shape
 * @returns {boolean} whether checking it reads the state of the plan
 */
export const isCheckedAgainstState = (given) =>
  TYPES_CHECKED_AGAINST_STATE.includes(
    /** @type {{ type?: string } | null} */ (given)?.type ?? "",
  )

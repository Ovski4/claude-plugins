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
 * @property {import("./questions.mjs").Question[]} questions the questions of the
 *   plan's leaves
 * @property {import("./computeState.mjs").State | null} state the state of the plan,
 *   which costs a reading of Git and maybe of GitHub; null while it was not read: the
 *   rules that need it then say nothing
 */

/**
 * @param {{ option?: number, words?: string }} answer
 * @param {string} questionId
 * @param {string[]} [options] those of the question, when it is known
 * @returns {(string | false)[]} what is wrong with an answer, whatever asked the question
 */
const listAnswerProblems = ({ option, words }, questionId, options) => [
  option === undefined &&
    words === undefined &&
    "an answer is an option, the developer's own words, or both",
  options !== undefined &&
    option !== undefined &&
    option >= options.length &&
    `the question ${questionId} has ${options.length} options, counted from 0: none is at ${option}`,
]

/**
 * The rule of each type: what makes an item of that type one the orchestrator could
 * not act on. `readsState`: the rule needs the state of the plan.
 * @type {Record<import("./inbox.mjs").InboxType, { readsState: boolean, listProblems: (given: any, planAsItIs: PlanAsItIs & { state: any }) => (string | false)[] }>}
 */
const RULE_OF_TYPE = {
  "plan-correction": {
    readsState: false,
    listProblems: ({ leaf }, { plan }) => [
      leaf !== undefined &&
        !plan.leaves.some((each) => each.id === leaf) &&
        `the plan has no leaf "${leaf}"`,
    ],
  },
  "plan-setting": {
    readsState: false,
    listProblems: ({ setting, value }, { toolNames }) =>
      setting === "agentsPerWave"
        ? [
            "the number of agents at a time is not a setting of the plan: it is the developer's preference agentsAtATime",
          ]
        : [
            setting === "tool"
              ? !toolNames.includes(value) &&
                `the tool "${value}" is not one of the settings': ${toolNames.join(", ")}`
              : !(Number.isInteger(value) && value >= 1) &&
                `${setting} must be a whole number, 1 or more`,
          ],
  },
  "plan-answer": {
    readsState: false,
    listProblems: ({ question, option, words }, { plan }) => {
      const asked = plan.questions.find((each) => each.id === question)
      return [
        !asked && `the plan has no question "${question}"`,
        ...listAnswerProblems({ option, words }, question, asked?.options),
      ]
    },
  },
  "plan-approved": {
    readsState: false,
    listProblems: ({ planHash, authorization }, { plan, render }) => {
      const currentHash = hashPlan(plan)
      return [
        findApprovalState(plan) === "approved" &&
          "the plan is approved already",
        findApprovalState(plan) === "never-approved" &&
          authorization === undefined &&
          "the plan was never approved: its approval carries the developer's authorization",
        planHash !== currentHash &&
          "the plan changed since the page showed it: read it again, then approve it",
        render?.planHash !== currentHash &&
          "the plan was not rendered as it is: its rules were not checked",
        render?.planHash === currentHash &&
          render.problems.length > 0 &&
          `the plan breaks ${render.problems.length} rule(s)`,
      ]
    },
  },
  answer: {
    readsState: false,
    listProblems: ({ question, option, words }, { questions }) => {
      const asked = questions.find((each) => each.id === question)
      return [
        !asked && `no leaf asked a question "${question}"`,
        asked !== undefined &&
          asked.status !== "open" &&
          `the question ${question} is answered already`,
        ...listAnswerProblems({ option, words }, question, asked?.options),
      ]
    },
  },
  "wave-picked": {
    readsState: true,
    listProblems: ({ leaves }, { plan, state }) => {
      const leavesOfState = listLeavesOfState(state)
      const freeSlots = state.slots.total - state.slots.taken
      /** @param {(leafId: string) => boolean} isHolder */
      const listResourcesOf = (isHolder) =>
        plan.leaves
          .filter((leaf) => isHolder(leaf.id))
          .flatMap((leaf) => leaf.uses)
      const resourcesOfAgentsAtWork = listResourcesOf((leafId) =>
        leavesOfState.some((leaf) => leaf.id === leafId && leaf.launch.live),
      )
      const resourcesOfPick = listResourcesOf((leafId) =>
        leaves.includes(leafId),
      )
      return [
        state.waitingInInbox.leavesOfWavePicked.length > 0 &&
          "a pick of leaves to launch already waits for the orchestrator",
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
        // One agent at a time uses an exclusive resource: `launch` would refuse the
        // second leaf.
        ...listRepeatedValues(resourcesOfPick).map(
          (resource) => `several picked leaves use "${resource}"`,
        ),
        ...[...new Set(resourcesOfPick)]
          .filter((resource) => resourcesOfAgentsAtWork.includes(resource))
          .map(
            (resource) =>
              `a picked leaf uses "${resource}", which an agent at work holds`,
          ),
      ]
    },
  },
  "changes-requested": {
    readsState: true,
    listProblems: ({ leaf: leafId }, { state }) => {
      const leaf = listLeavesOfState(state).find((each) => each.id === leafId)
      if (!leaf) return [`the plan has no leaf "${leafId}"`]
      return [
        state.waitingInInbox.leavesWithChangesRequested.includes(leafId) &&
          `changes asked on the leaf ${leafId} already wait for the orchestrator`,
        leaf.pr === null && `the leaf ${leafId} has no pull request to change`,
        leaf.launch.live &&
          `an agent is still at work on the leaf ${leafId}: ask once it finished`,
        leaf.status === "merged" &&
          `the pull request of the leaf ${leafId} is merged: what is left goes to another leaf`,
      ]
    },
  },
}

/**
 * @param {import("./inbox.mjs").GivenItem} given an item of the right shape
 * @returns {boolean} whether checking it needs the state of the plan
 */
export const isCheckedAgainstState = (given) =>
  RULE_OF_TYPE[given.type].readsState

/**
 * @param {import("./inbox.mjs").GivenItem} given an item of the right shape
 * @param {PlanAsItIs} planAsItIs
 * @returns {string[]} why the item cannot be kept; none when it can, and none from a
 *   rule that needs the state while the state was not read
 */
export function listItemProblemsAgainstPlan(given, planAsItIs) {
  const rule = RULE_OF_TYPE[given.type]
  return rule.readsState && planAsItIs.state === null
    ? []
    : keepProblems(rule.listProblems(given, planAsItIs))
}

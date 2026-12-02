// @ts-check
// Whether a leaf may be launched now, and in which slot: decided from the state of its
// plan. Pure.
import { keepProblems } from "./commandFailure.mjs"
import { listLeavesOfState } from "./computeState.mjs"

/**
 * @param {import("./computeState.mjs").State} state
 * @returns {import("./computeState.mjs").LeafState[]} the leaves an agent is at work on
 */
const listLeavesWithLiveLaunch = (state) =>
  listLeavesOfState(state).filter((leaf) => leaf.launch.live)

/**
 * @param {import("./computeState.mjs").State} state
 * @returns {number} the first slot no agent at work holds, from 0
 */
export function findFreeSlot(state) {
  const takenSlots = listLeavesWithLiveLaunch(state).map(
    (leaf) => leaf.launch.slot,
  )
  let slot = 0
  while (takenSlots.includes(slot)) slot += 1
  return slot
}

/**
 * @param {import("./computeState.mjs").LeafState} leafState
 * @param {import("./launches.mjs").Launch["kind"]} kind
 * @returns {(string | false)[]} why the leaf itself is not where such a launch finds
 *   it; false for a reason that does not hold
 */
const listProblemsOfLeaf = (leafState, kind) =>
  kind === "follow-up"
    ? [
        leafState.launch.since === null &&
          "it was never launched: a follow-up takes up a leaf whose agent finished",
        leafState.launch.live &&
          "its agent is still at work: a follow-up waits for its report, or for its launch to be ended",
        leafState.status === "merged" &&
          "its pull request is merged: what is left goes to another leaf",
      ]
    : [
        leafState.status === "planned" &&
          "the plan is not approved, or changed since its approval",
        leafState.status === "blocked" &&
          `it needs leaves that are not merged yet: ${leafState.needs
            .filter((need) => !need.met)
            .map((need) => need.leaf)
            .join(", ")}`,
        !["planned", "blocked", "launchable"].includes(leafState.status) &&
          `it was launched already (its status is "${leafState.status}"): a leaf is launched once`,
      ]

/**
 * @param {object} facts
 * @param {import("./plan.mjs").Plan} facts.plan
 * @param {import("./plan.mjs").Leaf} facts.leaf the leaf to launch
 * @param {import("./computeState.mjs").State} facts.state the state of the plan, now
 * @param {import("./launches.mjs").Launch["kind"]} facts.kind `first-run`: the leaf
 *   starts. `follow-up`: an agent takes up a leaf whose agent finished
 * @returns {string[]} why the leaf cannot be launched now, each reason readable alone;
 *   none when it can
 */
export function listLaunchProblems({ plan, leaf, state, kind }) {
  const leafState = /** @type {import("./computeState.mjs").LeafState} */ (
    listLeavesOfState(state).find((each) => each.id === leaf.id)
  )
  const liveLeafIds = listLeavesWithLiveLaunch(state).map((each) => each.id)
  const resourcesHeld = plan.leaves
    .filter((each) => liveLeafIds.includes(each.id))
    .flatMap((each) => each.uses.map((resource) => ({ resource, by: each.id })))
  const { agentsPerWave } = plan.settings
  return keepProblems([
    ...listProblemsOfLeaf(leafState, kind),
    liveLeafIds.length >= agentsPerWave &&
      `every slot is taken: ${liveLeafIds.length} agent(s) at work (${liveLeafIds.join(", ")}) for ${agentsPerWave} agent(s) per wave`,
    ...resourcesHeld
      .filter(({ resource }) => leaf.uses.includes(resource))
      .map(
        ({ resource, by }) =>
          `it uses "${resource}", which the leaf ${by} holds while its agent works`,
      ),
  ])
}

// @ts-check
// Where a leaf stands among the leaves of its plan, for the rules that read its pull
// request: the branch it must target, the branch of the leaf it is stacked on, and
// which of the leaves it needs are merged. Pure.
import { findBranchOfLaunchedLeaf } from "./launches.mjs"
import { buildLeafBranchName } from "./targetBranches.mjs"

/**
 * @typedef {object} LeafPlace
 * @property {string} targetBranch the branch the leaf's pull request ends on:
 *   "feature/NC-1520", or the main branch
 * @property {string | null} parentBranch for a stacked leaf, the branch of the leaf it
 *   is stacked on, which its pull request targets until that leaf is merged; null for a
 *   leaf that is not stacked
 * @property {string[]} neededLeafIdsAwaited the leaves it needs, directly, that it still
 *   waits for: their pull request is not merged, and the developer did not give them
 *   up; the leaf it is stacked on is one of those it needs
 */

/**
 * @param {object} facts
 * @param {import("./plan.mjs").Leaf} facts.leaf a leaf of the plan
 * @param {import("./plan.mjs").Plan} facts.plan
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {Record<string, import("./targetBranches.mjs").TargetBranch>} facts.targetOfLeaf
 *   per leaf id, the branch its pull request targets (findTargetBranchOfEachLeaf)
 * @param {import("./launches.mjs").Launch[]} facts.launchesOfPlan
 * @param {string[]} facts.mergedLeafIds the leaves whose pull request is known to be
 *   merged
 * @param {string[]} facts.cancelledLeafIds the leaves the developer gave up
 * @returns {LeafPlace}
 */
export function findLeafPlace({
  leaf,
  plan,
  settings,
  targetOfLeaf,
  launchesOfPlan,
  mergedLeafIds,
  cancelledLeafIds,
}) {
  const parentLeaf = plan.leaves.find((each) => each.id === leaf.stackedOn)
  return {
    targetBranch: targetOfLeaf[leaf.id].branch,
    // The branch the parent was launched on, or the one it will get.
    parentBranch: parentLeaf
      ? (findBranchOfLaunchedLeaf(launchesOfPlan, parentLeaf.id) ??
        buildLeafBranchName(parentLeaf, plan.story, settings))
      : null,
    neededLeafIdsAwaited: leaf.needs.filter(
      (leafId) =>
        !mergedLeafIds.includes(leafId) && !cancelledLeafIds.includes(leafId),
    ),
  }
}

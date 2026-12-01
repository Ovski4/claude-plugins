// @ts-check
// Where a leaf stands among the leaves of its plan, for the rules that read its pull
// request: the branch it must target, the branch of the leaf it is stacked on, and
// which of the leaves it needs are merged. Pure.
import {
  buildLeafBranchName,
  findTargetBranchOfEachLeaf,
  findTargetBranches,
} from "./targetBranches.mjs"

/**
 * @typedef {object} LeafPlace
 * @property {string} targetBranch the branch the leaf's pull request ends on:
 *   "feature/NC-1520", or the main branch
 * @property {string | null} parentBranch for a stacked leaf, the branch of the leaf it
 *   is stacked on, which its pull request targets until that leaf is merged; null for a
 *   leaf that is not stacked
 * @property {boolean} isParentMerged whether the leaf it is stacked on is merged; false
 *   for a leaf that is not stacked
 * @property {string[]} neededLeafIdsNotMerged the leaves it needs, directly, whose pull
 *   request is not merged
 */

/**
 * @param {import("./plan.mjs").Plan} plan
 * @param {import("./settings.mjs").Settings} settings
 * @param {Record<string, import("./leafFacts.mjs").LeafFacts>} factsOfLeaves per leaf
 *   id; a leaf missing there is taken as not launched
 * @param {import("./plan.mjs").Leaf} leaf a leaf of the plan
 * @returns {LeafPlace}
 */
export function findLeafPlace(plan, settings, factsOfLeaves, leaf) {
  /** @param {string} leafId */
  const isMerged = (leafId) => factsOfLeaves[leafId]?.pr?.state === "merged"
  const parentLeaf = plan.leaves.find((each) => each.id === leaf.stackedOn)
  return {
    targetBranch: findTargetBranchOfEachLeaf(
      findTargetBranches(plan, settings),
    )[leaf.id].branch,
    parentBranch: parentLeaf
      ? (factsOfLeaves[parentLeaf.id]?.launches.at(-1)?.branch ??
        buildLeafBranchName(parentLeaf, settings))
      : null,
    isParentMerged: parentLeaf !== undefined && isMerged(parentLeaf.id),
    neededLeafIdsNotMerged: leaf.needs.filter((leafId) => !isMerged(leafId)),
  }
}

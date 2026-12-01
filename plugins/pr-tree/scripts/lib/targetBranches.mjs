// @ts-check
// The branch each leaf's PR targets, computed from the leaves' tickets and never written
// by a model: a feature branch that gathers several leaves before one PR takes it to the
// main branch, or the main branch itself.

/**
 * @typedef {"sub-task-with-several-leaves" | "story-branch" | "main"} TargetReason
 * Why the leaves of a group target their branch.
 * `sub-task-with-several-leaves`: the feature branch of a sub-task that has two leaves or
 * more. `story-branch`: the feature branch of the story, when every sub-task has a single
 * leaf. `main`: the main branch, for a leaf that would otherwise be alone on a feature
 * branch, which would mean two PRs for one leaf.
 */
/**
 * @typedef {object} TargetBranch a group of the tree: the leaves whose PRs target one branch
 * @property {string} branch "feature/NC-1520", or the main branch
 * @property {TargetReason} reason
 * @property {string | null} ticket the ticket the feature branch is named after; null
 *   for the main branch
 * @property {string[]} leafIds in the plan's order
 */

/**
 * @param {string} branchPattern "feature/<ticket>" or "<ticket>-<slug>"
 * @param {{ ticket: string, slug?: string }} names
 */
const fillBranchPattern = (branchPattern, { ticket, slug = "" }) =>
  branchPattern.replaceAll("<ticket>", ticket).replaceAll("<slug>", slug)

/**
 * @param {{ ticket: string, slug: string }} leaf
 * @param {{ branchPatterns: { leaf: string } }} settings
 * @returns {string} the leaf's own branch: "NC-1520-day-header"
 */
export const buildLeafBranchName = (leaf, settings) =>
  fillBranchPattern(settings.branchPatterns.leaf, leaf)

/**
 * The target branches of a plan, feature branches first in the order their first leaf
 * comes in the plan, the main branch last.
 * @param {{ story: { key: string }, leaves: { id: string, ticket: string }[] }} plan
 * @param {{ mainBranch: string, branchPatterns: { feature: string } }} settings
 * @returns {TargetBranch[]}
 */
export function findTargetBranches(plan, settings) {
  /** @type {Map<string, string[]>} */
  const leafIdsBySubTask = new Map()
  for (const leaf of plan.leaves)
    if (leaf.ticket !== plan.story.key)
      leafIdsBySubTask.set(leaf.ticket, [
        ...(leafIdsBySubTask.get(leaf.ticket) ?? []),
        leaf.id,
      ])
  const subTasksWithSeveralLeaves = [...leafIdsBySubTask]
    .filter(([, leafIds]) => leafIds.length > 1)
    .map(([subTask]) => subTask)
  // One branch for the story only when sub-tasks exist and each has a single leaf: with
  // one sub-task leaf alone, the branch would add a PR and gather nothing.
  const hasStoryBranch =
    subTasksWithSeveralLeaves.length === 0 && leafIdsBySubTask.size > 1

  /** @param {string} ticket */
  const buildFeatureBranch = (ticket) =>
    fillBranchPattern(settings.branchPatterns.feature, { ticket })
  /** @type {TargetBranch[]} */
  const featureBranches = hasStoryBranch
    ? [
        {
          branch: buildFeatureBranch(plan.story.key),
          reason: "story-branch",
          ticket: plan.story.key,
          leafIds: plan.leaves.map((leaf) => leaf.id),
        },
      ]
    : subTasksWithSeveralLeaves.map((subTask) => ({
        branch: buildFeatureBranch(subTask),
        reason: "sub-task-with-several-leaves",
        ticket: subTask,
        leafIds: /** @type {string[]} */ (leafIdsBySubTask.get(subTask)),
      }))
  const leafIdsOnFeatureBranch = featureBranches.flatMap(
    (targetBranch) => targetBranch.leafIds,
  )
  const leafIdsToMain = plan.leaves
    .map((leaf) => leaf.id)
    .filter((leafId) => !leafIdsOnFeatureBranch.includes(leafId))
  return [
    ...featureBranches,
    ...(leafIdsToMain.length
      ? [
          {
            branch: settings.mainBranch,
            reason: /** @type {const} */ ("main"),
            ticket: null,
            leafIds: leafIdsToMain,
          },
        ]
      : []),
  ]
}

/**
 * @param {TargetBranch[]} targetBranches
 * @returns {Record<string, TargetBranch>} per leaf id, the branch its PR targets
 */
export const findTargetBranchOfEachLeaf = (targetBranches) =>
  Object.fromEntries(
    targetBranches.flatMap((targetBranch) =>
      targetBranch.leafIds.map((leafId) => [leafId, targetBranch]),
    ),
  )

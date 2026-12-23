// @ts-check
// The branch each leaf's PR targets, computed from the leaves' tickets and never written
// by a model: a feature branch that gathers several leaves before one PR takes it to the
// main branch, or the main branch itself.

/**
 * @typedef {"story" | "sub-task"} TargetsChoice
 * Where a plan sends its leaves' PRs, chosen in the plan's settings.
 * `story`: every leaf's PR targets the story's feature branch, and one PR takes the story
 * to the main branch. `sub-task`: a sub-task with several leaves gets its own feature
 * branch, the other leaves target the story's branch or the main branch; more PRs to
 * merge, but a sub-task reaches the main branch without waiting for the rest of the story.
 */
/** @type {TargetsChoice[]} */
export const TARGETS_CHOICES = ["story", "sub-task"]
/** @type {TargetsChoice} the choice of a plan whose settings name none */
export const DEFAULT_TARGETS = "story"

/** @param {{ targets?: TargetsChoice }} planSettings */
export const readTargetsChoice = (planSettings) =>
  planSettings.targets ?? DEFAULT_TARGETS

/**
 * @typedef {"story" | "sub-task-with-several-leaves" | "story-branch" | "main"} TargetReason
 * Why the leaves of a group target their branch.
 * `story`: the feature branch of the story, the plan sending every leaf there.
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
 * @param {string} branchPattern "feature/<ticket>", "<ticket>-<slug>" or
 *   "<story>-<slug>"
 * @param {{ story: string, ticket: string, slug?: string }} names `story`: the story's
 *   key; `ticket`: the leaf's ticket, or the one the feature branch is named after
 */
const fillBranchPattern = (branchPattern, { story, ticket, slug = "" }) =>
  branchPattern
    .replaceAll("<story>", story)
    .replaceAll("<ticket>", ticket)
    .replaceAll("<slug>", slug)

/**
 * @param {{ ticket: string, slug: string }} leaf
 * @param {{ key: string }} story
 * @param {{ branchPatterns: { leaf: string } }} settings
 * @returns {string} the leaf's own branch: "NC-1520-day-header"
 */
export const buildLeafBranchName = (leaf, story, settings) =>
  fillBranchPattern(settings.branchPatterns.leaf, { ...leaf, story: story.key })

/**
 * The target branches of a plan, feature branches first in the order their first leaf
 * comes in the plan, the main branch last.
 * @param {{ story: { key: string }, settings: { targets?: TargetsChoice }, leaves: { id: string, ticket: string }[] }} plan
 * @param {{ mainBranch: string, branchPatterns: { feature: string } }} settings
 * @returns {TargetBranch[]}
 */
export function findTargetBranches(plan, settings) {
  const allLeafIds = plan.leaves.map((leaf) => leaf.id)
  /** @param {string} ticket */
  const buildFeatureBranch = (ticket) =>
    fillBranchPattern(settings.branchPatterns.feature, {
      story: plan.story.key,
      ticket,
    })
  if (readTargetsChoice(plan.settings) === "story")
    // A single leaf goes to the main branch: a story branch would add a PR and gather nothing.
    return allLeafIds.length > 1
      ? [
          {
            branch: buildFeatureBranch(plan.story.key),
            reason: "story",
            ticket: plan.story.key,
            leafIds: allLeafIds,
          },
        ]
      : findTargetsOfLeavesToMain(allLeafIds, settings)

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
  /** @type {TargetBranch[]} */
  const featureBranches = hasStoryBranch
    ? [
        {
          branch: buildFeatureBranch(plan.story.key),
          reason: "story-branch",
          ticket: plan.story.key,
          leafIds: allLeafIds,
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
  return [
    ...featureBranches,
    ...findTargetsOfLeavesToMain(
      allLeafIds.filter((leafId) => !leafIdsOnFeatureBranch.includes(leafId)),
      settings,
    ),
  ]
}

/**
 * @param {string[]} leafIdsToMain
 * @param {{ mainBranch: string }} settings
 * @returns {TargetBranch[]} the main branch's group, or none when no leaf goes there
 */
const findTargetsOfLeavesToMain = (leafIdsToMain, settings) =>
  leafIdsToMain.length
    ? [
        {
          branch: settings.mainBranch,
          reason: "main",
          ticket: null,
          leafIds: leafIdsToMain,
        },
      ]
    : []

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

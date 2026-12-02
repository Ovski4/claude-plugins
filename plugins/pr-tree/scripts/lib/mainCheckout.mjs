// @ts-check
// Where a command works: the main checkout of the repo, whatever folder or worktree it
// is run from. The plans and the leaves' proofs are git-ignored, so they exist only
// there, and every command reads and writes them there.
import path from "node:path"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "./commandFailure.mjs"
import { readLeafGitFacts, readWorktreeState, tryGit } from "./gitFacts.mjs"
import { readLaunches } from "./launches.mjs"
import {
  listStoriesWithPlan,
  locateLeafFolder,
  locatePlanFolder,
  readPlan,
  readPlanIfUsable,
} from "./plan.mjs"
import { readSettings } from "./settings.mjs"
import { joinOrNone } from "./shape.mjs"

/**
 * @param {string} currentFolder the folder the command is run from
 * @returns {string} the absolute path of the main checkout
 */
export function findMainCheckout(currentFolder) {
  // The answer is relative to the current folder in the main checkout ("../.git") and
  // absolute in a worktree: resolving it covers both, on every version of Git.
  const commonGitFolder = tryGit(currentFolder, "rev-parse", "--git-common-dir")
  if (commonGitFolder === null)
    throw new CommandFailure(
      `${currentFolder} is not inside a Git repository: run pr-tree from the repo or from one of its worktrees.`,
      EXIT_CODE_NOT_USABLE,
    )
  return path.dirname(path.resolve(currentFolder, commonGitFolder))
}

/**
 * @typedef {object} CurrentLeaf the leaf an agent command works on
 * @property {string} story
 * @property {import("./plan.mjs").Plan} plan
 * @property {import("./plan.mjs").Leaf} leaf
 * @property {import("./launches.mjs").Launch} launch the last launch of the leaf
 * @property {import("./launches.mjs").Launch[]} launchesOfPlan every launch of the plan
 * @property {string} planFolder the folder of the story's plan, in the main checkout
 * @property {string} leafFolder where the leaf's proofs are kept, in the main checkout
 * @property {ReturnType<typeof readWorktreeState>} worktree
 * @property {import("./gitFacts.mjs").LeafGitFacts} git
 */

/**
 * The leaf of the branch checked out in the current folder, found in the launch
 * registers. Agent commands take no story and no leaf: both come from here.
 * @param {string} mainCheckout
 * @param {string} currentFolder
 * @returns {CurrentLeaf}
 */
function findCurrentLeaf(mainCheckout, currentFolder) {
  const worktree = readWorktreeState(currentFolder)
  for (const story of listStoriesWithPlan(mainCheckout)) {
    const planFolder = locatePlanFolder(mainCheckout, story)
    const launchesOfPlan = readLaunches(planFolder)
    const launch = launchesOfPlan.findLast(
      (each) => each.branch === worktree.branch,
    )
    if (!launch) continue
    const plan = readPlan(planFolder)
    const leaf = plan.leaves.find((each) => each.id === launch.leaf)
    const git = readLeafGitFacts(currentFolder, launch.branch, launch.base)
    const problems = keepProblems([
      !plan.approval && `the plan of ${story} is not approved`,
      !leaf && `the plan of ${story} has no leaf "${launch.leaf}"`,
      !git && `the base the branch was launched from is gone: ${launch.base}`,
    ])
    failOnProblems(
      `The branch ${worktree.branch} cannot be worked on`,
      problems,
      EXIT_CODE_NOT_USABLE,
    )
    return {
      story,
      plan,
      leaf: /** @type {import("./plan.mjs").Leaf} */ (leaf),
      launch,
      launchesOfPlan,
      planFolder,
      leafFolder: locateLeafFolder(planFolder, launch.leaf),
      worktree,
      git: /** @type {import("./gitFacts.mjs").LeafGitFacts} */ (git),
    }
  }
  throw new CommandFailure(
    `The branch "${worktree.branch}" is no leaf's: no launch of a plan recorded it. This command runs from the worktree of a launched leaf.`,
    EXIT_CODE_NOT_USABLE,
  )
}

/**
 * What every command an agent runs starts with: the main checkout, its settings, and the
 * leaf of the branch checked out in the current folder.
 * @param {string} currentFolder a folder of the leaf's worktree
 */
export function openCurrentLeaf(currentFolder) {
  const mainCheckout = findMainCheckout(currentFolder)
  const settings = readSettings(mainCheckout)
  return {
    mainCheckout,
    settings,
    ...findCurrentLeaf(mainCheckout, currentFolder),
  }
}

/**
 * What every command that takes a story starts with: the main checkout, its settings,
 * and the story's plan.
 * @param {string} currentFolder
 * @param {string} story as the command line gives it
 */
export function openStoryPlan(currentFolder, story) {
  const mainCheckout = findMainCheckout(currentFolder)
  const settings = readSettings(mainCheckout)
  const stories = listStoriesWithPlan(mainCheckout)
  // The story names a folder: only one that exists is taken.
  if (!stories.includes(story))
    throw new CommandFailure(
      `No plan for the story "${story}". Stories with a plan: ${joinOrNone(stories)}.`,
      EXIT_CODE_NOT_USABLE,
    )
  const planFolder = locatePlanFolder(mainCheckout, story)
  return { mainCheckout, settings, planFolder, plan: readPlan(planFolder) }
}

/**
 * @param {string} currentFolder
 * @param {string} leafId
 * @returns {string} the one story of the clone whose plan has a leaf of that id
 * @throws {CommandFailure} when no plan, or several, have such a leaf
 */
function findOnlyStoryWithLeaf(currentFolder, leafId) {
  const mainCheckout = findMainCheckout(currentFolder)
  const storiesWithLeaf = listStoriesWithPlan(mainCheckout).filter((story) =>
    readPlanIfUsable(locatePlanFolder(mainCheckout, story))?.leaves.some(
      (leaf) => leaf.id === leafId,
    ),
  )
  if (storiesWithLeaf.length !== 1)
    throw new CommandFailure(
      storiesWithLeaf.length
        ? `Several plans have a leaf "${leafId}": name the story with --story (${storiesWithLeaf.join(", ")}).`
        : `No plan of this clone has a leaf "${leafId}".`,
      EXIT_CODE_NOT_USABLE,
    )
  return storiesWithLeaf[0]
}

/**
 * What a command that takes a leaf starts with: the story the leaf is of, its plan, and
 * the leaf itself.
 * @param {string} currentFolder
 * @param {string} leafId as the command line gives it
 * @param {string} [storyGiven] the story, when the command line names it; else it is
 *   the one story of the clone whose plan has a leaf of that id
 * @throws {CommandFailure} when no plan, or several, have such a leaf
 */
export function openLeafOfPlan(currentFolder, leafId, storyGiven) {
  const story = storyGiven ?? findOnlyStoryWithLeaf(currentFolder, leafId)
  const storyPlan = openStoryPlan(currentFolder, story)
  const leaf = storyPlan.plan.leaves.find((each) => each.id === leafId)
  if (!leaf)
    throw new CommandFailure(
      `The plan of ${story} has no leaf "${leafId}". Its leaves: ${joinOrNone(storyPlan.plan.leaves.map((each) => each.id))}.`,
      EXIT_CODE_NOT_USABLE,
    )
  return { story, ...storyPlan, leaf }
}

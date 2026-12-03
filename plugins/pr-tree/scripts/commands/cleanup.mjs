// @ts-check
// pr-tree cleanup <leaf> [--story <story>]: removes from this clone the worktree and the
// local branch of a leaf whose pull request is merged. The remote branch is GitHub's to
// delete, and the leaf's folder in the plan stays: its proofs are still read.
import fs from "node:fs"
import path from "node:path"
import {
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import { readLeftInClone } from "../lib/factsOfPlan.mjs"
import {
  deleteLocalBranch,
  hasModifiedTrackedFiles,
  isCommitHeldBy,
  listIgnoredPaths,
  listUntrackedFiles,
  readWorktreeState,
  removeWorktree,
  runGit,
} from "../lib/gitFacts.mjs"
import { refreshPullRequestOrFail } from "../lib/githubCache.mjs"
import { findLastLaunchOfLeaf, readLaunches } from "../lib/launches.mjs"
import { openLeafOfPlan } from "../lib/mainCheckout.mjs"

/**
 * @param {string} folder
 * @param {string} folderAround
 * @returns {boolean} whether the first folder is the second one or inside it, links
 *   followed
 */
function isFolderInside(folder, folderAround) {
  const fromAround = path.relative(
    fs.realpathSync(folderAround),
    fs.realpathSync(folder),
  )
  return (
    fromAround !== ".." &&
    !fromAround.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(fromAround)
  )
}

/** @type {import("../cli.mjs").Command} */
export const cleanupCommand = {
  usage: "pr-tree cleanup <leaf> [--story <story>]",
  argumentCount: 1,
  options: ["story"],
  run([leafId], { currentFolder, print, options }) {
    const { story, mainCheckout, planFolder } = openLeafOfPlan(
      currentFolder,
      leafId,
      options.story,
    )
    const lastLaunch = findLastLaunchOfLeaf(readLaunches(planFolder), leafId)
    /** @param {(string | false | null | undefined)[]} problems */
    const failOn = (problems) =>
      failOnProblems(
        `The leaf ${leafId} of ${story} cannot be cleaned up now`,
        keepProblems(problems),
        EXIT_CODE_NOT_USABLE,
      )
    failOn([!lastLaunch && "it was never launched"])
    const { worktree, branch } =
      /** @type {import("../lib/launches.mjs").Launch} */ (lastLaunch)
    const { hasWorktree, hasLocalBranch } = readLeftInClone(mainCheckout, {
      worktree,
      branch,
    })
    if (!hasWorktree && !hasLocalBranch)
      return print(
        `Nothing to clean up: this clone has neither the worktree nor the branch of the leaf ${leafId}.`,
      )
    // GitHub is asked now: what is removed cannot be brought back from the state.
    const pr = refreshPullRequestOrFail(
      { mainCheckout, planFolder, branch },
      (reason) =>
        `GitHub could not be read, so nothing says the leaf's pull request is merged: ${reason}. Run the command again.`,
    )
    failOn([
      !pr && "its branch has no pull request",
      pr &&
        pr.state !== "merged" &&
        `its pull request #${pr.number} is not merged`,
    ])
    const mergedPr = /** @type {import("../lib/githubFacts.mjs").PrFacts} */ (
      pr
    )
    // The worktree is read only once the merge is known: Git compares every file.
    const untrackedFiles = hasWorktree ? listUntrackedFiles(worktree) : []
    const branchHead = hasLocalBranch
      ? runGit(mainCheckout, "rev-parse", `refs/heads/${branch}`)
      : null
    failOn([
      hasWorktree &&
        hasModifiedTrackedFiles(worktree) &&
        `its worktree ${worktree} holds changes that are not committed`,
      untrackedFiles.length > 0 &&
        `its worktree ${worktree} holds files Git does not track: ${untrackedFiles.join(", ")}`,
      hasWorktree &&
        isFolderInside(currentFolder, worktree) &&
        "the command is run from the worktree to remove: run it from the main checkout",
      // Deleting the branch would lose them: the merge did not take them.
      branchHead !== null &&
        !isCommitHeldBy(mainCheckout, branchHead, mergedPr.headCommit) &&
        `its branch ${branch} is at ${branchHead}, which the merged pull request #${mergedPr.number} (at ${mergedPr.headCommit}) does not hold: push or drop these commits first`,
      hasLocalBranch &&
        readWorktreeState(mainCheckout).branch === branch &&
        `its branch ${branch} is checked out in the main checkout: check out another branch there`,
    ])
    const ignoredPaths = hasWorktree ? listIgnoredPaths(worktree) : []
    if (hasWorktree) removeWorktree(mainCheckout, worktree)
    if (hasLocalBranch) deleteLocalBranch(mainCheckout, branch)
    print(
      [
        `Removed from this clone, for the leaf ${leafId}: ${[hasWorktree && `the worktree ${worktree}`, hasLocalBranch && `the branch ${branch}`].filter(Boolean).join(" and ")}. Its folder in the plan is kept.`,
        ...(ignoredPaths.length
          ? [
              `Removed with the worktree, ignored by Git: ${ignoredPaths.join(", ")}.`,
            ]
          : []),
      ].join("\n"),
    )
  },
}

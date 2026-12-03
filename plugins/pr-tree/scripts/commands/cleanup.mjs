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
import {
  deleteLocalBranch,
  hasLocalBranch,
  hasModifiedTrackedFiles,
  listUntrackedFiles,
  removeWorktree,
} from "../lib/gitFacts.mjs"
import { refreshPullRequestOrFail } from "../lib/githubCache.mjs"
import { readLaunches } from "../lib/launches.mjs"
import { openLeafOfPlan } from "../lib/mainCheckout.mjs"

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
    const lastLaunch = readLaunches(planFolder).findLast(
      (launch) => launch.leaf === leafId,
    )
    const heading = `The leaf ${leafId} of ${story} cannot be cleaned up now`
    failOnProblems(
      heading,
      keepProblems([!lastLaunch && "it was never launched"]),
      EXIT_CODE_NOT_USABLE,
    )
    const { worktree, branch } =
      /** @type {import("../lib/launches.mjs").Launch} */ (lastLaunch)
    const hasWorktree = fs.existsSync(worktree)
    const hasBranch = hasLocalBranch(mainCheckout, branch)
    if (!hasWorktree && !hasBranch)
      return print(
        `Nothing to clean up: this clone has neither the worktree nor the branch of the leaf ${leafId}.`,
      )
    // GitHub is asked now: what is removed cannot be brought back from the state.
    const pr = refreshPullRequestOrFail(
      { mainCheckout, planFolder, branch },
      (reason) =>
        `GitHub could not be read, so nothing says the leaf's pull request is merged: ${reason}. Run the command again.`,
    )
    const isRunFromWorktree = !path
      .relative(worktree, fs.realpathSync(currentFolder))
      .startsWith("..")
    failOnProblems(
      heading,
      keepProblems([
        !pr && "its branch has no pull request",
        pr &&
          pr.state !== "merged" &&
          `its pull request #${pr.number} is not merged`,
        hasWorktree &&
          hasModifiedTrackedFiles(worktree) &&
          `its worktree ${worktree} holds changes that are not committed`,
        hasWorktree &&
          listUntrackedFiles(worktree).length > 0 &&
          `its worktree ${worktree} holds files Git does not track: ${listUntrackedFiles(worktree).join(", ")}`,
        hasWorktree &&
          isRunFromWorktree &&
          "the command is run from the worktree to remove: run it from the main checkout",
      ]),
      EXIT_CODE_NOT_USABLE,
    )
    if (hasWorktree) removeWorktree(mainCheckout, worktree)
    if (hasBranch) deleteLocalBranch(mainCheckout, branch)
    print(
      `Removed from this clone, for the leaf ${leafId}: ${[hasWorktree && `the worktree ${worktree}`, hasBranch && `the branch ${branch}`].filter(Boolean).join(" and ")}. Its folder in the plan is kept.`,
    )
  },
}

// @ts-check
// pr-tree cleanup <leaf> [--story <story>] [--stop-processes]: removes from this clone
// the worktree and the local branch of a leaf whose pull request is merged. A worktree
// that processes run from is left alone, unless --stop-processes asks to end them
// first. The remote branch is GitHub's to delete, and the leaf's folder in the plan
// stays: its proofs are still read.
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
  isCheckoutRoot,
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
import {
  describeProcess,
  listProcessesRunningFrom,
  readProcessesOrFail,
  stopProcessesRunningFrom,
} from "../lib/processesOfFolder.mjs"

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

/**
 * @param {string} whatIsSaidOfThem "2 process(es) run from its worktree …: …"
 * @param {import("../lib/processesOfFolder.mjs").RunningProcess[]} processes
 * @returns {string} one reason of a refusal, the processes listed under it
 */
const describeProcessesInTheWay = (whatIsSaidOfThem, processes) =>
  [whatIsSaidOfThem, ...processes.map(describeProcess)].join("\n    ")

/** @type {import("../cli.mjs").Command} */
export const cleanupCommand = {
  usage: "pr-tree cleanup <leaf> [--story <story>] [--stop-processes]",
  argumentCount: 1,
  options: ["story"],
  flags: ["stop-processes"],
  async run([leafId], { currentFolder, print, options, flags }) {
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
    const { hasWorktree: hasWorktreeFolder, hasLocalBranch } = readLeftInClone(
      mainCheckout,
      { worktree, branch },
    )
    if (!hasWorktreeFolder && !hasLocalBranch)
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
    const hasWorktree = hasWorktreeFolder && isCheckoutRoot(worktree)
    // What a removed worktree leaves when a process still writes there: a tool's cache,
    // a log. Git knows nothing of it, so nothing is asked of Git about it.
    const isFolderLeftWithoutWorktree =
      hasWorktreeFolder &&
      !hasWorktree &&
      !fs.existsSync(path.join(worktree, ".git"))
    const untrackedFiles = hasWorktree ? listUntrackedFiles(worktree) : []
    const branchHead = hasLocalBranch
      ? runGit(mainCheckout, "rev-parse", `refs/heads/${branch}`)
      : null
    const processes = hasWorktreeFolder
      ? readProcessesOrFail(worktree, () => listProcessesRunningFrom(worktree))
      : []
    const mayStopProcesses = flags.includes("stop-processes")
    failOn([
      hasWorktreeFolder &&
        !hasWorktree &&
        !isFolderLeftWithoutWorktree &&
        `its folder ${worktree} holds a .git that Git does not read as a worktree: look at what it holds, then remove it by hand`,
      hasWorktree &&
        hasModifiedTrackedFiles(worktree) &&
        `its worktree ${worktree} holds changes that are not committed`,
      untrackedFiles.length > 0 &&
        `its worktree ${worktree} holds files Git does not track: ${untrackedFiles.join(", ")}`,
      hasWorktreeFolder &&
        isFolderInside(currentFolder, worktree) &&
        "the command is run from the worktree to remove: run it from the main checkout",
      // Deleting the branch would lose them: the merge did not take them.
      branchHead !== null &&
        !isCommitHeldBy(mainCheckout, branchHead, mergedPr.headCommit) &&
        `its branch ${branch} is at ${branchHead}, which the merged pull request #${mergedPr.number} (at ${mergedPr.headCommit}) does not hold: push or drop these commits first`,
      hasLocalBranch &&
        readWorktreeState(mainCheckout).branch === branch &&
        `its branch ${branch} is checked out in the main checkout: check out another branch there`,
      // Removing the folder under them would end them, or leave them writing there.
      processes.length > 0 &&
        !mayStopProcesses &&
        describeProcessesInTheWay(
          `${processes.length} process(es) run from ${worktree}, and whether to stop them is the developer's call: once they agree, stop them, or run the command again with --stop-processes, which ends them (SIGTERM) before removing`,
          processes,
        ),
    ])
    // Nothing else is in the way: the processes are ended only for a removal that
    // follows.
    const processesStillRunning =
      processes.length > 0
        ? await readProcessesOrFail(worktree, () =>
            stopProcessesRunningFrom(worktree, processes),
          )
        : []
    failOn([
      processesStillRunning.length > 0 &&
        describeProcessesInTheWay(
          `${processesStillRunning.length} process(es) still run from ${worktree} after SIGTERM, so nothing is removed: stop them by hand`,
          processesStillRunning,
        ),
    ])
    const ignoredPaths = hasWorktree ? listIgnoredPaths(worktree) : []
    const entriesOfFolderLeft = isFolderLeftWithoutWorktree
      ? fs.readdirSync(worktree)
      : []
    if (hasWorktree) removeWorktree(mainCheckout, worktree)
    if (isFolderLeftWithoutWorktree)
      fs.rmSync(worktree, { recursive: true, force: true })
    if (hasLocalBranch) deleteLocalBranch(mainCheckout, branch)
    print(
      [
        `Removed from this clone, for the leaf ${leafId}: ${[hasWorktree && `the worktree ${worktree}`, isFolderLeftWithoutWorktree && `the folder ${worktree}`, hasLocalBranch && `the branch ${branch}`].filter(Boolean).join(" and ")}. Its folder in the plan is kept.`,
        processes.length > 0 &&
          `Ended before, with SIGTERM: ${processes.map(({ pid }) => `pid ${pid}`).join(", ")}.`,
        ignoredPaths.length > 0 &&
          `Removed with the worktree, ignored by Git: ${ignoredPaths.join(", ")}.`,
        isFolderLeftWithoutWorktree &&
          `The folder ${worktree} was no worktree any more: Git had removed it, and something wrote there since. It held: ${entriesOfFolderLeft.join(", ") || "nothing"}.`,
      ]
        .filter(Boolean)
        .join("\n"),
    )
  },
}

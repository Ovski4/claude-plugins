// @ts-check
// pr-tree branch <story>: creates on the remote the feature branches that the leaves
// which can start now target and the remote lacks, from the main branch as the remote
// has it. A branch whose leaves all wait is created when one of them can start, so that
// it starts from the main branch of that day. Nothing of this clone's own branches is
// pushed.
import { findApprovalState } from "../lib/approval.mjs"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { listLeavesOfState } from "../lib/computeState.mjs"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { createRemoteBranch, findRemoteBranch } from "../lib/gitFacts.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { findTargetBranches } from "../lib/targetBranches.mjs"

/** @type {import("../cli.mjs").Command} */
export const branchCommand = {
  usage: "pr-tree branch <story>",
  argumentCount: 1,
  run([story], { currentFolder, homeFolder, print }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    if (findApprovalState(plan) !== "approved")
      throw new CommandFailure(
        `The plan of ${story} is not approved, or changed since its approval: no branch is created for it.`,
        EXIT_CODE_NOT_USABLE,
      )
    const launchableLeafIds = listLeavesOfState(
      readStateOfPlan({
        mainCheckout,
        planFolder,
        plan,
        settings,
        homeFolder,
      }),
    )
      .filter((leaf) => leaf.status === "launchable")
      .map((leaf) => leaf.id)
    const featureBranches = findTargetBranches(plan, settings)
      .filter(
        (targetBranch) =>
          targetBranch.reason !== "main" &&
          targetBranch.leafIds.some((leafId) =>
            launchableLeafIds.includes(leafId),
          ),
      )
      .map((targetBranch) => targetBranch.branch)
    // The branches start where the remote's main branch is now.
    if (
      featureBranches.length &&
      findRemoteBranch(mainCheckout, settings.mainBranch) !== "there"
    )
      throw new CommandFailure(
        `The remote did not answer, or has no branch ${settings.mainBranch}: no branch was created.`,
        EXIT_CODE_NOT_USABLE,
      )
    const outcomes = featureBranches.map((branch) => {
      if (findRemoteBranch(mainCheckout, branch) === "there")
        return `kept: ${branch} is on the remote`
      try {
        createRemoteBranch(mainCheckout, branch, settings.mainBranch)
      } catch (error) {
        throw new CommandFailure(
          `The branch ${branch} could not be created on the remote from ${settings.mainBranch}: ${/** @type {Error} */ (error).message.trim()}`,
          EXIT_CODE_NOT_USABLE,
        )
      }
      return `created: ${branch}, from origin/${settings.mainBranch}`
    })
    print(
      [
        ...(outcomes.length
          ? outcomes
          : [
              `No leaf of ${story} that can start now targets a feature branch: there is none to create.`,
            ]),
        `Next: pr-tree launch <leaf> --story ${story}, for each leaf of the wave.`,
      ].join("\n"),
    )
  },
}

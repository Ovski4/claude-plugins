// @ts-check
// pr-tree branch <story>: creates on the remote each feature branch the leaves of the
// story's plan target and the remote lacks, from the main branch as the remote has it.
// Nothing of this clone's own branches is pushed.
import { findApprovalState } from "../lib/approval.mjs"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { createRemoteBranch, fetchRemoteBranch } from "../lib/gitFacts.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { findTargetBranches } from "../lib/targetBranches.mjs"

/** @type {import("../cli.mjs").Command} */
export const branchCommand = {
  usage: "pr-tree branch <story>",
  argumentCount: 1,
  run([story], { currentFolder, print }) {
    const { mainCheckout, settings, plan } = openStoryPlan(currentFolder, story)
    if (findApprovalState(plan) !== "approved")
      throw new CommandFailure(
        `The plan of ${story} is not approved, or changed since its approval: no branch is created for it.`,
        EXIT_CODE_NOT_USABLE,
      )
    const featureBranches = findTargetBranches(plan, settings)
      .filter((targetBranch) => targetBranch.reason !== "main")
      .map((targetBranch) => targetBranch.branch)
    const outcomes = featureBranches.map((branch) => {
      if (fetchRemoteBranch(mainCheckout, branch))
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
              `The leaves of ${story} target ${settings.mainBranch}: there is no feature branch to create.`,
            ]),
        `Next: pr-tree launch <leaf> --story ${story}, for each leaf of the wave.`,
      ].join("\n"),
    )
  },
}

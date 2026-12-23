// @ts-check
// pr-tree cancel <story> <leaf> "<the developer's words>": records that the developer
// gave a leaf up, launched or not, without changing the plan. A launched leaf is
// cancelled once no agent works on it and its pull request, if it has one, is closed
// without being merged. A cancelled leaf no longer counts: the leaves that need it
// stop waiting for it, its files are free for other leaves, and its feature branch
// does not wait for its merge. What a launched leaf's agent wrote stays on its branch,
// for a leaf that takes its work up.
import {
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import {
  appendLeafCancellation,
  readLeafCancellations,
} from "../lib/cancelledLeaves.mjs"
import { findLeafState } from "../lib/computeState.mjs"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"

/** @type {import("../cli.mjs").Command} */
export const cancelCommand = {
  usage: 'pr-tree cancel <story> <leaf> "<why, in the developer\'s words>"',
  argumentCount: 3,
  run([story, leafId, reason], { currentFolder, homeFolder, print }) {
    const { mainCheckout, planFolder, plan, settings } = openStoryPlan(
      currentFolder,
      story,
    )
    const isLeafOfPlan = plan.leaves.some((leaf) => leaf.id === leafId)
    const earlierCancellation = readLeafCancellations(planFolder).find(
      (cancellation) => cancellation.leaf === leafId,
    )
    const leafState =
      isLeafOfPlan && !earlierCancellation
        ? findLeafState(
            readStateOfPlan({
              mainCheckout,
              planFolder,
              plan,
              settings,
              homeFolder,
            }),
            leafId,
          )
        : null
    failOnProblems(
      `The leaf ${leafId} of ${story} is not cancelled`,
      keepProblems([
        !isLeafOfPlan && "the plan has no such leaf",
        reason.trim() === "" && "the reason it is cancelled for is empty",
        earlierCancellation !== undefined &&
          `it is cancelled already: « ${earlierCancellation.reason} »`,
        leafState?.launch.live === true &&
          `an agent is at work on it: end its launch first (pr-tree launch ${leafId} --story ${story} --end "<why>")`,
        leafState?.pr?.state === "open" &&
          `its pull request #${leafState.pr.number} is open: the developer closes it first`,
        leafState?.pr?.state === "merged" &&
          `its pull request #${leafState.pr.number} is merged`,
      ]),
      EXIT_CODE_NOT_USABLE,
    )
    appendLeafCancellation(planFolder, {
      leaf: leafId,
      reason: reason.trim(),
      at: new Date().toISOString(),
    })
    const idsOfLeavesNeedingIt = plan.leaves
      .filter((leaf) => leaf.needs.includes(leafId))
      .map((leaf) => leaf.id)
    const branchOfItsCode = leafState?.launch.branch ?? null
    print(
      [
        `The leaf ${leafId} is cancelled, in the developer's words: « ${reason.trim()} » It stays in the plan, and the plan is unchanged.`,
        ...(idsOfLeavesNeedingIt.length > 0
          ? [
              `These leaves need it and no longer wait for it: ${idsOfLeavesNeedingIt.join(", ")}. Check with the developer that each can be written without it.`,
            ]
          : []),
        ...(branchOfItsCode === null
          ? []
          : [
              `What its agent wrote stays on the branch ${branchOfItsCode}. A leaf that takes its work up names that branch as its sourceToCopy, with what to leave out of it.`,
            ]),
      ].join("\n"),
    )
  },
}

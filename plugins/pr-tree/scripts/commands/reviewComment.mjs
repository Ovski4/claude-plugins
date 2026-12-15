// @ts-check
// pr-tree review-comment done <story> <comment id>…: marks comments the developer wrote
// in review threads as handled by the orchestrator, so that they no longer wait in the
// orchestrator's queue nor end a `pr-tree wait`. Several ids at once: the comments of
// one review are handled together.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import {
  AGENT_COMMENT_MARKER,
  markReviewCommentHandled,
} from "../lib/reviewComments.mjs"

/** @type {import("../cli.mjs").Command} */
export const reviewCommentDoneCommand = {
  usage: "pr-tree review-comment done <story> <comment id>…",
  argumentCount: 2,
  takesSeveralLastArguments: true,
  run([story, ...commentIds], { currentFolder, homeFolder, print }) {
    const planToRead = openStoryPlan(currentFolder, story)
    const waitingCommentIds = readStateOfPlan({
      ...planToRead,
      homeFolder,
    }).orchestratorQueue.flatMap(({ reviewComments = [] }) =>
      reviewComments.map(({ comment }) => comment.id),
    )
    const idsToMark = [...new Set(commentIds)].filter((commentId) =>
      waitingCommentIds.includes(commentId),
    )
    // The ids of an item are given together, some answered in their thread meanwhile:
    // those are left out, and the command is refused only when none of them waits.
    const idsNotWaiting = commentIds.filter(
      (commentId) => !waitingCommentIds.includes(commentId),
    )
    if (idsToMark.length === 0)
      throw new CommandFailure(
        `No review comment ${idsNotWaiting.join(", ")} waits for the orchestrator on ${story}: it is marked handled already, answered by a comment that starts with « ${AGENT_COMMENT_MARKER} », in a resolved thread, or not a comment of the developer in an open pull request of the plan. See pr-tree next ${story}.`,
        EXIT_CODE_NOT_USABLE,
      )
    const now = new Date().toISOString()
    for (const commentId of idsToMark)
      markReviewCommentHandled(planToRead.planFolder, commentId, now)
    print(
      [
        idsToMark.length === 1
          ? `The review comment ${idsToMark[0]} is handled.`
          : `The review comments ${idsToMark.join(", ")} are handled.`,
        ...(idsNotWaiting.length > 0
          ? [
              `Not waiting, so left as they are (answered, resolved or handled already): ${idsNotWaiting.join(", ")}.`,
            ]
          : []),
      ].join("\n"),
    )
  },
}

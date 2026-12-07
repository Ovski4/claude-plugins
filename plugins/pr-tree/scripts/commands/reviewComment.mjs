// @ts-check
// pr-tree review-comment done <story> <comment id>: marks a comment the developer wrote
// in a review thread as handled by the orchestrator, so that it no longer waits in the
// orchestrator's queue nor ends a `pr-tree wait`.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import {
  AGENT_COMMENT_MARKER,
  markReviewCommentHandled,
} from "../lib/reviewComments.mjs"

/** @type {import("../cli.mjs").Command} */
export const reviewCommentDoneCommand = {
  usage: "pr-tree review-comment done <story> <comment id>",
  argumentCount: 2,
  run([story, commentId], { currentFolder, print }) {
    const planToRead = openStoryPlan(currentFolder, story)
    const isWaiting = readStateOfPlan(planToRead).orchestratorQueue.some(
      (item) => item.reviewComment?.comment.id === commentId,
    )
    if (!isWaiting)
      throw new CommandFailure(
        `No review comment ${commentId} waits for the orchestrator on ${story}: it is marked handled already, answered by a comment that starts with « ${AGENT_COMMENT_MARKER} », in a resolved thread, or not a comment of the developer in an open pull request of the plan. See pr-tree next ${story}.`,
        EXIT_CODE_NOT_USABLE,
      )
    markReviewCommentHandled(
      planToRead.planFolder,
      commentId,
      new Date().toISOString(),
    )
    print(`The review comment ${commentId} is handled.`)
  },
}

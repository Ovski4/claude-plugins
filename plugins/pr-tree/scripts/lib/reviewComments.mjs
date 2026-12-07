// @ts-check
// The developer's comments in the review threads of a plan's open pull requests that
// the orchestrator has not handled yet: how the developer answers, on GitHub, a question
// the orchestrator asked in a thread (« 1 ») or asks for a change there. The comments of
// a review the developer has not submitted are not among them: GitHub is not read for
// them (githubFacts.mjs), so those of one review reach the orchestrator together.
//
// Everything is posted under the developer's GitHub account, agents and orchestrator
// included, so the author's login cannot tell them apart: a comment an agent posts
// starts with AGENT_COMMENT_MARKER, and a comment by the pull request's author that does
// not is the developer's.
import path from "node:path"
import { readJsonFileIfThere, writeJsonFile } from "./jsonFiles.mjs"

/**
 * What starts every comment an agent or the orchestrator posts on GitHub, quoted or in
 * italics or not: "🤖 Option 1 applied…", "> 🤖 _AI-generated…_".
 */
export const AGENT_COMMENT_MARKER = "🤖"

const WATCH_FILE = "review-comments.json"

/**
 * @typedef {object} ReviewCommentWatch what review-comments.json keeps
 * @property {string} watchingSince when the review threads of the plan were first read,
 *   ISO 8601: a comment written before it, that answers no comment of an agent, never
 *   waits for the orchestrator
 * @property {{ comment: string, at: string }[]} handled the comments the orchestrator
 *   marked handled with `pr-tree review-comment done`, each with when
 */
/**
 * @typedef {object} ReviewCommentToHandle
 * @property {string} leaf the leaf whose pull request it is in
 * @property {number} pr the pull request's number
 * @property {string} threadUrl the address of the thread's first comment
 * @property {string} file the file the thread is about, from the repo's root
 * @property {number | null} line the line of the file the thread is about; null for a
 *   thread about the whole file
 * @property {import("./githubFacts.mjs").ReviewComment} comment the developer's
 * @property {import("./githubFacts.mjs").ReviewComment[]} earlierComments the comments
 *   of the thread before it, oldest first, as far as they were read: the first one and
 *   the last ones
 */

/**
 * @param {string} text a comment's Markdown
 * @returns {boolean} whether an agent or the orchestrator wrote it: it starts with the
 *   marker, once the quote signs, the emphasis and the spaces before it are left out
 */
export const isWrittenByAgent = (text) =>
  text.replace(/^[\s>*_]+/, "").startsWith(AGENT_COMMENT_MARKER)

/**
 * @param {string} planFolder
 * @param {string} now ISO 8601: kept as when the threads were first read, when they
 *   never were
 * @returns {ReviewCommentWatch}
 */
export function readReviewCommentWatch(planFolder, now) {
  const watchFile = path.join(planFolder, WATCH_FILE)
  /** @type {ReviewCommentWatch | null} */
  const kept = readJsonFileIfThere(watchFile)
  if (kept) return kept
  const firstWatch = { watchingSince: now, handled: [] }
  writeJsonFile(watchFile, firstWatch)
  return firstWatch
}

/**
 * Keeps that the orchestrator handled a comment: it no longer waits for it.
 * @param {string} planFolder
 * @param {string} commentId GitHub's id of the comment
 * @param {string} now ISO 8601
 */
export function markReviewCommentHandled(planFolder, commentId, now) {
  const watch = readReviewCommentWatch(planFolder, now)
  writeJsonFile(path.join(planFolder, WATCH_FILE), {
    ...watch,
    handled: [...watch.handled, { comment: commentId, at: now }],
  })
}

/**
 * The developer's comments the orchestrator has not handled. A comment is the
 * developer's when the pull request's author wrote it and it is not an agent's
 * (isWrittenByAgent). It waits while its thread is not resolved, no agent's comment
 * follows it in the thread, and it is not marked handled; a comment written before the
 * plan's threads were first read waits only when it answers an agent's comment, so that
 * the review comments of earlier days do not all wait at once.
 * @param {object} input
 * @param {({ leaf: string, number: number } & import("./githubFacts.mjs").ReviewThreadsOfPr)[]} input.pullRequests
 *   the open pull requests of the plan's leaves, each with its author and its threads
 * @param {ReviewCommentWatch} input.watch
 * @returns {ReviewCommentToHandle[]} in the order of the pull requests given, then of the
 *   threads, then of the comments
 */
export function findReviewCommentsToHandle({ pullRequests, watch }) {
  const handledIds = new Set(watch.handled.map(({ comment }) => comment))
  return pullRequests.flatMap(({ leaf, number, author, threads }) =>
    threads
      .filter((thread) => !thread.isResolved)
      .flatMap((thread) => {
        const lastAgentPosition = thread.comments.findLastIndex((comment) =>
          isWrittenByAgent(comment.text),
        )
        const hasAgentWrittenInThread = lastAgentPosition !== -1
        return thread.comments.flatMap((comment, position) => {
          const isByDeveloper =
            comment.author !== null &&
            comment.author === author &&
            !isWrittenByAgent(comment.text)
          const isWaiting =
            isByDeveloper &&
            position > lastAgentPosition &&
            !handledIds.has(comment.id) &&
            (hasAgentWrittenInThread ||
              Date.parse(comment.writtenAt) >= Date.parse(watch.watchingSince))
          return isWaiting
            ? [
                {
                  leaf,
                  pr: number,
                  threadUrl: thread.url,
                  file: thread.file,
                  line: thread.line,
                  comment,
                  earlierComments: thread.comments.slice(0, position),
                },
              ]
            : []
        })
      }),
  )
}

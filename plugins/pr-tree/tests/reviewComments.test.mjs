// @ts-check
// Which comments of the review threads wait for the orchestrator: the developer's, not
// answered by an agent, not marked handled, and not older than the watch unless they
// answer an agent.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import {
  findReviewCommentsToHandle,
  isWrittenByAgent,
  markReviewCommentHandled,
  readReviewCommentWatch,
} from "../scripts/lib/reviewComments.mjs"
import { createTemporaryRepo } from "./support/temporaryRepo.mjs"

const WATCHING_SINCE = "2026-12-04T09:00:00.000Z"

/**
 * @param {string} id
 * @param {string} text
 * @param {string} at
 * @param {string | null} [author]
 * @returns {import("../scripts/lib/githubFacts.mjs").ReviewComment}
 */
const buildComment = (id, text, at, author = "dev-account") => ({
  id,
  url: `https://github.com/example-org/navixis/pull/2105#discussion_${id}`,
  author,
  writtenAt: at,
  text,
})

/**
 * @param {import("../scripts/lib/githubFacts.mjs").ReviewComment[]} comments
 * @param {boolean} [isResolved]
 * @returns {import("../scripts/lib/githubFacts.mjs").ReviewThread}
 */
const buildThread = (comments, isResolved = false) => ({
  url: comments[0].url,
  isResolved,
  file: "services/frontend/src/dayTimeline.tsx",
  line: 42,
  comments,
})

/**
 * @param {import("../scripts/lib/githubFacts.mjs").ReviewThread[]} threads of the pull
 *   request #2105 of the leaf 4.2
 * @param {string[]} [handled] the comments marked handled
 * @returns {string[]} the ids of the comments that wait
 */
const findWaitingIds = (threads, handled = []) =>
  findReviewCommentsToHandle({
    pullRequests: [
      {
        leaf: "4.2",
        number: 2105,
        author: "dev-account",
        threads,
      },
    ],
    watch: {
      watchingSince: WATCHING_SINCE,
      handled: handled.map((comment) => ({ comment, at: WATCHING_SINCE })),
    },
  }).map(({ comment }) => comment.id)

test("a comment is an agent's when it starts with the robot, quoted, in italics or not", () => {
  assert.deepEqual(
    [
      "🤖 Option 1 applied in 1a2b3c4.",
      "> 🤖 _AI-generated via @dev — verify before acting_\n\nFixed.",
      "_🤖 Rédigé avec Claude Code_",
      "  **🤖** done",
      "1",
      "Thanks 🤖",
    ].map(isWrittenByAgent),
    [true, true, true, true, false, false],
  )
})

test("the developer's answer to an agent's question waits, with the thread's earlier comments, until an agent replies", () => {
  const finding = buildComment(
    "PRRC_1",
    "The hours overflow on a phone.",
    "2026-12-04T08:00:00Z",
  )
  const question = buildComment(
    "PRRC_2",
    "🤖 Two ways:\n1. Wrap the hours\n2. Hide them",
    "2026-12-04T08:05:00Z",
  )
  const answer = buildComment("PRRC_3", "1", "2026-12-04T10:00:00Z")
  assert.deepEqual(
    findReviewCommentsToHandle({
      pullRequests: [
        {
          leaf: "4.2",
          number: 2105,
          author: "dev-account",
          threads: [buildThread([finding, question, answer])],
        },
      ],
      watch: { watchingSince: WATCHING_SINCE, handled: [] },
    }),
    [
      {
        leaf: "4.2",
        pr: 2105,
        threadUrl: finding.url,
        file: "services/frontend/src/dayTimeline.tsx",
        line: 42,
        comment: answer,
        earlierComments: [finding, question],
      },
    ],
  )
  const reply = buildComment(
    "PRRC_4",
    "> 🤖 _AI-generated_\n\nWrapped in 4d5e6f7.",
    "2026-12-04T10:05:00Z",
  )
  assert.deepEqual(
    findWaitingIds([buildThread([finding, question, answer, reply])]),
    [],
  )
  // A resolved thread waits for nobody; a comment marked handled no longer waits.
  assert.deepEqual(
    findWaitingIds([buildThread([finding, question, answer], true)]),
    [],
  )
  assert.deepEqual(
    findWaitingIds([buildThread([finding, question, answer])], ["PRRC_3"]),
    [],
  )
})

test("a comment older than the watch waits only when it answers an agent; another login's never waits", () => {
  const oldFinding = buildComment(
    "PRRC_1",
    "Rename this.",
    "2026-12-01T08:00:00Z",
  )
  const newFinding = buildComment(
    "PRRC_5",
    "And this one.",
    "2026-12-04T09:30:00Z",
  )
  const oldQuestion = buildComment(
    "PRRC_2",
    "🤖 1 or 2?",
    "2026-12-01T08:05:00Z",
  )
  const oldAnswer = buildComment("PRRC_3", "2", "2026-12-01T09:00:00Z")
  const reviewerComment = buildComment(
    "PRRC_6",
    "Looks good to me.",
    "2026-12-04T09:40:00Z",
    "a-colleague",
  )
  const deletedAccountComment = buildComment(
    "PRRC_7",
    "Hmm.",
    "2026-12-04T09:45:00Z",
    null,
  )
  assert.deepEqual(
    findWaitingIds([
      buildThread([oldFinding]),
      buildThread([oldFinding, oldQuestion, oldAnswer]),
      buildThread([newFinding, reviewerComment, deletedAccountComment]),
    ]),
    ["PRRC_3", "PRRC_5"],
  )
})

test("the watch starts at the first reading and keeps the comments marked handled", (testContext) => {
  const planFolder = createTemporaryRepo(testContext).homeFolder
  assert.deepEqual(readReviewCommentWatch(planFolder, WATCHING_SINCE), {
    watchingSince: WATCHING_SINCE,
    handled: [],
  })
  markReviewCommentHandled(planFolder, "PRRC_3", "2026-12-04T10:10:00.000Z")
  assert.deepEqual(
    readReviewCommentWatch(planFolder, "2026-12-04T11:00:00.000Z"),
    {
      watchingSince: WATCHING_SINCE,
      handled: [{ comment: "PRRC_3", at: "2026-12-04T10:10:00.000Z" }],
    },
  )
  assert.ok(fs.existsSync(path.join(planFolder, "review-comments.json")))
})

// @ts-check
// Pull requests as GitHub's GraphQL API returns them for the query of
// scripts/lib/githubFacts.mjs, and what the stand-in for `gh` answers in a test. The
// shapes are those of real answers, read on 2026-12-01; the values are made up.
import fs from "node:fs"
import { readPullRequestsAnswer } from "../../scripts/lib/githubFacts.mjs"

/**
 * A check run of a pull request's last commit.
 * @param {string} name
 * @param {string} conclusion "SUCCESS", "SKIPPED", "CANCELLED", "FAILURE"…; "" for a
 *   check that has not ended
 */
export const buildCheckRun = (name, conclusion) => ({
  __typename: "CheckRun",
  name,
  status: conclusion ? "COMPLETED" : "IN_PROGRESS",
  conclusion: conclusion || null,
})

/** @param {string} at when the pull request was marked "ready for review" */
export const buildReadyEvent = (at) => ({
  __typename: "ReadyForReviewEvent",
  createdAt: at,
})

/**
 * @param {boolean} isResolved
 * @param {string | null} authorLogin who started it; null for a deleted account
 * @param {number} [position] tells its URL from the other threads'
 * @param {"SUBMITTED" | "PENDING"} [state] PENDING: started in a review its author has
 *   not submitted
 */
export const buildReviewThread = (
  isResolved,
  authorLogin,
  position = 1,
  state = "SUBMITTED",
) => ({
  isResolved,
  comments: {
    nodes: [
      {
        state,
        url: `https://github.com/example-org/navixis/pull/2077#discussion_r${position}`,
        author: authorLogin === null ? null : { login: authorLogin },
      },
    ],
  },
})

/**
 * One comment of a review thread, as the query of the review threads returns it.
 * @param {object} comment
 * @param {string} comment.id
 * @param {string} comment.text
 * @param {string} comment.at when it was written
 * @param {string | null} [comment.login] its author; the pull request's author by
 *   default, null for a deleted account
 * @param {"SUBMITTED" | "PENDING"} [comment.state] PENDING: of a review its author has
 *   not submitted
 */
export const buildReviewComment = ({
  id,
  text,
  at,
  login = "dev-account",
  state = "SUBMITTED",
}) => ({
  id,
  url: `https://github.com/example-org/navixis/pull/2077#discussion_${id}`,
  state,
  body: text,
  createdAt: at,
  author: login === null ? null : { login },
})

/**
 * A review thread as the query of the review threads returns it, every comment read.
 * @param {ReturnType<typeof buildReviewComment>[]} comments oldest first
 * @param {boolean} [isResolved]
 * @param {{ path: string, line: number | null, originalLine: number | null }} [place]
 *   the file and the line it is about; `line` is null once the line is gone from the
 *   pull request
 */
export const buildThreadOfComments = (
  comments,
  isResolved = false,
  place = {
    path: "services/frontend/src/dayTimeline.tsx",
    line: 42,
    originalLine: 40,
  },
) => ({
  isResolved,
  ...place,
  opening: { nodes: comments.slice(0, 1) },
  latest: { nodes: comments.slice(-10) },
})

/**
 * A pull request: by default the draft an agent just opened for the leaf 4.2, reviewed
 * by its own author, its checks green.
 * @param {object} [changes]
 * @param {number} [changes.number]
 * @param {string} [changes.base]
 * @param {"OPEN" | "CLOSED" | "MERGED"} [changes.state]
 * @param {boolean} [changes.isDraft]
 * @param {string | null} [changes.mergedAt]
 * @param {"MERGEABLE" | "CONFLICTING" | "UNKNOWN"} [changes.mergeable] `UNKNOWN`:
 *   GitHub has not worked it out yet
 * @param {string} [changes.body]
 * @param {string} [changes.headCommit]
 * @param {string[]} [changes.reviewAuthors] the login of each review's author
 * @param {string[]} [changes.pendingReviewAuthors] the login of the author of each
 *   review started and not submitted
 * @param {number} [changes.deletedAccountReviewCount] the reviews whose author's
 *   account was deleted since
 * @param {ReturnType<typeof buildReviewThread>[]} [changes.threads]
 * @param {number} [changes.additions] the lines its diff adds
 * @param {{ name: string, addedAt: string | null }[]} [changes.labels] the labels on it, with
 *   when each was put on
 * @param {{ login: string, body: string }[]} [changes.comments] the comments of its
 *   conversation
 * @param {object[] | null} [changes.checks] null for a commit no check ran on
 * @param {object[]} [changes.events] its "ready" and "draft" events, oldest first; a
 *   "ready" event is told by its `createdAt`
 */
export const buildPullRequestNode = ({
  number = 2077,
  base = "feature/NC-1520",
  state = "OPEN",
  isDraft = true,
  mergedAt = null,
  mergeable = "MERGEABLE",
  body = "## What\n\nThe compact day timeline.\n",
  headCommit = "10e7f9c91a7209a0f723fccf607189070c7a786a",
  additions = 214,
  comments = [],
  labels = [],
  reviewAuthors = ["dev-account"],
  pendingReviewAuthors = [],
  deletedAccountReviewCount = 0,
  threads = [],
  checks = [
    buildCheckRun("lint (24)", "SUCCESS"),
    buildCheckRun("tests (24)", "SUCCESS"),
    buildCheckRun("build-and-push-image", "SKIPPED"),
  ],
  events = [],
} = {}) => ({
  firstDraftOrReadyEvent: { nodes: events.slice(0, 1) },
  lastReadyEvent: {
    nodes: events.filter((event) => "createdAt" in event).slice(-1),
  },
  number,
  url: `https://github.com/example-org/navixis/pull/${number}`,
  baseRefName: base,
  headRefOid: headCommit,
  isDraft,
  state,
  mergedAt,
  mergeable,
  body,
  additions,
  author: { login: "dev-account" },
  labels: { nodes: labels.map(({ name }) => ({ name })) },
  labelEvents: {
    nodes: labels.map(({ name, addedAt }) => ({
      createdAt: addedAt,
      label: { name },
    })),
  },
  comments: {
    nodes: comments.map(({ login, body }) => ({ author: { login }, body })),
  },
  reviews: {
    nodes: [
      ...reviewAuthors.map((login) => ({
        state: "COMMENTED",
        author: { login },
      })),
      ...pendingReviewAuthors.map((login) => ({
        state: "PENDING",
        author: { login },
      })),
      ...Array.from({ length: deletedAccountReviewCount }, () => ({
        state: "COMMENTED",
        author: null,
      })),
    ],
  },
  reviewThreads: { nodes: threads },
  commits: {
    nodes: [
      {
        commit: {
          statusCheckRollup: checks && { contexts: { nodes: checks } },
        },
      },
    ],
  },
})

/**
 * What the scripts keep of a pull request GitHub returned.
 * @param {Parameters<typeof buildPullRequestNode>[0]} [changes] what differs from the
 *   draft an agent just opened
 * @param {string | null} [lastPushedAt] when its branch last received a push; null when
 *   GitHub was not asked, or did not say
 * @returns {import("../../scripts/lib/githubFacts.mjs").PrFacts}
 */
export const buildPrFacts = (changes, lastPushedAt = null) => ({
  .../** @type {import("../../scripts/lib/githubFacts.mjs").PrFacts} */ (
    readPullRequestsAnswer(
      {
        data: {
          repository: { branch0: { nodes: [buildPullRequestNode(changes)] } },
        },
      },
      ["the-branch"],
    )["the-branch"]
  ),
  lastPushedAt,
})

/**
 * Writes what GitHub answers to the commands a test runs from now on.
 * @param {{ githubAnswersFolder: string }} repo
 * @param {object} answers
 * @param {Record<string, object[]>} [answers.pullRequests] per head branch, its pull
 *   requests, newest first
 * @param {Record<string, object[]>} [answers.activity] per branch, its activity list,
 *   newest first; the activity of a branch not named here cannot be read
 * @param {string | null} [answers.failure] what `gh` fails with at every call; null for
 *   a GitHub that answers
 */
export function writeGithubAnswers(
  { githubAnswersFolder },
  { pullRequests = {}, activity = {}, failure = null },
) {
  /** @param {string} file */
  const locate = (file) => `${githubAnswersFolder}/${file}`
  // A server may ask while this runs: a failure is in place before the answers it
  // hides change, and is lifted only once the new answers are there.
  if (failure !== null) fs.writeFileSync(locate("failure.txt"), failure)
  fs.writeFileSync(locate("pullRequests.json"), JSON.stringify(pullRequests))
  fs.writeFileSync(locate("activity.json"), JSON.stringify(activity))
  if (failure === null) fs.rmSync(locate("failure.txt"), { force: true })
}

/**
 * Writes the review threads GitHub answers from now on, leaving its other answers as
 * they are.
 * @param {{ githubAnswersFolder: string }} repo
 * @param {Record<string, object[]>} threadsOfPr per pull request's number, its review
 *   threads (buildThreadOfComments); a pull request not named here has none
 */
export const writeReviewThreadAnswers = (
  { githubAnswersFolder },
  threadsOfPr,
) =>
  fs.writeFileSync(
    `${githubAnswersFolder}/reviewThreads.json`,
    JSON.stringify(threadsOfPr),
  )

/**
 * Makes the functions a test calls itself, and not through a command, reach the
 * stand-in for `gh` too, until the test ends.
 * @param {import("node:test").TestContext} testContext
 * @param {import("./temporaryRepo.mjs").TemporaryRepo} repo
 */
export function useGithubStandInInThisProcess(testContext, repo) {
  const { PATH: pathOfTheTests, PR_TREE_FAKE_GH: answersFolderOfTheTests } =
    process.env
  process.env.PATH = repo.environment.PATH
  process.env.PR_TREE_FAKE_GH = repo.githubAnswersFolder
  testContext.after(() => {
    process.env.PATH = pathOfTheTests
    if (answersFolderOfTheTests === undefined)
      delete process.env.PR_TREE_FAKE_GH
    else process.env.PR_TREE_FAKE_GH = answersFolderOfTheTests
  })
}

/**
 * @param {{ githubAnswersFolder: string }} repo
 * @returns {string[]} the calls made to GitHub so far: "api graphql", "api repos/…"
 */
export function readGithubCalls({ githubAnswersFolder }) {
  const callsFile = `${githubAnswersFolder}/calls.log`
  return fs.existsSync(callsFile)
    ? fs.readFileSync(callsFile, "utf8").trim().split("\n")
    : []
}

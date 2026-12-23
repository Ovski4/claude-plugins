// @ts-check
// What the scripts ask GitHub, through the `gh` command the developer is signed in with:
// the pull request of each branch of a plan, the pushes a branch received, and the
// comments of the review threads of the plan's open pull requests. The only
// module that calls GitHub. Reading an answer is pure and apart from asking for it, so
// that the rules are tested on answers kept as files.
import { execFileSync } from "node:child_process"

/**
 * @typedef {"passed" | "skipped" | "running" | "cancelled" | "failed"} CheckResult
 * The result of one check of a pull request's last commit. `passed`: it succeeded, or
 * ended neutral. `skipped`: its conditions did not ask for it; it counts as passed.
 * `running`: queued or in progress. `cancelled`: stopped before its end, with no failure
 * of its own: to run again. `failed`: failure, timed out, action required, could not
 * start.
 */
/**
 * @typedef {object} PrFacts what GitHub says of a pull request
 * @property {number} number
 * @property {string} url
 * @property {string} base the branch it targets
 * @property {string} headCommit its last commit
 * @property {"open" | "closed" | "merged"} state `closed`: closed without being merged
 * @property {boolean} isDraft
 * @property {number} addedLines the lines its diff adds, as GitHub counts them
 * @property {string | null} mergedAt
 * @property {boolean} conflictsWithBase GitHub says its branch cannot be merged into the
 *   one it targets until conflicts are resolved; false while GitHub has not worked it
 *   out yet, which it does some time after each push
 * @property {boolean} wasOpenedAsDraft false for a pull request opened ready, even when
 *   it was made a draft afterwards
 * @property {string | null} lastMarkedReadyAt when it was last marked "ready for
 *   review"; null for one that never was
 * @property {number} selfReviewCount the reviews its own author submitted; one they
 *   started and did not submit is not counted
 * @property {{ name: string, addedAt: string | null }[]} labels the labels on it, each
 *   with when it was last put on; null when that is older than the last 20 label events
 * @property {string[]} authorComments the texts of the comments its own author wrote on
 *   its conversation, the last 50
 * @property {number} resolvedThreadCount
 * @property {{ url: string, isByAuthor: boolean }[]} openThreads the review threads not
 *   resolved; `isByAuthor`: the pull request's author started it. A thread started in
 *   a review not submitted is in neither (isOfSubmittedReview)
 * @property {number} imageCount the images of its description
 * @property {{ name: string, result: CheckResult }[]} checks the checks of its last commit
 * @property {string | null} lastPushedAt when its branch last received a push, ISO
 *   8601; null when it was not asked for (a draft or a merged pull request needs none)
 *   or could not be read
 */

// Reviews and threads are read up to 50 each, checks up to 100: the pull request of one
// leaf, of a few hundred lines, stays far under it, and each limit raised costs more of
// the developer's hourly allowance at every poll.
const PULL_REQUEST_FIELDS = `
  number url baseRefName headRefOid isDraft state mergedAt mergeable body additions
  author { login }
  reviews(first: 50) { nodes { state author { login } } }
  comments(last: 50) { nodes { author { login } body } }
  reviewThreads(first: 50) {
    nodes { isResolved comments(first: 1) { nodes { state url author { login } } } }
  }
  commits(last: 1) {
    nodes { commit { statusCheckRollup { contexts(first: 100) { nodes {
      __typename
      ... on CheckRun { name status conclusion }
      ... on StatusContext { context state }
    } } } } }
  }
  firstDraftOrReadyEvent: timelineItems(itemTypes: [READY_FOR_REVIEW_EVENT, CONVERT_TO_DRAFT_EVENT], first: 1) {
    nodes { __typename }
  }
  lastReadyEvent: timelineItems(itemTypes: [READY_FOR_REVIEW_EVENT], last: 1) {
    nodes { ... on ReadyForReviewEvent { createdAt } }
  }
  labels(first: 20) { nodes { name } }
  labelEvents: timelineItems(itemTypes: [LABELED_EVENT], last: 20) {
    nodes { ... on LabeledEvent { createdAt label { name } } }
  }`

// A branch has one pull request, or two when the first was closed and another opened.
// GitHub prices a query by what it may return: asking for more per branch costs more of
// the developer's hourly allowance at every poll.
const PULL_REQUESTS_READ_PER_BRANCH = 2

/**
 * One query for the pull requests of several branches: GitHub filters on one head branch
 * at a time, so each branch is asked under its own name, "branch0", "branch1". The
 * branches' names travel as variables, never in the query's text.
 * @param {number} branchCount
 * @returns {string} the GraphQL query; its variables are $owner, $name, $branch0…
 */
export function buildPullRequestsQuery(branchCount) {
  const positions = Array.from(
    { length: branchCount },
    (_, position) => position,
  )
  return [
    `query ($owner: String!, $name: String!, ${positions.map((position) => `$branch${position}: String!`).join(", ")}) {`,
    "  repository(owner: $owner, name: $name) {",
    ...positions.map(
      (position) =>
        `    branch${position}: pullRequests(headRefName: $branch${position}, first: ${PULL_REQUESTS_READ_PER_BRANCH}, orderBy: { field: CREATED_AT, direction: DESC }) { nodes { ...pullRequestFacts } }`,
    ),
    "  }",
    "}",
    `fragment pullRequestFacts on PullRequest {${PULL_REQUEST_FIELDS}\n}`,
  ].join("\n")
}

const RESULT_OF_CHECK_CONCLUSION = /** @type {Record<string, CheckResult>} */ ({
  SUCCESS: "passed",
  NEUTRAL: "passed",
  SKIPPED: "skipped",
  CANCELLED: "cancelled",
  // A check GitHub gave up waiting for: nothing failed, it is to run again.
  STALE: "cancelled",
})
const RESULT_OF_COMMIT_STATUS = /** @type {Record<string, CheckResult>} */ ({
  SUCCESS: "passed",
  PENDING: "running",
  EXPECTED: "running",
})

/**
 * GitHub shows the comments of a review that is started and not submitted ("Start a
 * review", state PENDING) to their author alone. The scripts ask GitHub with the
 * developer's own account, so they receive the developer's: none is read, so that the
 * comments of one review all arrive together, once the developer submits it.
 * @param {{ state?: string }} written a review, or a comment of a review thread, as a
 *   query returns it
 * @returns {boolean} false for a review not submitted yet, and for a comment of one
 */
const isOfSubmittedReview = (written) => written.state !== "PENDING"

/**
 * @param {any} check a check run, or a commit status set by an older integration
 * @returns {PrFacts["checks"][number]}
 */
function readCheck(check) {
  if (check.__typename === "StatusContext")
    return {
      name: check.context,
      result: RESULT_OF_COMMIT_STATUS[check.state] ?? "failed",
    }
  return {
    name: check.name,
    result:
      check.status === "COMPLETED"
        ? (RESULT_OF_CHECK_CONCLUSION[check.conclusion] ?? "failed")
        : "running",
  }
}

/**
 * @param {any} pullRequest one pull request as the query returns it
 * @returns {PrFacts}
 */
function readPullRequest(pullRequest) {
  /**
   * @param {{ author: { login: string } | null }} written a review or a comment; its
   *   author is null once their account is deleted
   * @returns {boolean} whether the pull request's own author wrote it
   */
  const isByAuthor = (written) =>
    written.author !== null &&
    written.author.login === pullRequest.author?.login
  const [firstDraftOrReadyEvent] = pullRequest.firstDraftOrReadyEvent.nodes
  const threads = pullRequest.reviewThreads.nodes.filter(
    (/** @type {any} */ thread) =>
      isOfSubmittedReview(thread.comments.nodes[0]),
  )
  return {
    number: pullRequest.number,
    url: pullRequest.url,
    base: pullRequest.baseRefName,
    headCommit: pullRequest.headRefOid,
    state: pullRequest.state.toLowerCase(),
    isDraft: pullRequest.isDraft,
    addedLines: pullRequest.additions,
    mergedAt: pullRequest.mergedAt,
    conflictsWithBase: pullRequest.mergeable === "CONFLICTING",
    // A pull request opened as a draft has no such event until it is marked ready; one
    // opened ready has none either, or starts with its conversion to a draft.
    wasOpenedAsDraft: firstDraftOrReadyEvent
      ? firstDraftOrReadyEvent.__typename === "ReadyForReviewEvent"
      : pullRequest.isDraft,
    lastMarkedReadyAt: pullRequest.lastReadyEvent.nodes[0]?.createdAt ?? null,
    labels: pullRequest.labels.nodes.map((/** @type {any} */ { name }) => ({
      name,
      addedAt:
        pullRequest.labelEvents.nodes.findLast(
          (/** @type {any} */ event) => event.label.name === name,
        )?.createdAt ?? null,
    })),
    selfReviewCount: pullRequest.reviews.nodes
      .filter(isOfSubmittedReview)
      .filter(isByAuthor).length,
    authorComments: pullRequest.comments.nodes
      .filter(isByAuthor)
      .map((/** @type {{ body: string }} */ comment) => comment.body),
    resolvedThreadCount: threads.filter(
      (/** @type {any} */ thread) => thread.isResolved,
    ).length,
    openThreads: threads
      .filter((/** @type {any} */ thread) => !thread.isResolved)
      .map((/** @type {any} */ thread) => {
        const [firstComment] = thread.comments.nodes
        return { url: firstComment.url, isByAuthor: isByAuthor(firstComment) }
      }),
    imageCount: (pullRequest.body.match(/!\[[^\]]*\]\(|<img\s/g) ?? []).length,
    checks: (
      pullRequest.commits.nodes[0].commit.statusCheckRollup?.contexts.nodes ??
      []
    ).map(readCheck),
    lastPushedAt: null,
  }
}

/**
 * @param {any} answer what GitHub answered to the query of buildPullRequestsQuery
 * @param {string[]} branches the branches asked, in the query's order
 * @returns {Record<string, PrFacts | null>} per branch, its pull request; null for a
 *   branch without one. Of several pull requests of one branch, the open one is taken,
 *   else the last one opened: a pull request closed and opened again has two.
 */
export const readPullRequestsAnswer = (answer, branches) =>
  Object.fromEntries(
    branches.map((branch, position) => {
      const pullRequests = answer.data.repository[`branch${position}`].nodes
      const pullRequest =
        pullRequests.find((/** @type {any} */ each) => each.state === "OPEN") ??
        pullRequests[0]
      return [branch, pullRequest ? readPullRequest(pullRequest) : null]
    }),
  )

/**
 * @param {{ activity_type: string, timestamp: string }[]} activities the activity list
 *   of a branch, as GitHub's REST API returns it: newest first, with the creation and
 *   the deletion of the branch among the pushes
 * @returns {string | null} when the branch last received a push, forced or not; null
 *   for a branch that received none
 */
export const readLastPushOfBranchActivity = (activities) =>
  activities.find((activity) =>
    ["push", "force_push"].includes(activity.activity_type),
  )?.timestamp ?? null

/**
 * @typedef {object} ReviewComment one comment of a review thread
 * @property {string} id GitHub's id of it ("PRRC_kwDO…"), as `review-comment done` takes it
 * @property {string} url
 * @property {string | null} author its author's login; null once their account is deleted
 * @property {string} writtenAt ISO 8601
 * @property {string} text its Markdown, as written
 */
/**
 * @typedef {object} ReviewThread
 * @property {string} url the address of its first comment, which opens the thread
 * @property {boolean} isResolved
 * @property {string} file the file it is about, from the repo's root:
 *   "services/frontend/src/WeekGrid.tsx"
 * @property {number | null} line the line of the file it is about, in the pull request
 *   as it is, or as it was when the thread started once the line is gone; null for a
 *   thread about the whole file
 * @property {ReviewComment[]} comments oldest first: its first comment and its last
 *   ones, up to REVIEW_COMMENTS_READ_PER_THREAD; those in between are not read, nor
 *   those of a review not submitted (isOfSubmittedReview)
 */
/**
 * @typedef {object} ReviewThreadsOfPr
 * @property {string | null} author the login of the pull request's author; null once
 *   their account is deleted
 * @property {ReviewThread[]} threads its last review threads, up to
 *   REVIEW_THREADS_READ_PER_PR, oldest first, without those started in a review not
 *   submitted
 */

// The review threads are asked every 30 seconds by default, and GitHub prices a query by
// the connections it may return: each thread costs two connections of comments. 50
// threads leave room for a leaf's pull request; the last 10 comments of a thread hold
// the exchange being answered, its first one the finding it is about.
const REVIEW_THREADS_READ_PER_PR = 50
const REVIEW_COMMENTS_READ_PER_THREAD = 10

/**
 * One query for the review threads of several pull requests, each asked under its own
 * name, "pr0", "pr1". The numbers travel as variables.
 * @param {number} prCount
 * @returns {string} the GraphQL query; its variables are $owner, $name, $pr0…
 */
export function buildReviewThreadsQuery(prCount) {
  const positions = Array.from({ length: prCount }, (_, position) => position)
  return [
    `query ($owner: String!, $name: String!, ${positions.map((position) => `$pr${position}: Int!`).join(", ")}) {`,
    "  repository(owner: $owner, name: $name) {",
    ...positions.map(
      (position) =>
        `    pr${position}: pullRequest(number: $pr${position}) { ...reviewThreadsOfPr }`,
    ),
    "  }",
    "}",
    "fragment reviewThreadsOfPr on PullRequest {",
    "  author { login }",
    `  reviewThreads(last: ${REVIEW_THREADS_READ_PER_PR}) { nodes {`,
    "    isResolved path line originalLine",
    "    opening: comments(first: 1) { nodes { ...reviewComment } }",
    `    latest: comments(last: ${REVIEW_COMMENTS_READ_PER_THREAD}) { nodes { ...reviewComment } }`,
    "  } }",
    "}",
    "fragment reviewComment on PullRequestReviewComment { id url state body createdAt author { login } }",
  ].join("\n")
}

/**
 * @param {any} comment a review comment as the query returns it
 * @returns {ReviewComment}
 */
const readReviewComment = (comment) => ({
  id: comment.id,
  url: comment.url,
  author: comment.author?.login ?? null,
  writtenAt: comment.createdAt,
  text: comment.body,
})

/**
 * @param {any} thread a review thread as the query returns it
 * @returns {ReviewThread}
 */
function readReviewThread(thread) {
  const [opening] = thread.opening.nodes
  // A thread of a few comments returns its first one in both lists.
  const latest = thread.latest.nodes.filter(
    (/** @type {any} */ comment) =>
      comment.id !== opening.id && isOfSubmittedReview(comment),
  )
  return {
    url: opening.url,
    isResolved: thread.isResolved,
    file: thread.path,
    line: thread.line ?? thread.originalLine ?? null,
    comments: [opening, ...latest].map(readReviewComment),
  }
}

/**
 * @param {any} answer what GitHub answered to the query of buildReviewThreadsQuery
 * @param {number[]} numbers the pull requests asked, in the query's order
 * @returns {Record<string, ReviewThreadsOfPr>} per pull request's number
 */
export const readReviewThreadsAnswer = (answer, numbers) =>
  Object.fromEntries(
    numbers.map((number, position) => {
      const pullRequest = answer.data.repository[`pr${position}`]
      return [
        String(number),
        {
          author: pullRequest.author?.login ?? null,
          threads: pullRequest.reviewThreads.nodes
            .filter((/** @type {any} */ thread) =>
              isOfSubmittedReview(thread.opening.nodes[0]),
            )
            .map(readReviewThread),
        },
      ]
    }),
  )

/** GitHub could not be asked, or refused: not signed in, no network, a rate limit. */
export class GithubFailure extends Error {}

// A plan's pull requests with their threads and checks pass Node's default of 1 MB.
const LARGEST_GH_OUTPUT_BYTES = 64 * 1024 * 1024
// A GitHub that does not answer must not hold a command or the page for ever.
const LONGEST_WAIT_FOR_GH_MILLISECONDS = 30_000

/**
 * @param {string} repoFolder a checkout of the repo: `gh` reads its GitHub repository
 *   from the remote, and fills {owner} and {repo} itself
 * @param {string[]} ghArguments
 * @returns {string} what `gh` printed
 * @throws {GithubFailure}
 */
function runGhForText(repoFolder, ghArguments) {
  try {
    return execFileSync("gh", ghArguments, {
      cwd: repoFolder,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: LARGEST_GH_OUTPUT_BYTES,
      timeout: LONGEST_WAIT_FOR_GH_MILLISECONDS,
    })
  } catch (error) {
    const { code, stderr } = /** @type {{ code?: string, stderr: string }} */ (
      error
    )
    throw new GithubFailure(
      code === "ENOENT"
        ? "the gh command is not installed: GitHub is read through it"
        : // What `gh` says first is the reason; what follows is how to get help. It
          // says nothing when it was stopped for taking too long.
          stderr.trim().split("\n")[0] || "gh ended without saying why",
    )
  }
}

/**
 * @param {string} repoFolder
 * @param {string[]} ghArguments
 * @returns {any} the JSON `gh` printed
 * @throws {GithubFailure}
 */
const runGh = (repoFolder, ghArguments) =>
  JSON.parse(runGhForText(repoFolder, ghArguments))

/**
 * Makes a pull request that is ready a draft again: its review is asked again once the
 * work that follows is done. One of the few things pr-tree writes on GitHub.
 * @param {string} repoFolder a checkout of the repo
 * @param {number} number the pull request's
 * @throws {GithubFailure}
 */
export const convertPullRequestToDraft = (repoFolder, number) =>
  void runGhForText(repoFolder, ["pr", "ready", String(number), "--undo"])

// How much of a branch's activity is read to find its last push: the deletion of the
// branch or a few other entries may come before it.
const ACTIVITIES_READ_PER_BRANCH = 10

/**
 * Asks GitHub for the pull request of each branch, then, for each pull request that is
 * open and ready or labelled, for the last push of its branch: it tells whether a commit
 * reached it after the developer reviewed it.
 * @param {string} repoFolder a checkout of the repo
 * @param {string[]} branches the head branches of the plan; none asks nothing
 * @returns {Record<string, PrFacts | null>} per branch, its pull request
 * @throws {GithubFailure} when the pull requests cannot be read. A last push that
 *   cannot be read (GitHub keeps the activity list from some tokens) is left null.
 */
export function fetchPullRequestOfEachBranch(repoFolder, branches) {
  if (branches.length === 0) return {}
  const prOfBranch = readPullRequestsAnswer(
    runGh(repoFolder, [
      "api",
      "graphql",
      "-F",
      "owner={owner}",
      "-F",
      "name={repo}",
      "-f",
      `query=${buildPullRequestsQuery(branches.length)}`,
      ...branches.flatMap((branch, position) => [
        "-f",
        `branch${position}=${branch}`,
      ]),
    ]),
    branches,
  )
  for (const [branch, pullRequest] of Object.entries(prOfBranch))
    // A label may be the developer's sign of review, on a draft too.
    if (
      pullRequest?.state === "open" &&
      (!pullRequest.isDraft || pullRequest.labels.length > 0)
    )
      try {
        pullRequest.lastPushedAt = readLastPushOfBranchActivity(
          runGh(repoFolder, [
            "api",
            `repos/{owner}/{repo}/activity?ref=${encodeURIComponent(branch)}&per_page=${ACTIVITIES_READ_PER_BRANCH}`,
          ]),
        )
      } catch {
        // Left null: the rule that needs the last push says what it falls back on.
      }
  return prOfBranch
}

/**
 * Asks GitHub for the review threads of several pull requests, in one query.
 * @param {string} repoFolder a checkout of the repo
 * @param {number[]} numbers the pull requests; none asks nothing
 * @returns {Record<string, ReviewThreadsOfPr>} per pull request's number
 * @throws {GithubFailure}
 */
export function fetchReviewThreadsOfPullRequests(repoFolder, numbers) {
  if (numbers.length === 0) return {}
  return readReviewThreadsAnswer(
    runGh(repoFolder, [
      "api",
      "graphql",
      "-F",
      "owner={owner}",
      "-F",
      "name={repo}",
      "-f",
      `query=${buildReviewThreadsQuery(numbers.length)}`,
      // -F sends a number as a number, as the query's Int! asks.
      ...numbers.flatMap((number, position) => [
        "-F",
        `pr${position}=${number}`,
      ]),
    ]),
    numbers,
  )
}

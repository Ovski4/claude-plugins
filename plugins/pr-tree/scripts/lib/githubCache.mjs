// @ts-check
// What GitHub last said of a plan's branches, and of the review threads of its open pull
// requests, kept in the plan folder with its time, so
// that the commands and the page that run together ask GitHub once per poll and not once
// each. When GitHub cannot be read, the last good answer stays, with the reason and the
// time of the next try.
import path from "node:path"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "./commandFailure.mjs"
import {
  fetchPullRequestOfEachBranch,
  fetchReviewThreadsOfPullRequests,
  GithubFailure,
} from "./githubFacts.mjs"
import { readJsonFileIfThere, writeJsonFile } from "./jsonFiles.mjs"

const CACHE_FILE = "github.json"
const REVIEW_THREADS_CACHE_FILE = "github-review-threads.json"
// A GitHub that keeps failing is asked less and less often, up to this.
const LONGEST_WAIT_BEFORE_RETRY_SECONDS = 300

/**
 * @typedef {object} SourceHealth how far what is shown of GitHub can be trusted
 * @property {string | null} readAt when GitHub last answered, ISO 8601; null when it
 *   never did, or when the plan has no branch to ask about
 * @property {string | null} error why the last try failed, in `gh`'s words; null when it
 *   did not fail
 * @property {string | null} retryAt when GitHub is asked again after a failure; null
 *   when the last try did not fail
 */
/**
 * @typedef {object} GithubFacts
 * @property {Record<string, import("./githubFacts.mjs").PrFacts | null>} prOfBranch per
 *   branch asked, its pull request as last read; null for a branch without one, or never
 *   read
 * @property {SourceHealth} health
 */
/**
 * @typedef {object} CacheHealth what a cache file keeps beside the answers: github.json
 *   the pull request of each branch, in `prOfBranch`; github-review-threads.json the
 *   threads of each pull request, in `threadsOfPr`
 * @property {string | null} readAt
 * @property {string | null} error
 * @property {number} failureCount the failures in a row since GitHub last answered
 * @property {string | null} retryAt
 */
/**
 * @typedef {CacheHealth & { prOfBranch: Record<string, import("./githubFacts.mjs").PrFacts | null> }} GithubCache
 *   what github.json keeps
 */

/** @type {CacheHealth} */
const NOTHING_READ_YET = {
  readAt: null,
  error: null,
  failureCount: 0,
  retryAt: null,
}

/**
 * @param {string} isoTime
 * @param {number} seconds
 * @returns {string} the time that many seconds later, ISO 8601
 */
const addSeconds = (isoTime, seconds) =>
  new Date(Date.parse(isoTime) + seconds * 1000).toISOString()

/**
 * What GitHub answered of some things, a branch or a pull request each: from the last
 * poll when it is younger than the poll time and has them all, from GitHub otherwise.
 * After a failure the last good answer stays, and GitHub is asked again later and later.
 * @template Answer
 * @param {object} input
 * @param {string} input.cacheFile where the answer is kept, in the plan folder
 * @param {string} input.answersField the field of the cache file that holds the answer
 *   of each thing asked
 * @param {string[]} input.keys the things asked about; none asks nothing
 * @param {number} input.pollSeconds how long an answer of GitHub is reused
 * @param {string} input.now ISO 8601
 * @param {(keys: string[]) => Record<string, Answer>} input.ask asks GitHub
 * @returns {{ answerOfKey: Record<string, Answer | null>, health: SourceHealth }} per
 *   thing asked, its answer as last read; null for one never read
 */
function readThroughCache({
  cacheFile,
  answersField,
  keys,
  pollSeconds,
  now,
  ask,
}) {
  const kept =
    readJsonFileIfThere(cacheFile) ??
    /** @type {any} */ ({ ...NOTHING_READ_YET, [answersField]: {} })
  /** @type {Record<string, Answer>} */
  const keptAnswers = kept[answersField]
  const isKeptAnswerYoungEnough =
    kept.readAt !== null &&
    kept.error === null &&
    keys.every((key) => key in keptAnswers) &&
    now < addSeconds(kept.readAt, pollSeconds)
  const isWaitingBeforeRetry = kept.retryAt !== null && now < kept.retryAt

  let current = kept
  if (keys.length && !isKeptAnswerYoungEnough && !isWaitingBeforeRetry) {
    try {
      current = { ...NOTHING_READ_YET, readAt: now, [answersField]: ask(keys) }
    } catch (error) {
      // A mistake of the code is not GitHub failing: it stops the command.
      if (!(error instanceof GithubFailure)) throw error
      current = {
        ...kept,
        error: error.message,
        failureCount: kept.failureCount + 1,
        retryAt: addSeconds(
          now,
          Math.min(
            pollSeconds * 2 ** kept.failureCount,
            LONGEST_WAIT_BEFORE_RETRY_SECONDS,
          ),
        ),
      }
    }
    writeJsonFile(cacheFile, current)
  }
  const currentAnswers = current[answersField]
  return {
    answerOfKey: Object.fromEntries(
      keys.map((key) => [key, currentAnswers[key] ?? null]),
    ),
    // Nothing asked of GitHub: an earlier failure is not this reading's.
    health: keys.length
      ? {
          readAt: current.readAt,
          error: current.error,
          retryAt: current.retryAt,
        }
      : { readAt: null, error: null, retryAt: null },
  }
}

/**
 * The pull request of each branch of a plan: from the last poll when it is younger than
 * the settings' poll time, from GitHub otherwise.
 * @param {object} input
 * @param {string} input.mainCheckout
 * @param {string} input.planFolder
 * @param {string[]} input.branches the head branches of the plan
 * @param {number} input.pollSeconds how long an answer of GitHub is reused
 * @param {string} input.now ISO 8601
 * @param {typeof fetchPullRequestOfEachBranch} [input.fetchPullRequests] what asks GitHub
 * @returns {GithubFacts}
 */
export function readGithubFacts({
  mainCheckout,
  planFolder,
  branches,
  pollSeconds,
  now,
  fetchPullRequests = fetchPullRequestOfEachBranch,
}) {
  const { answerOfKey, health } = readThroughCache({
    cacheFile: path.join(planFolder, CACHE_FILE),
    answersField: "prOfBranch",
    keys: branches,
    pollSeconds,
    now,
    ask: (keys) => fetchPullRequests(mainCheckout, keys),
  })
  return { prOfBranch: answerOfKey, health }
}

/**
 * The pull request of each branch as GitHub last gave it, without asking it: for a
 * reader that only needs what is already known, such as which leaves are merged.
 * @param {string} planFolder
 * @returns {Record<string, import("./githubFacts.mjs").PrFacts | null>} per branch
 *   already asked about; none before the first poll
 */
export const readKeptPullRequests = (planFolder) =>
  /** @type {GithubCache | null} */ (
    readJsonFileIfThere(path.join(planFolder, CACHE_FILE))
  )?.prOfBranch ?? {}

/**
 * The review threads of the plan's open pull requests: from the last poll when it is
 * younger than the settings' `github.reviewCommentPollSeconds`, from GitHub otherwise.
 * Kept apart from the pull requests, at a pace of its own: the developer's answer in a
 * thread is awaited by an orchestrator.
 * @param {object} input
 * @param {string} input.mainCheckout
 * @param {string} input.planFolder
 * @param {number[]} input.numbers the open pull requests of the plan's leaves
 * @param {number} input.pollSeconds how long an answer of GitHub is reused
 * @param {string} input.now ISO 8601
 * @param {typeof fetchReviewThreadsOfPullRequests} [input.fetchReviewThreads] what asks
 *   GitHub
 * @returns {Record<string, import("./githubFacts.mjs").ReviewThreadsOfPr>} per pull
 *   request's number; none for one never read, GitHub failing since it opened
 */
export const readReviewThreads = ({
  mainCheckout,
  planFolder,
  numbers,
  pollSeconds,
  now,
  fetchReviewThreads = fetchReviewThreadsOfPullRequests,
}) =>
  Object.fromEntries(
    Object.entries(
      readThroughCache({
        cacheFile: path.join(planFolder, REVIEW_THREADS_CACHE_FILE),
        answersField: "threadsOfPr",
        keys: numbers.map(String),
        pollSeconds,
        now,
        ask: (keys) => fetchReviewThreads(mainCheckout, keys.map(Number)),
      }).answerOfKey,
    ).flatMap(([number, threadsOfPr]) =>
      threadsOfPr === null ? [] : [[number, threadsOfPr]],
    ),
  )

/**
 * Asks GitHub for the pull request of one branch, now, and keeps the answer beside what
 * was last read of the plan's other branches: for a command that knows this pull
 * request has just changed, and must not wait for the next poll.
 * @param {object} input
 * @param {string} input.mainCheckout
 * @param {string} input.planFolder
 * @param {string} input.branch
 * @param {typeof fetchPullRequestOfEachBranch} [input.fetchPullRequests] what asks GitHub
 * @returns {import("./githubFacts.mjs").PrFacts | null} null for a branch without a
 *   pull request
 * @throws {import("./githubFacts.mjs").GithubFailure} when GitHub cannot be read
 */
export function refreshPullRequestOfBranch({
  mainCheckout,
  planFolder,
  branch,
  fetchPullRequests = fetchPullRequestOfEachBranch,
}) {
  const pullRequest = fetchPullRequests(mainCheckout, [branch])[branch]
  const cacheFile = path.join(planFolder, CACHE_FILE)
  /** @type {GithubCache} */
  const kept = readJsonFileIfThere(cacheFile) ?? {
    ...NOTHING_READ_YET,
    prOfBranch: {},
  }
  writeJsonFile(cacheFile, {
    ...kept,
    prOfBranch: { ...kept.prOfBranch, [branch]: pullRequest },
  })
  return pullRequest
}

/**
 * The pull request of one branch as GitHub has it now, for a command that cannot go on
 * without it.
 * @param {Parameters<typeof refreshPullRequestOfBranch>[0]} branchOfPlan
 * @param {(reason: string) => string} describeFailure the message of the command when
 *   GitHub cannot be read, from GitHub's reason
 * @returns {import("./githubFacts.mjs").PrFacts | null} null for a branch without a
 *   pull request
 * @throws {CommandFailure} when GitHub cannot be read
 */
export function refreshPullRequestOrFail(branchOfPlan, describeFailure) {
  try {
    return refreshPullRequestOfBranch(branchOfPlan)
  } catch (error) {
    // A mistake of the code is not GitHub failing: it is not answered with "again".
    if (!(error instanceof GithubFailure)) throw error
    throw new CommandFailure(
      describeFailure(error.message),
      EXIT_CODE_NOT_USABLE,
    )
  }
}

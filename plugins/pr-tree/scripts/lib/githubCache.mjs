// @ts-check
// What GitHub last said of a plan's branches, kept in the plan folder with its time, so
// that the commands and the page that run together ask GitHub once per poll and not once
// each. When GitHub cannot be read, the last good answer stays, with the reason and the
// time of the next try.
import path from "node:path"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "./commandFailure.mjs"
import { fetchPullRequestOfEachBranch, GithubFailure } from "./githubFacts.mjs"
import { readJsonFileIfThere, writeJsonFile } from "./jsonFiles.mjs"

const CACHE_FILE = "github.json"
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
 * @typedef {object} GithubCache what github.json keeps
 * @property {string | null} readAt
 * @property {Record<string, import("./githubFacts.mjs").PrFacts | null>} prOfBranch
 * @property {string | null} error
 * @property {number} failureCount the failures in a row since GitHub last answered
 * @property {string | null} retryAt
 */

/** @type {GithubCache} */
const NOTHING_READ_YET = {
  readAt: null,
  prOfBranch: {},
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
  const cacheFile = path.join(planFolder, CACHE_FILE)
  /** @type {GithubCache} */
  const kept = readJsonFileIfThere(cacheFile) ?? NOTHING_READ_YET
  const isEveryBranchKept = branches.every(
    (branch) => branch in kept.prOfBranch,
  )
  const isKeptAnswerYoungEnough =
    kept.readAt !== null &&
    kept.error === null &&
    isEveryBranchKept &&
    now < addSeconds(kept.readAt, pollSeconds)
  const isWaitingBeforeRetry = kept.retryAt !== null && now < kept.retryAt

  let current = kept
  if (branches.length && !isKeptAnswerYoungEnough && !isWaitingBeforeRetry) {
    try {
      current = {
        ...NOTHING_READ_YET,
        readAt: now,
        prOfBranch: fetchPullRequests(mainCheckout, branches),
      }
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
  return {
    prOfBranch: Object.fromEntries(
      branches.map((branch) => [branch, current.prOfBranch[branch] ?? null]),
    ),
    // A plan without a branch asks GitHub nothing: an earlier failure is not its own.
    health: branches.length
      ? {
          readAt: current.readAt,
          error: current.error,
          retryAt: current.retryAt,
        }
      : { readAt: null, error: null, retryAt: null },
  }
}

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
  const kept = readJsonFileIfThere(cacheFile) ?? NOTHING_READ_YET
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

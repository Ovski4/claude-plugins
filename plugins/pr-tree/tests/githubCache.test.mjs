// @ts-check
// When GitHub is asked again and when its last answer is reused, and what is kept of a
// GitHub that cannot be read.
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import {
  readGithubFacts,
  readReviewThreads,
  refreshPullRequestOfBranch,
  refreshPullRequestOrFail,
} from "../scripts/lib/githubCache.mjs"
import {
  GithubFailure,
  readPullRequestsAnswer,
} from "../scripts/lib/githubFacts.mjs"
import {
  buildPullRequestNode,
  readGithubCalls,
  useGithubStandInInThisProcess,
  writeGithubAnswers,
} from "./support/githubFixtures.mjs"
import { createTemporaryRepo } from "./support/temporaryRepo.mjs"

const DRAFT = /** @type {import("../scripts/lib/githubFacts.mjs").PrFacts} */ (
  readPullRequestsAnswer(
    { data: { repository: { branch0: { nodes: [buildPullRequestNode()] } } } },
    ["NC-1520-day-timeline"],
  )["NC-1520-day-timeline"]
)

/**
 * A plan folder, and a GitHub that counts how often it is asked and answers what the
 * test last gave it.
 * @param {import("node:test").TestContext} testContext
 */
function createPlanFolderAndGithub(testContext) {
  const planFolder = fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-cache-"))
  testContext.after(() => fs.rmSync(planFolder, { recursive: true }))
  const github = {
    /** @type {string[][]} */
    askedBranches: [],
    /** @type {Record<string, typeof DRAFT | null> | Error} */
    answer: {},
  }
  /**
   * @param {string} now
   * @param {string[]} [branches]
   */
  const read = (now, branches = ["NC-1520-day-timeline"]) =>
    readGithubFacts({
      mainCheckout: "/repo",
      planFolder,
      branches,
      pollSeconds: 30,
      now,
      fetchPullRequests(_repoFolder, askedBranches) {
        github.askedBranches.push(askedBranches)
        if (github.answer instanceof Error) throw github.answer
        return github.answer
      },
    })
  return { github, read }
}

test("an answer of GitHub is reused for the poll time, then asked again; a branch it lacks asks at once", (testContext) => {
  const { github, read } = createPlanFolderAndGithub(testContext)
  github.answer = { "NC-1520-day-timeline": DRAFT }
  assert.deepEqual(read("2026-11-26T10:00:00.000Z"), {
    prOfBranch: { "NC-1520-day-timeline": DRAFT },
    health: { readAt: "2026-11-26T10:00:00.000Z", error: null, retryAt: null },
  })
  github.answer = { "NC-1520-day-timeline": { ...DRAFT, isDraft: false } }
  assert.equal(
    read("2026-11-26T10:00:29.000Z").prOfBranch["NC-1520-day-timeline"]
      ?.isDraft,
    true,
  )
  assert.equal(github.askedBranches.length, 1)
  assert.deepEqual(read("2026-11-26T10:00:30.000Z"), {
    prOfBranch: { "NC-1520-day-timeline": { ...DRAFT, isDraft: false } },
    health: { readAt: "2026-11-26T10:00:30.000Z", error: null, retryAt: null },
  })

  // A leaf launched since the last poll: its branch was never asked about.
  github.answer = { "NC-1520-day-timeline": DRAFT, "NC-1520-week-rows": null }
  assert.deepEqual(
    read("2026-11-26T10:00:31.000Z", [
      "NC-1520-day-timeline",
      "NC-1520-week-rows",
    ]).prOfBranch,
    { "NC-1520-day-timeline": DRAFT, "NC-1520-week-rows": null },
  )
  assert.deepEqual(github.askedBranches.at(-1), [
    "NC-1520-day-timeline",
    "NC-1520-week-rows",
  ])
  assert.equal(github.askedBranches.length, 3)
})

test("a plan without a branch asks GitHub nothing", (testContext) => {
  const { github, read } = createPlanFolderAndGithub(testContext)
  // An earlier failure kept in the plan folder is not this reading's.
  github.answer = new GithubFailure("gh: rate limit exceeded")
  read("2026-11-26T09:00:00.000Z")
  github.askedBranches.length = 0
  assert.deepEqual(read("2026-11-26T10:00:00.000Z", []), {
    prOfBranch: {},
    health: { readAt: null, error: null, retryAt: null },
  })
  assert.equal(github.askedBranches.length, 0)
})

test("a GitHub that fails keeps its last answer, says why, and is asked less and less often", (testContext) => {
  const { github, read } = createPlanFolderAndGithub(testContext)
  github.answer = new GithubFailure("gh: rate limit exceeded")
  // Never read: nothing is known of the branch.
  assert.deepEqual(read("2026-11-26T10:00:00.000Z"), {
    prOfBranch: { "NC-1520-day-timeline": null },
    health: {
      readAt: null,
      error: "gh: rate limit exceeded",
      retryAt: "2026-11-26T10:00:30.000Z",
    },
  })
  // Not asked again before the retry time; then the wait doubles, up to 5 minutes.
  read("2026-11-26T10:00:29.000Z")
  assert.equal(github.askedBranches.length, 1)
  const retryTimes = [
    "2026-11-26T10:00:30.000Z",
    "2026-11-26T10:01:30.000Z",
    "2026-11-26T10:03:30.000Z",
    "2026-11-26T10:07:30.000Z",
    "2026-11-26T10:12:30.000Z",
  ].map((now) => read(now).health.retryAt)
  assert.deepEqual(retryTimes, [
    "2026-11-26T10:01:30.000Z",
    "2026-11-26T10:03:30.000Z",
    "2026-11-26T10:07:30.000Z",
    "2026-11-26T10:12:30.000Z",
    "2026-11-26T10:17:30.000Z",
  ])

  // GitHub answers again: the failure is forgotten.
  github.answer = { "NC-1520-day-timeline": DRAFT }
  assert.deepEqual(read("2026-11-26T10:17:30.000Z").health, {
    readAt: "2026-11-26T10:17:30.000Z",
    error: null,
    retryAt: null,
  })
  // It fails after a good answer: the answer stays, with its age.
  github.answer = new GithubFailure("gh: could not resolve host")
  assert.deepEqual(read("2026-11-26T10:18:00.000Z"), {
    prOfBranch: { "NC-1520-day-timeline": DRAFT },
    health: {
      readAt: "2026-11-26T10:17:30.000Z",
      error: "gh: could not resolve host",
      retryAt: "2026-11-26T10:18:30.000Z",
    },
  })
})

test("an error that is not GitHub's is not kept as a reason: it stops the command", (testContext) => {
  const { github, read } = createPlanFolderAndGithub(testContext)
  github.answer = new TypeError("a mistake of the code")
  assert.throws(() => read("2026-11-26T10:00:00.000Z"), TypeError)
})

test("without another way to ask given, GitHub is asked through the gh command", (testContext) => {
  const repo = createTemporaryRepo(testContext)
  useGithubStandInInThisProcess(testContext, repo)
  writeGithubAnswers(repo, {
    pullRequests: { "NC-1520-day-timeline": [buildPullRequestNode()] },
  })
  const { prOfBranch } = readGithubFacts({
    mainCheckout: repo.root,
    planFolder: repo.homeFolder,
    branches: ["NC-1520-day-timeline"],
    pollSeconds: 30,
    now: "2026-11-26T10:00:00.000Z",
  })
  assert.deepEqual(prOfBranch, { "NC-1520-day-timeline": DRAFT })
  assert.deepEqual(readGithubCalls(repo), ["api graphql"])
})

test("the pull request of one branch is asked for at once, and kept beside what was read of the others", (testContext) => {
  const repo = createTemporaryRepo(testContext)
  useGithubStandInInThisProcess(testContext, repo)
  const planFolder = repo.homeFolder
  /** @param {string} now */
  const readBothBranches = (now) =>
    readGithubFacts({
      mainCheckout: repo.root,
      planFolder,
      branches: ["NC-1520-day-timeline", "NC-1520-week-rows"],
      pollSeconds: 60,
      now,
    })
  writeGithubAnswers(repo, {
    pullRequests: { "NC-1520-day-timeline": [buildPullRequestNode()] },
  })
  readBothBranches("2026-11-26T10:00:00.000Z")
  // An agent opens the second pull request, and its command asks for it now.
  writeGithubAnswers(repo, {
    pullRequests: {
      "NC-1520-week-rows": [buildPullRequestNode({ number: 2079 })],
    },
  })
  assert.equal(
    refreshPullRequestOfBranch({
      mainCheckout: repo.root,
      planFolder,
      branch: "NC-1520-week-rows",
    })?.number,
    2079,
  )
  // Within the poll time, the next reading has both, without asking GitHub again.
  const { prOfBranch, health } = readBothBranches("2026-11-26T10:00:10.000Z")
  assert.deepEqual(
    [
      prOfBranch["NC-1520-day-timeline"]?.number,
      prOfBranch["NC-1520-week-rows"]?.number,
    ],
    [2077, 2079],
  )
  assert.equal(health.readAt, "2026-11-26T10:00:00.000Z")
  assert.equal(readGithubCalls(repo).length, 2)

  // A plan folder nothing was read for yet keeps the answer too.
  assert.equal(
    refreshPullRequestOfBranch({
      mainCheckout: repo.root,
      planFolder: repo.githubAnswersFolder,
      branch: "NC-1521-callout",
    }),
    null,
  )
})

test("a command that needs a pull request now stops on a GitHub that fails with its own words, and on a mistake of the code with the mistake", () => {
  /** @param {Error} failure what asking GitHub throws */
  const refresh = (failure) => () =>
    refreshPullRequestOrFail(
      {
        mainCheckout: "/repo",
        planFolder: "/repo/.pr-tree/plans/NC-1499",
        branch: "NC-1520-day-timeline",
        fetchPullRequests: () => {
          throw failure
        },
      },
      (reason) => `GitHub could not be read: ${reason}. Run it again.`,
    )
  assert.throws(refresh(new GithubFailure("gh: not logged in")), {
    message: "GitHub could not be read: gh: not logged in. Run it again.",
    exitCode: 2,
  })
  assert.throws(refresh(new TypeError("a mistake of the code")), TypeError)
})

test("the review threads are kept apart from the pull requests, at their own pace, and kept after a failure", (testContext) => {
  const planFolder = fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-cache-"))
  testContext.after(() => fs.rmSync(planFolder, { recursive: true }))
  /** @type {number[][]} */
  const askedNumbers = []
  /** @type {Error | null} */
  let failure = null
  /**
   * @param {string} now
   * @param {number[]} [numbers]
   */
  const read = (now, numbers = [2105]) =>
    readReviewThreads({
      mainCheckout: "/repo",
      planFolder,
      numbers,
      pollSeconds: 30,
      now,
      fetchReviewThreads(_repoFolder, numbersAsked) {
        askedNumbers.push(numbersAsked)
        if (failure) throw failure
        return Object.fromEntries(
          numbersAsked.map((number) => [
            String(number),
            { author: "dev-account", threads: [] },
          ]),
        )
      },
    })
  const noThread = { author: "dev-account", threads: [] }
  assert.deepEqual(read("2026-12-04T10:00:00.000Z"), { 2105: noThread })
  // Within 30 seconds the answer is reused; a pull request not asked yet is asked.
  read("2026-12-04T10:00:29.000Z")
  assert.deepEqual(read("2026-12-04T10:00:29.000Z", [2105, 2106]), {
    2105: noThread,
    2106: noThread,
  })
  // A failing GitHub leaves what was read; a pull request never read has no threads.
  failure = new GithubFailure("gh: HTTP 502: Bad Gateway")
  assert.deepEqual(read("2026-12-04T10:01:00.000Z", [2105, 2106, 2107]), {
    2105: noThread,
    2106: noThread,
  })
  assert.deepEqual(askedNumbers, [[2105], [2105, 2106], [2105, 2106, 2107]])
  // The pull requests' cache is another file.
  assert.deepEqual(fs.readdirSync(planFolder), ["github-review-threads.json"])
  assert.deepEqual(read("2026-12-04T10:01:00.000Z", []), {})
})

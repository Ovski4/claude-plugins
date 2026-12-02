// @ts-check
// What GitHub's answers become, and how GitHub is asked through the `gh` command.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildPullRequestsQuery,
  fetchPullRequestOfEachBranch,
  GithubFailure,
  readLastPushOfBranchActivity,
  readPullRequestsAnswer,
} from "../scripts/lib/githubFacts.mjs"
import {
  buildCheckRun,
  buildPullRequestNode,
  buildReadyEvent,
  buildReviewThread,
  readGithubCalls,
  useGithubStandInInThisProcess,
  writeGithubAnswers,
} from "./support/githubFixtures.mjs"
import { createTemporaryRepo } from "./support/temporaryRepo.mjs"

/** @param {object[]} pullRequests the pull requests of the one branch asked */
const readFactsOf = (...pullRequests) =>
  readPullRequestsAnswer(
    { data: { repository: { branch0: { nodes: pullRequests } } } },
    ["NC-1520-day-timeline"],
  )["NC-1520-day-timeline"]

test("the query asks each branch under its own name, and takes the branches as variables", () => {
  const query = buildPullRequestsQuery(2)
  assert.match(
    query,
    /^query \(\$owner: String!, \$name: String!, \$branch0: String!, \$branch1: String!\) \{/,
  )
  assert.match(query, /\n {4}branch1: pullRequests\(headRefName: \$branch1, /)
  assert.match(query, /\nfragment pullRequestFacts on PullRequest \{/)
})

test("a draft an agent opened gives its number, its base, its self-reviews and its checks", () => {
  assert.deepEqual(readFactsOf(buildPullRequestNode()), {
    number: 2077,
    url: "https://github.com/example-org/navixis/pull/2077",
    base: "feature/NC-1520",
    headCommit: "10e7f9c91a7209a0f723fccf607189070c7a786a",
    state: "open",
    isDraft: true,
    addedLines: 214,
    mergedAt: null,
    wasOpenedAsDraft: true,
    lastMarkedReadyAt: null,
    labels: [],
    selfReviewCount: 1,
    authorComments: [],
    resolvedThreadCount: 0,
    openThreads: [],
    imageCount: 0,
    checks: [
      { name: "lint (24)", result: "passed" },
      { name: "tests (24)", result: "passed" },
      { name: "build-and-push-image", result: "skipped" },
    ],
    lastPushedAt: null,
  })
  assert.equal(readFactsOf(), null)
})

test("a pull request says whether it was opened as a draft and when it was last marked ready", () => {
  const draftEvent = { __typename: "ConvertToDraftEvent" }
  const facts = [
    // Opened ready, never a draft.
    buildPullRequestNode({ isDraft: false }),
    // Opened as a draft, marked ready, back to a draft, ready again.
    buildPullRequestNode({
      isDraft: false,
      events: [
        buildReadyEvent("2026-11-26T14:28:02Z"),
        draftEvent,
        buildReadyEvent("2026-11-26T15:02:10Z"),
      ],
    }),
    // Opened ready, then made a draft.
    buildPullRequestNode({ events: [draftEvent] }),
  ].map((pullRequest) => {
    const pullRequestFacts = readFactsOf(pullRequest)
    return [
      pullRequestFacts?.wasOpenedAsDraft,
      pullRequestFacts?.lastMarkedReadyAt,
    ]
  })
  assert.deepEqual(facts, [
    [false, null],
    [true, "2026-11-26T15:02:10Z"],
    [false, null],
  ])
})

test("reviews, threads and images are counted; a thread says whether the author started it", () => {
  const facts = readFactsOf(
    buildPullRequestNode({
      state: "MERGED",
      isDraft: false,
      mergedAt: "2026-11-26T14:28:41Z",
      body: 'Before ![before](https://example.com/a.png) and after <img src="https://example.com/b.png">.',
      reviewAuthors: ["dev-account", "another-reviewer", "dev-account"],
      // A review whose author's account was deleted is nobody's own review.
      deletedAccountReviewCount: 1,
      threads: [
        buildReviewThread(true, "dev-account", 1),
        buildReviewThread(false, "dev-account", 2),
        buildReviewThread(false, "another-reviewer", 3),
        buildReviewThread(false, null, 4),
      ],
    }),
  )
  assert.deepEqual(
    {
      state: facts?.state,
      mergedAt: facts?.mergedAt,
      selfReviewCount: facts?.selfReviewCount,
      resolvedThreadCount: facts?.resolvedThreadCount,
      openThreads: facts?.openThreads,
      imageCount: facts?.imageCount,
    },
    {
      state: "merged",
      mergedAt: "2026-11-26T14:28:41Z",
      selfReviewCount: 2,
      resolvedThreadCount: 1,
      openThreads: [
        {
          url: "https://github.com/example-org/navixis/pull/2077#discussion_r2",
          isByAuthor: true,
        },
        {
          url: "https://github.com/example-org/navixis/pull/2077#discussion_r3",
          isByAuthor: false,
        },
        {
          url: "https://github.com/example-org/navixis/pull/2077#discussion_r4",
          isByAuthor: false,
        },
      ],
      imageCount: 2,
    },
  )
})

test("each check is passed, skipped, running, cancelled or failed; a commit without a check has none", () => {
  const facts = readFactsOf(
    buildPullRequestNode({
      checks: [
        buildCheckRun("lint", "SUCCESS"),
        buildCheckRun("license", "NEUTRAL"),
        buildCheckRun("e2e", "SKIPPED"),
        buildCheckRun("storybook", "CANCELLED"),
        buildCheckRun("deploy-preview", "STALE"),
        buildCheckRun("tests", ""),
        buildCheckRun("build", "FAILURE"),
        buildCheckRun("audit", "TIMED_OUT"),
        buildCheckRun("approval", "ACTION_REQUIRED"),
        buildCheckRun("runner", "STARTUP_FAILURE"),
        { __typename: "StatusContext", context: "coverage", state: "SUCCESS" },
        { __typename: "StatusContext", context: "preview", state: "PENDING" },
        { __typename: "StatusContext", context: "legacy-ci", state: "ERROR" },
      ],
    }),
  )
  assert.deepEqual(
    facts?.checks.map((check) => `${check.name}: ${check.result}`),
    [
      "lint: passed",
      "license: passed",
      "e2e: skipped",
      "storybook: cancelled",
      "deploy-preview: cancelled",
      "tests: running",
      "build: failed",
      "audit: failed",
      "approval: failed",
      "runner: failed",
      "coverage: passed",
      "preview: running",
      "legacy-ci: failed",
    ],
  )
  assert.deepEqual(
    readFactsOf(buildPullRequestNode({ checks: null }))?.checks,
    [],
  )
})

test("of several pull requests of one branch, the open one is taken, else the last one opened", () => {
  const closed = buildPullRequestNode({ number: 2070, state: "CLOSED" })
  const merged = buildPullRequestNode({ number: 2075, state: "MERGED" })
  const open = buildPullRequestNode({ number: 2077 })
  assert.equal(readFactsOf(merged, open, closed)?.number, 2077)
  // GitHub returns them newest first.
  assert.equal(readFactsOf(merged, closed)?.number, 2075)
})

test("the last push of a branch is read from its activity, whose creation and deletion of the branch are no push", () => {
  assert.equal(
    readLastPushOfBranchActivity([
      { activity_type: "branch_deletion", timestamp: "2026-11-26T16:12:01Z" },
      { activity_type: "force_push", timestamp: "2026-11-26T13:59:52Z" },
      { activity_type: "push", timestamp: "2026-11-26T13:44:33Z" },
      { activity_type: "branch_creation", timestamp: "2026-11-26T12:21:34Z" },
    ]),
    "2026-11-26T13:59:52Z",
  )
  assert.equal(
    readLastPushOfBranchActivity([
      { activity_type: "branch_creation", timestamp: "2026-11-26T12:21:34Z" },
    ]),
    null,
  )
})

test("GitHub is asked once for every branch, then for the last push of each ready pull request; a failure says why", (testContext) => {
  const repo = createTemporaryRepo(testContext)
  useGithubStandInInThisProcess(testContext, repo)
  assert.deepEqual(fetchPullRequestOfEachBranch(repo.root, []), {})
  assert.deepEqual(readGithubCalls(repo), [])

  const ready = {
    isDraft: false,
    events: [buildReadyEvent("2026-11-26T14:28:02Z")],
  }
  writeGithubAnswers(repo, {
    pullRequests: {
      "NC-1520-day-timeline": [buildPullRequestNode()],
      "NC-1520-week-rows": [buildPullRequestNode({ number: 2079, ...ready })],
      "NC-1520-week/grid": [buildPullRequestNode({ number: 2080, ...ready })],
      "NC-1518-week-profiles": [
        buildPullRequestNode({ number: 2061, state: "MERGED", ...ready }),
      ],
    },
    activity: {
      "NC-1520-week-rows": [
        { activity_type: "push", timestamp: "2026-11-26T13:44:33Z" },
      ],
    },
  })
  const prOfBranch = fetchPullRequestOfEachBranch(repo.root, [
    "NC-1520-day-timeline",
    "NC-1520-week-rows",
    "NC-1520-week/grid",
    "NC-1518-week-profiles",
    "NC-1521-callout",
  ])
  assert.deepEqual(
    Object.entries(prOfBranch).map(([branch, pullRequest]) => [
      branch,
      pullRequest && [pullRequest.number, pullRequest.lastPushedAt],
    ]),
    [
      ["NC-1520-day-timeline", [2077, null]],
      ["NC-1520-week-rows", [2079, "2026-11-26T13:44:33Z"]],
      // Its activity cannot be read: its last push stays unknown.
      ["NC-1520-week/grid", [2080, null]],
      ["NC-1518-week-profiles", [2061, null]],
      ["NC-1521-callout", null],
    ],
  )
  assert.deepEqual(readGithubCalls(repo), [
    "api graphql",
    "api repos/{owner}/{repo}/activity?ref=NC-1520-week-rows&per_page=10",
    "api repos/{owner}/{repo}/activity?ref=NC-1520-week%2Fgrid&per_page=10",
  ])

  writeGithubAnswers(repo, {
    failure:
      "gh: To get started with GitHub CLI, please run: gh auth login\nmore",
  })
  assert.throws(
    () => fetchPullRequestOfEachBranch(repo.root, ["NC-1520-day-timeline"]),
    (error) =>
      error instanceof GithubFailure &&
      error.message ===
        "gh: To get started with GitHub CLI, please run: gh auth login",
  )
  writeGithubAnswers(repo, { failure: "" })
  assert.throws(
    () => fetchPullRequestOfEachBranch(repo.root, ["NC-1520-day-timeline"]),
    /gh ended without saying why/,
  )
  process.env.PATH = "/nonexistent"
  assert.throws(
    () => fetchPullRequestOfEachBranch(repo.root, ["NC-1520-day-timeline"]),
    /the gh command is not installed: GitHub is read through it/,
  )
})

test("a label gives when it was last put on, unless that is older than the label events read", () => {
  const node = buildPullRequestNode({
    labels: [
      { name: "reviewed", addedAt: "2026-11-27T10:12:29Z" },
      { name: "frontend", addedAt: "2026-11-20T09:00:00Z" },
    ],
  })
  node.labelEvents.nodes = node.labelEvents.nodes.slice(0, 1)
  assert.deepEqual(readFactsOf(node)?.labels, [
    { name: "reviewed", addedAt: "2026-11-27T10:12:29Z" },
    { name: "frontend", addedAt: null },
  ])
})

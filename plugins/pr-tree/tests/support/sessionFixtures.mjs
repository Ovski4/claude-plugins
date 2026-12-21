// @ts-check
// What a real leaf produced, taken from the orchestrator session of the story NC-1394 on
// 2026-11-27: the leaf NC-1435 "history leftovers" (PR #2105), its five commits, what
// its /simplify and /code-review found, and its final report, re-entered in the formats
// of pr-tree. Hashes are lengthened to 40 characters; nothing else is invented.

export const NC_1435_MERGE_BASE = "c7cffd9c4e650a08be8a6f68a339b70bcf0e2ed4"

/**
 * The leaf's commits, oldest first.
 * @type {import("../../scripts/lib/gitFacts.mjs").LeafCommit[]}
 */
export const NC_1435_COMMITS = [
  {
    sha: "4bafb6e80d1f2a3b4c5d6e7f8091a2b3c4d5e6f7",
    subject:
      "feat(e2e): erase the history rows of deleted seeded devices | NC-1435",
    trailers: [],
  },
  {
    sha: "2e97b1cf3a1b2c3d4e5f60718293a4b5c6d7e8f9",
    subject:
      "refactor(e2e): record each fake history query as it is sent | NC-1435",
    trailers: [],
  },
  {
    sha: "9cb639531f0e1d2c3b4a5968778695a4b3c2d1e0",
    subject:
      "docs(e2e): say when DeviceLastStatus keeps a deleted device's rows | NC-1435",
    trailers: [],
  },
  {
    sha: "a872391300112233445566778899aabbccddeeff",
    subject:
      "docs(e2e): say deleteHistoryRows trusts its caller on devices still in the app | NC-1435",
    trailers: [],
  },
  {
    sha: "e97645a67ffeeddccbbaa9988776655443322110",
    subject:
      "fix(e2e): keep the delete's error when the history rollback fails too | NC-1435",
    trailers: [],
  },
]

/** @type {import("../../scripts/lib/gitFacts.mjs").LeafGitFacts} */
export const NC_1435_GIT_FACTS = {
  head: NC_1435_COMMITS[4].sha,
  headCommittedAt: "2026-11-27T08:20:00.000Z",
  mergeBase: NC_1435_MERGE_BASE,
  commits: NC_1435_COMMITS,
  changedFiles: [
    {
      path: "e2e/src/seed/historyLeftovers.ts",
      change: "added",
      addedLines: 81,
    },
    {
      path: "e2e/tests/guards/historyLeftovers.test.ts",
      change: "added",
      addedLines: 95,
    },
  ],
}

/** @returns {import("../../scripts/lib/findings.mjs").FindingsFile} */
export const buildSimplifyFindingsOfNc1435 = () => ({
  step: "simplify",
  target: { base: "c7cffd9c4", head: "4bafb6e80" },
  findings: [
    {
      title: "The fake client's ternary hides which query is recorded.",
      decision: "kept",
      commit: {
        sha: "2e97b1cf3",
        subject:
          "refactor(e2e): record each fake history query as it is sent | NC-1435",
      },
    },
    {
      title: "The count's Promise.all gains nothing over sequential queries.",
      decision: "skipped",
      reason: "No gain either way: one pg client queues the queries anyway.",
    },
    {
      title: "The comment on DeviceLastStatus is false for the app.",
      decision: "kept",
      commit: {
        sha: "9cb639531",
        subject:
          "docs(e2e): say when DeviceLastStatus keeps a deleted device's rows | NC-1435",
      },
    },
    {
      title:
        "A guard test could check the table list against the Prisma schema.",
      decision: "skipped",
      reason: "Outside the brief, only 3 tables.",
    },
  ],
})

/** @returns {import("../../scripts/lib/findings.mjs").FindingsFile} */
export const buildReviewFindingsOfNc1435 = () => ({
  step: "review",
  target: { base: "c7cffd9c4", head: "9cb639531" },
  findings: [
    {
      title:
        "deleteHistoryRows does not check that the device is gone from the app.",
      decision: "kept",
      commit: {
        sha: "a87239130",
        subject:
          "docs(e2e): say deleteHistoryRows trusts its caller on devices still in the app | NC-1435",
      },
    },
    {
      title: "Nothing calls the two exported functions.",
      decision: "skipped",
      decidedInBrief: true,
    },
    {
      title: "A failing rollback masks the delete's error.",
      decision: "kept",
      commit: {
        sha: "e97645a67",
        subject:
          "fix(e2e): keep the delete's error when the history rollback fails too | NC-1435",
      },
    },
    {
      title: "DeviceLastStatus rows with a null serial number are not deleted.",
      decision: "skipped",
      reason: "Seeded devices always have a serial number.",
    },
    {
      title: "countHistoryRowsBySeedSerialNumber has no test.",
      decision: "question",
      questionId: "q2",
    },
  ],
  note: "5 findings: one important, four nits.",
  reviewModel: "opus",
})

/** The leaf NC-1435 as a plan would hold it. */
export const NC_1435_OWNED_FILES = /** @type {const} */ ([
  { path: "e2e/src/seed/historyLeftovers.ts", change: "create" },
  { path: "e2e/tests/guards/historyLeftovers.test.ts", change: "create" },
])

/** @returns {import("../../scripts/lib/report.mjs").Report} */
export const buildReportOfNc1435 = () => ({
  prUrl: "https://github.com/example-org/navixis/pull/2105",
  diffLines: 176,
  exports: [
    {
      name: "historyTablesKeptAfterDeletion",
      signature:
        'historyTablesKeptAfterDeletion = ["DeviceLastValue", "DeviceLastStatus", "DeviceAggregate"] as const',
      file: "e2e/src/seed/historyLeftovers.ts",
    },
    {
      name: "deleteHistoryRows",
      signature:
        "deleteHistoryRows(historyDatabase: Client, serialNumbers: string[]): Promise<void>",
      file: "e2e/src/seed/historyLeftovers.ts",
    },
  ],
  tests: [
    "refuses a serial number that is not seeded, before any query",
    "deletes from the three history tables inside one transaction",
    "rolls back and rethrows when a delete fails",
    "rethrows the delete's error when the rollback fails too",
    "sends no query for an empty list",
  ],
  checks: [
    {
      command: "vitest run tests/guards tests/frames tests/datasets",
      result: "passed",
    },
    { command: "pnpm --filter @nexelec/e2e lint", result: "passed" },
  ],
  findings: {
    simplify: { kept: 2, skipped: 2 },
    review: { kept: 2, skipped: 2 },
  },
  questions: [
    {
      id: "q1",
      text: "Should DeviceLastStatus stay in the list of history tables to erase?",
      options: [
        "Keep it as a fallback",
        "Drop it from the list",
        "First check whether rows are really left behind in the local stack",
      ],
      recommended: 0,
      context:
        "The app already deletes this table's rows when it gets the deletion's recompute message. Rows are left only if that message is lost.",
      thread: "https://github.com/example-org/navixis/pull/2105#discussion_r1",
      excerpts: [
        {
          label: "The tables the seed erases",
          text: 'const HISTORY_TABLES = ["DeviceHistory", "DeviceEvent", "DeviceLastStatus"]',
        },
      ],
    },
    {
      id: "q2",
      text: "Should countHistoryRowsBySeedSerialNumber get a test with the fake client?",
      options: ["No: the manual local run covers it", "Yes, add it"],
      recommended: 0,
      excerpts: [
        {
          label: "The manual local run",
          text: "3 rows left for the serial number of the seed",
        },
      ],
    },
  ],
  lockfileChanges: [],
  sharedFilesTouched: [],
  filesTouched: [
    "e2e/src/seed/historyLeftovers.ts",
    "e2e/tests/guards/historyLeftovers.test.ts",
  ],
  unsettledChoices: [
    {
      choice: "oxlint warns no-unsafe-type-assertion twice",
      taken: "Silenced each with a disable comment and its reason",
      why: "The same way as in e2e/src/publicApiTestKeys.ts",
    },
  ],
  briefProblems: [
    'The brief says the 3 history tables "keep" the rows after the app deletes a device: not exactly true for DeviceLastStatus.',
  ],
})

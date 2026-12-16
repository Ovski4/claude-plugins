// @ts-check
// The steps a command proves (checks, smoke), the size limit, the findings files, and a
// leaf whose branch is gone.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildSettings,
  computeLeafOfNc1435,
  listStateOfEachStep,
  NC_1435_CHECKS_RUN,
  NC_1435_LEAF,
  NC_1435_SETUP_RUN,
  NC_1435_SMOKE_COMMAND,
  NC_1435_SMOKE_RUN,
} from "./support/leafFactsFixtures.mjs"
import {
  NC_1435_COMMITS,
  NC_1435_GIT_FACTS,
} from "./support/sessionFixtures.mjs"

/**
 * @param {import("../scripts/lib/computeState.mjs").LeafChecklist} leafState
 * @param {string} stepId
 */
const stepOf = (leafState, stepId) =>
  /** @type {import("../scripts/lib/computeState.mjs").StepState} */ (
    leafState.steps.find((step) => step.id === stepId)
  )

test("checks that passed are stale once a commit came after them, and failed only on the last commit", () => {
  const checksBeforeTheReviews = {
    ...NC_1435_CHECKS_RUN,
    head: NC_1435_COMMITS[2].sha,
  }
  const stale = computeLeafOfNc1435({
    runs: [NC_1435_SETUP_RUN, checksBeforeTheReviews],
  })
  assert.equal(stepOf(stale, "checks").state, "waiting")
  assert.equal(stepOf(stale, "checks").facts.commitsSince, 2)
  // The code step only needs the checks to have run on one of the leaf's commits.
  assert.equal(stepOf(stale, "code").state, "done")

  // A run on a commit that left the branch (the branch was brought up to date).
  const afterRebase = computeLeafOfNc1435({
    runs: [NC_1435_SETUP_RUN, { ...NC_1435_CHECKS_RUN, head: "0".repeat(40) }],
  })
  assert.equal(stepOf(afterRebase, "checks").facts.commitsSince, 5)
  assert.equal(stepOf(afterRebase, "code").state, "waiting")

  const failedOnHead = computeLeafOfNc1435({
    runs: [
      NC_1435_SETUP_RUN,
      {
        ...NC_1435_CHECKS_RUN,
        commands: [
          {
            command: "pnpm exec tsc --noEmit",
            exitCode: 2,
            skipped: false,
            seconds: 8,
          },
        ],
      },
    ],
  })
  assert.equal(stepOf(failedOnHead, "checks").state, "failed")
  assert.equal(
    stepOf(failedOnHead, "checks").facts.failedCommand,
    "pnpm exec tsc --noEmit",
  )

  // A run that skipped every command checked nothing.
  const everyCommandSkipped = computeLeafOfNc1435({
    runs: [
      NC_1435_SETUP_RUN,
      { ...NC_1435_CHECKS_RUN, commands: [NC_1435_CHECKS_RUN.commands[1]] },
    ],
  })
  assert.equal(stepOf(everyCommandSkipped, "checks").state, "waiting")
  // A package with no check command at all has nothing to wait for.
  const noCheckConfigured = computeLeafOfNc1435({
    runs: [NC_1435_SETUP_RUN, { ...NC_1435_CHECKS_RUN, commands: [] }],
  })
  assert.equal(stepOf(noCheckConfigured, "checks").state, "done")

  // A failure on an older commit asks for a new run, it is not a failure of the leaf as it is.
  const failedBefore = computeLeafOfNc1435({
    runs: [
      NC_1435_SETUP_RUN,
      {
        ...checksBeforeTheReviews,
        commands: [
          {
            command: "pnpm exec tsc --noEmit",
            exitCode: 2,
            skipped: false,
            seconds: 8,
          },
        ],
      },
    ],
  })
  assert.equal(stepOf(failedBefore, "checks").state, "waiting")

  // In a repo that turns the checks off, the code step waits for no run of them.
  const withoutChecksStep = computeLeafOfNc1435(
    { runs: [NC_1435_SETUP_RUN] },
    { settings: buildSettings({ steps: { checks: { enabled: false } } }) },
  )
  assert.deepEqual(
    [
      stepOf(withoutChecksStep, "checks").state,
      stepOf(withoutChecksStep, "code").state,
    ],
    ["not-applicable", "done"],
  )
})

test("a leaf whose plan gives a smoke command waits for it to pass on the last commit, as for the checks", () => {
  const leaf = { ...NC_1435_LEAF, smokeRun: NC_1435_SMOKE_COMMAND }
  const runsBeforeSmoke = [NC_1435_SETUP_RUN, NC_1435_CHECKS_RUN]
  assert.equal(
    stepOf(computeLeafOfNc1435({ runs: runsBeforeSmoke }, { leaf }), "smoke")
      .state,
    "waiting",
  )
  assert.deepEqual(
    stepOf(
      computeLeafOfNc1435(
        { runs: [...runsBeforeSmoke, NC_1435_SMOKE_RUN] },
        { leaf },
      ),
      "smoke",
    ),
    {
      id: "smoke",
      state: "done",
      proof: "command",
      level: "observed",
      at: "2026-11-27T08:20:20.000Z",
      facts: {
        commands: ["pnpm --filter @nexelec/e2e seed:clean"],
        skippedCommands: [],
        seconds: 9.4,
        head: "e97645a67ffeeddccbbaa9988776655443322110",
        commitsSince: 0,
      },
    },
  )
  const staleSmoke = stepOf(
    computeLeafOfNc1435(
      {
        runs: [
          ...runsBeforeSmoke,
          { ...NC_1435_SMOKE_RUN, head: NC_1435_COMMITS[2].sha },
        ],
      },
      { leaf },
    ),
    "smoke",
  )
  assert.deepEqual(
    [staleSmoke.state, staleSmoke.facts.commitsSince],
    ["waiting", 2],
  )
})

test("a leaf over the line limit fails its code step, unless the agent declared the lines over it as only moved or the developer accepted its size", () => {
  const bigDiff = {
    ...NC_1435_GIT_FACTS,
    changedFiles: [
      ...NC_1435_GIT_FACTS.changedFiles,
      {
        path: "e2e/src/seed/moved.ts",
        change: /** @type {const} */ ("added"),
        addedLines: 300,
      },
      {
        path: "e2e/src/seed/seed.css",
        change: /** @type {const} */ ("added"),
        addedLines: 900,
      },
    ],
  }
  const overLimit = computeLeafOfNc1435({ git: bigDiff, report: null })
  assert.equal(stepOf(overLimit, "code").state, "failed")
  assert.deepEqual(
    [
      stepOf(overLimit, "code").facts.lines,
      stepOf(overLimit, "code").facts.zone,
    ],
    [429, "over-limit"],
  )
  assert.equal(overLimit.lines.count, 429)
  // 176 raw lines of the fixture, 95 of them in test files counted half, and 300 here.
  assert.equal(overLimit.lines.rawCount, 476)

  const withMovedLines = computeLeafOfNc1435({
    git: bigDiff,
    declaredMovedLines: 60,
  })
  assert.equal(stepOf(withMovedLines, "code").state, "done")
  assert.deepEqual(
    [
      stepOf(withMovedLines, "code").facts.lines,
      stepOf(withMovedLines, "code").facts.movedLines,
      stepOf(withMovedLines, "code").facts.zone,
    ],
    [429, 60, "over-target"],
  )

  /** @param {number} acceptedLines */
  const withSizeAccepted = (acceptedLines) =>
    stepOf(
      computeLeafOfNc1435({
        git: bigDiff,
        sizeAcceptance: {
          acceptedLines,
          lineKind: "weighted",
          words: "OK pour 429 lignes, le correctif devait aller dans cette PR",
          acceptedAt: "2026-12-04T09:00:00.000Z",
          head: NC_1435_COMMITS[4].sha,
        },
      }),
      "code",
    )
  const accepted = withSizeAccepted(429)
  assert.equal(accepted.state, "done")
  assert.deepEqual(
    [accepted.facts.zone, accepted.facts.isWithinAcceptedSize],
    ["over-limit", true],
  )
  // The leaf grew past the size the developer accepted.
  const outgrown = withSizeAccepted(420)
  assert.equal(outgrown.state, "failed")
  assert.equal(outgrown.facts.isWithinAcceptedSize, false)
})

test("an accepted findings file fails its step when a kept finding's commit left the branch", () => {
  const withoutTheLastCommit = computeLeafOfNc1435({
    git: { ...NC_1435_GIT_FACTS, commits: NC_1435_COMMITS.slice(0, 4) },
  })
  assert.equal(stepOf(withoutTheLastCommit, "simplify").state, "done")
  assert.equal(stepOf(withoutTheLastCommit, "review").state, "failed")
  assert.deepEqual(stepOf(withoutTheLastCommit, "review").facts.problems, [
    '"findings[2].commit" is not on the leaf\'s branch: e97645a67 "fix(e2e): keep the delete\'s error when the history rollback fails too | NC-1435"',
  ])
})

test("a leaf whose branch is gone keeps the steps its files prove", () => {
  const withoutBranch = computeLeafOfNc1435({ git: null })
  assert.equal(withoutBranch.lines.count, null)
  assert.deepEqual(
    ["setup", "code", "checks", "simplify", "review", "report"].map(
      (stepId) => listStateOfEachStep(withoutBranch)[stepId],
    ),
    ["done", "waiting", "waiting", "done", "done", "done"],
  )
})

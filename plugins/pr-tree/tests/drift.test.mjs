// @ts-check
// Where a leaf departs from the approved plan, kind by kind, and how each is said.
import assert from "node:assert/strict"
import { test } from "node:test"
import { describeDriftItem } from "../scripts/lib/driftText.mjs"
import { buildPrFacts } from "./support/githubFixtures.mjs"
import {
  buildSettings,
  computeStateOfPlan,
  FACTS_OF_LEAF_NEVER_LAUNCHED,
} from "./support/leafFactsFixtures.mjs"
import {
  buildReportOfNc1435,
  NC_1435_COMMITS,
  NC_1435_GIT_FACTS,
} from "./support/sessionFixtures.mjs"
import {
  buildFactsOfReportedLeaf,
  buildStackedPlan,
  FEATURE_BRANCH,
  LEAF_3_BRANCH,
  MARKED_READY,
} from "./support/stackedStory.mjs"

const NEVER_LAUNCHED = FACTS_OF_LEAF_NEVER_LAUNCHED

/**
 * The drift of the story whose leaf 3 reported with a draft pull request, the leaf 2
 * being merged and the leaf 4 not launched.
 * @param {object} [changes]
 * @param {import("../scripts/lib/leafFacts.mjs").LeafFacts} [changes.factsOfLeaf3]
 * @param {import("../scripts/lib/leafFacts.mjs").LeafFacts} [changes.factsOfLeaf4]
 * @param {Partial<Parameters<typeof computeStateOfPlan>[0]>} [changes.facts]
 * @returns {string[]} "3 over-limit: 129 lines, over the limit of 125"
 */
const describeDrift = ({
  factsOfLeaf3 = buildFactsOfReportedLeaf("3"),
  factsOfLeaf4 = NEVER_LAUNCHED,
  facts = {},
} = {}) =>
  computeStateOfPlan({
    plan: buildStackedPlan(),
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", { state: "MERGED" }),
      3: factsOfLeaf3,
      4: factsOfLeaf4,
    },
    ...facts,
  })
    .drift.filter((driftItem) => driftItem.leaf !== "2")
    .map((driftItem) => `${driftItem.leaf} ${describeDriftItem(driftItem)}`)

test("a leaf that follows the plan has no drift", () => {
  assert.deepEqual(describeDrift(), [])
  assert.deepEqual(
    computeStateOfPlan({
      plan: buildStackedPlan(),
      factsOfLeaves: {
        2: NEVER_LAUNCHED,
        3: NEVER_LAUNCHED,
        4: NEVER_LAUNCHED,
      },
    }).drift,
    [],
  )
})

test("a changed file the plan does not give to the leaf is reported, with its owner when another leaf has it", () => {
  const factsOfLeaf3 = buildFactsOfReportedLeaf(
    "3",
    {},
    {
      git: {
        ...NC_1435_GIT_FACTS,
        changedFiles: [
          ...NC_1435_GIT_FACTS.changedFiles,
          {
            path: "e2e/src/seed/serialSelection.ts",
            change: "modified",
            addedLines: 0,
          },
          { path: "e2e/package.json", change: "modified", addedLines: 0 },
          { path: "e2e/src/seed/report.ts", change: "added", addedLines: 0 },
        ],
      },
    },
  )
  assert.deepEqual(
    computeStateOfPlan({
      plan: buildStackedPlan(),
      factsOfLeaves: { 2: NEVER_LAUNCHED, 3: factsOfLeaf3, 4: NEVER_LAUNCHED },
    }).drift,
    [
      {
        leaf: "3",
        kind: "file-outside-plan",
        facts: { paths: ["e2e/package.json"] },
      },
      {
        leaf: "3",
        kind: "file-of-another-leaf",
        facts: {
          paths: ["e2e/src/seed/serialSelection.ts", "e2e/src/seed/report.ts"],
          ownerLeafIds: ["2", "4"],
        },
      },
    ],
  )
  assert.deepEqual(describeDrift({ factsOfLeaf3 }), [
    "3 file-outside-plan: it changed 1 file(s) the plan gives to no leaf: e2e/package.json",
    "3 file-of-another-leaf: it changed 2 file(s) another leaf owns: e2e/src/seed/serialSelection.ts (leaf 2), e2e/src/seed/report.ts (leaf 4)",
  ])
})

test("the size of a leaf is reported over 1.5 times its estimate, over the target and over the limit", () => {
  /** @param {Partial<import("../scripts/lib/plan.mjs").PlanSettings>} planSettings */
  const describeDriftWithPlanSettings = (
    planSettings,
    factsOfLeaf3 = buildFactsOfReportedLeaf("3"),
  ) =>
    describeDrift({
      factsOfLeaf3,
      facts: {
        plan: buildStackedPlan({
          settings: { ...buildStackedPlan().settings, ...planSettings },
        }),
      },
    })
  // 129 weighted lines (176 raw, 95 of them in test files counted half) for 180
  // estimated: nothing. For 80 estimated: over 120.
  assert.deepEqual(
    describeDrift({
      facts: { plan: buildStackedPlan({}, { estimateLines: 80 }) },
    }),
    ["3 over-estimate: 129 lines, over 1.5 times the 80 the plan estimated"],
  )
  assert.deepEqual(describeDriftWithPlanSettings({ lineTarget: 120 }), [
    "3 over-target: 129 lines, over the target of 120 and under the limit of 400; the agent gave no reason",
  ])
  assert.deepEqual(
    describeDriftWithPlanSettings(
      { lineTarget: 120 },
      buildFactsOfReportedLeaf(
        "3",
        {},
        {
          // The lines the agent declared as moved are taken off the 129.
          declaredMovedLines: 5,
          report: {
            report: {
              ...buildReportOfNc1435(),
              overTarget: "one table, no evident cut",
            },
            acceptedAt: "2026-11-27T08:30:00.000Z",
          },
        },
      ),
    ),
    [
      "3 over-target: 124 lines, over the target of 120 and under the limit of 400; the agent's reason: one table, no evident cut",
    ],
  )
  assert.deepEqual(
    describeDriftWithPlanSettings({ lineTarget: 120, lineLimit: 125 }),
    ["3 over-limit: 129 lines, over the limit of 125"],
  )
  /** @param {number} acceptedLines */
  const describeDriftOfSizeAccepted = (acceptedLines) =>
    describeDriftWithPlanSettings(
      { lineTarget: 120, lineLimit: 125 },
      buildFactsOfReportedLeaf(
        "3",
        {},
        {
          sizeAcceptance: {
            acceptedLines,
            lineKind: "weighted",
            words: "fine, keep the table in one PR",
            acceptedAt: "2026-12-04T09:00:00.000Z",
            head: NC_1435_COMMITS[4].sha,
          },
        },
      ),
    )
  // The developer's acceptance leaves the size reported, marked with their words.
  assert.deepEqual(describeDriftOfSizeAccepted(129), [
    '3 over-limit: 129 lines, over the limit of 125; accepted by the developer up to 129 lines: "fine, keep the table in one PR"',
  ])
  assert.deepEqual(describeDriftOfSizeAccepted(127), [
    "3 over-limit: 129 lines, over the limit of 125",
  ])
})

test("a pull request opened ready, into a wrong branch or onto a stacked leaf is reported", () => {
  assert.deepEqual(
    describeDrift({
      factsOfLeaf3: buildFactsOfReportedLeaf("3", {
        base: "main",
        isDraft: false,
      }),
    }),
    [
      `3 wrong-base: its PR targets main; it must target ${FEATURE_BRANCH} or NC-1434-seed-serial-selection`,
      "3 not-a-draft: its PR was opened ready, not as a draft",
    ],
  )
  // The leaf 4 was launched from the branch of the leaf 3, which is itself stacked.
  assert.deepEqual(
    describeDrift({
      factsOfLeaf4: buildFactsOfReportedLeaf(
        "4",
        { base: LEAF_3_BRANCH },
        {
          git: {
            ...NC_1435_GIT_FACTS,
            changedFiles: [
              {
                path: "e2e/src/seed/report.ts",
                change: "added",
                addedLines: 176,
              },
            ],
          },
        },
      ),
    }),
    [
      `4 wrong-base: its PR targets ${LEAF_3_BRANCH}; it must target ${FEATURE_BRANCH}`,
      `4 stack-too-deep: its PR targets ${LEAF_3_BRANCH}, the branch of the leaf 3, which is itself stacked`,
    ],
  )
  assert.deepEqual(
    describeDrift({
      factsOfLeaf3: {
        ...buildFactsOfReportedLeaf("3"),
        pr: buildPrFacts(
          { number: 2103, base: FEATURE_BRANCH, ...MARKED_READY },
          "2026-11-27T10:05:00Z",
        ),
      },
    }),
    ["3 changed-after-ready: a push reached its PR after your review"],
  )
})

test("a step of the agent done while an earlier one is not is reported, unless the earlier one only has to run again", () => {
  assert.deepEqual(
    describeDrift({
      factsOfLeaf3: buildFactsOfReportedLeaf(
        "3",
        {},
        {
          findings: { simplify: null, review: null },
        },
      ),
    }),
    [
      "3 step-out-of-order: report is done while an earlier step is not: simplify, review",
    ],
  )
  // The checks ran on the leaf's fourth commit, and a fifth came since.
  const factsWithStaleChecks = buildFactsOfReportedLeaf("3")
  factsWithStaleChecks.runs = factsWithStaleChecks.runs.map((run) =>
    run.kind === "command" && run.step === "checks"
      ? { ...run, head: NC_1435_COMMITS[3].sha }
      : run,
  )
  assert.deepEqual(describeDrift({ factsOfLeaf3: factsWithStaleChecks }), [])
})

test("the commits that break the repo's subject pattern or carry a forbidden trailer are reported", () => {
  const commitPattern = "^(feat|fix|docs)\\(\\w+\\): .+ \\| NC-\\d+$"
  /** @param {object} codeOptions the options of the step "code" in the settings */
  const describeDriftWith = (codeOptions) =>
    describeDrift({
      factsOfLeaf3: buildFactsOfReportedLeaf(
        "3",
        {},
        {
          git: {
            ...NC_1435_GIT_FACTS,
            commits: NC_1435_COMMITS.map((commit, commitIndex) =>
              commitIndex === 4
                ? {
                    ...commit,
                    trailers: [
                      "Reviewed-by: Someone <someone@example.com>",
                      "co-authored-by: A Model <model@example.com>",
                    ],
                  }
                : commit,
            ),
          },
        },
      ),
      facts: { settings: buildSettings({ steps: { code: codeOptions } }) },
    })
  assert.deepEqual(describeDriftWith({}), [])
  assert.deepEqual(
    describeDriftWith({ commitPattern, forbiddenTrailers: ["Signed-off-by"] }),
    [
      `3 commit-format: 1 commit subject(s) do not match ${commitPattern}: "refactor(e2e): record each fake history query as it is sent | NC-1435"`,
    ],
  )
  assert.deepEqual(
    describeDriftWith({
      forbiddenTrailers: ["Signed-off-by", "Co-Authored-By"],
    }),
    [
      '3 commit-format: 1 commit(s) carry a forbidden trailer (Co-Authored-By): "fix(e2e): keep the delete\'s error when the history rollback fails too | NC-1435"',
    ],
  )
  assert.match(
    describeDriftWith({
      commitPattern,
      forbiddenTrailers: ["Co-Authored-By"],
    })[0],
    /^3 commit-format: 1 commit subject\(s\) do not match .*; 1 commit\(s\) carry a forbidden trailer /,
  )
})

test("a leaf whose entry changed since the approval, or that the approved plan did not have, is reported", () => {
  const approvedPlan = buildStackedPlan(
    {},
    { estimateLines: 120, smokeRun: "pnpm seed" },
  )
  assert.deepEqual(
    describeDrift({ facts: { approvedPlan: buildStackedPlan() } }),
    [],
  )
  assert.deepEqual(describeDrift({ facts: { approvedPlan } }), [
    "3 plan-changed: its entry in the plan changed since the approval: estimateLines, smokeRun",
  ])
  assert.deepEqual(
    describeDrift({
      facts: {
        approvedPlan: {
          ...approvedPlan,
          leaves: approvedPlan.leaves.filter((leaf) => leaf.id !== "4"),
        },
      },
    }),
    [
      "3 plan-changed: its entry in the plan changed since the approval: estimateLines, smokeRun",
      "4 plan-changed: the plan did not have this leaf when it was approved",
    ],
  )
})

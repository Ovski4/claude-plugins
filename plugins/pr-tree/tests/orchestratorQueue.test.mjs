// @ts-check
// What waits for the orchestrator, in which order and with what to run: the queue
// computed from facts built by hand, then pr-tree next run as a process.
import assert from "node:assert/strict"
import { test } from "node:test"
import { describeOrchestratorQueue } from "../scripts/lib/orchestratorQueue.mjs"
import { buildCheckRun, buildPrFacts } from "./support/githubFixtures.mjs"
import {
  computeStateOfPlan,
  FACTS_OF_LEAF_NEVER_LAUNCHED,
} from "./support/leafFactsFixtures.mjs"
import { ASKED_QUESTION, buildQuestion } from "./support/questionFixtures.mjs"
import { createRepoWithLeafReadyForItsPullRequest } from "./support/reportedLeaf.mjs"
import {
  buildFactsOfReportedLeaf,
  buildStackedPlan,
  FEATURE_BRANCH,
} from "./support/stackedStory.mjs"

const CANCELLED_CHECKS = [
  buildCheckRun("lint", "SUCCESS"),
  buildCheckRun("storybook", "CANCELLED"),
]

/**
 * @param {string} type
 * @param {object} given the fields of that type
 * @param {string} [consumedAt]
 * @returns {import("../scripts/lib/inbox.mjs").InboxItem}
 */
const buildInboxItem = (type, given, consumedAt) =>
  /** @type {import("../scripts/lib/inbox.mjs").InboxItem} */ ({
    id: `20261127T084500000Z-00-${type}-a1b2c3`,
    at: "2026-11-27T08:45:00.000Z",
    via: "page",
    type,
    ...given,
    ...(consumedAt !== undefined && { consumedAt }),
  })

test("the plan's changes come first, then its approval, the answers to apply, the reports to check and the checks to run again", () => {
  const state = computeStateOfPlan({
    plan: buildStackedPlan(),
    factsOfLeaves: {
      // Reported, never checked, and a check of its pull request was cancelled.
      2: buildFactsOfReportedLeaf(
        "2",
        { checks: CANCELLED_CHECKS },
        { check: null },
      ),
      // Checked, with one answer to apply and one question still open.
      3: buildFactsOfReportedLeaf(
        "3",
        {},
        {
          questions: [
            {
              ...buildQuestion("3/1", "answered"),
              answer: {
                option: 1,
                words: "Twelve is enough.",
                at: "2026-11-27T08:50:00.000Z",
                via: "page",
                inboxItem: "20261127T085000000Z-00-answer-a1b2c3",
              },
            },
            buildQuestion("3/2", "open"),
          ],
        },
      ),
      4: FACTS_OF_LEAF_NEVER_LAUNCHED,
    },
    factsOfFeatureBranches: {
      [FEATURE_BRANCH]: {
        isPushed: true,
        pr: buildPrFacts({
          number: 2110,
          base: "main",
          checks: CANCELLED_CHECKS,
        }),
      },
    },
    inboxItems: [
      buildInboxItem("plan-approved", {
        authorization: "Go ahead.",
        planHash: "0f0f",
      }),
      buildInboxItem("plan-correction", { leaf: "4", words: "Split it." }),
      buildInboxItem("plan-correction", { words: "Too many leaves." }),
      buildInboxItem("plan-setting", { setting: "agentsPerWave", value: 3 }),
      buildInboxItem("plan-answer", { question: "q2", words: "Keep both." }),
      buildInboxItem("plan-answer", { question: "q3", option: 0 }),
      // Acted on already.
      buildInboxItem(
        "plan-correction",
        { words: "Rename the lane." },
        "2026-11-27T08:55:00.000Z",
      ),
      // Not the orchestrator's to apply from the inbox: the question carries it.
      buildInboxItem("answer", { question: "3/1", option: 1 }),
    ],
  })
  assert.deepEqual(
    state.orchestratorQueue.map(({ type, leaf }) => [type, leaf]),
    [
      ["apply-correction", "4"],
      ["apply-correction", null],
      ["apply-correction", null],
      ["apply-correction", null],
      ["apply-correction", null],
      ["approve-plan", null],
      ["apply-answer", "3"],
      ["check-report", "2"],
      ["rerun-ci", "2"],
      ["rerun-ci", null],
    ],
  )
  assert.equal(
    describeOrchestratorQueue("NC-1499", state.orchestratorQueue),
    [
      "What waits for the orchestrator on NC-1499, in the order to do it:",
      "1. apply-correction: the developer corrects the leaf 4: « Split it. »",
      "   Do: change plan.json, then: pr-tree plan render NC-1499 --corrected 4; pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-correction-a1b2c3",
      "2. apply-correction: the developer corrects the plan: « Too many leaves. »",
      "   Do: change plan.json, then: pr-tree plan render NC-1499; pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-correction-a1b2c3",
      "3. apply-correction: the developer set agentsPerWave to 3",
      "   Do: change plan.json, then: pr-tree plan render NC-1499; pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-setting-a1b2c3",
      "4. apply-correction: the developer answered the plan's question q2: « Keep both. »",
      "   Do: change plan.json, then: pr-tree plan render NC-1499; pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-answer-a1b2c3",
      "5. apply-correction: the developer answered the plan's question q3: option 0",
      "   Do: change plan.json, then: pr-tree plan render NC-1499; pr-tree inbox done NC-1499 20261127T084500000Z-00-plan-answer-a1b2c3",
      "6. approve-plan: the developer approved the plan",
      "   Do: pr-tree plan approve NC-1499 --inbox 20261127T084500000Z-00-plan-approved-a1b2c3",
      "7. apply-answer: the developer answered the question 3/1 « Keep the 24 columns on a phone? »: option 1 « No, 12 », « Twelve is enough. »",
      "   Do: act on the answer, then: pr-tree question apply NC-1499 3/1 --how <commit|no-change|new-leaf|designer-asked|brief-note>",
      "8. check-report: the agent of the leaf 2 reported, and its work is not checked at the last commit of its pull request #2102",
      "   Do: pr-tree check 2 --story NC-1499",
      "9. rerun-ci: a check of the pull request #2102 of the leaf 2 was cancelled",
      "   Do: gh run list --branch NC-1434-seed-serial-selection --status cancelled, then for each run: gh run rerun <run>",
      "10. rerun-ci: a check of the pull request #2110 of feature/NC-1499 was cancelled",
      "   Do: gh run list --branch feature/NC-1499 --status cancelled, then for each run: gh run rerun <run>",
    ].join("\n"),
  )
})

test("next prints nothing to do, then the report to check, then nothing again once it is checked", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  const next = () => repo.runPrTree("", "next", "NC-1499").output
  const NOTHING = "Nothing waits for the orchestrator on NC-1499.\n"
  assert.equal(next(), NOTHING)

  openPullRequestAndReport(
    { questions: [ASKED_QUESTION] },
    { isChecked: false },
  )
  assert.equal(
    next(),
    [
      "What waits for the orchestrator on NC-1499, in the order to do it:",
      "1. check-report: the agent of the leaf 4.2 reported, and its work is not checked at the last commit of its pull request #2105",
      "   Do: pr-tree check 4.2 --story NC-1499",
      "",
    ].join("\n"),
  )

  openPullRequestAndReport({ questions: [ASKED_QUESTION] })
  assert.equal(next(), NOTHING)
})

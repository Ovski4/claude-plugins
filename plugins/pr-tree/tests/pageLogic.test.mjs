// @ts-check
// What the page works out without a document: the state of a leaf, its box, the
// corrections and the texts the developer pastes.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildTranslate } from "../scripts/page/pageTexts.mjs"
import {
  describeLeafPlanState,
  findWhatWaitsForOrchestrator,
  findWhyApprovalIsNotOffered,
  listChecksLeftToTick,
  listLeafChecks,
} from "../scripts/page/scripts/compose.mjs"
import {
  buildApprovalText,
  buildCorrectionsText,
  findCorrectionSubject,
  removeCorrection,
  setCorrection,
} from "../scripts/page/scripts/corrections.mjs"
import {
  buildPageData,
  PROBLEM_OF_DAY_TIMELINE,
  QUESTION_ABOUT_DAY_TIMELINE as QUESTION,
} from "./support/pageDataFixtures.mjs"
import { buildPlan } from "./support/planFixtures.mjs"
import { isKeptInState } from "../scripts/page/scripts/sendToInbox.mjs"

const translate = buildTranslate("fr")

test("a leaf is ready, to decide while a question about it is open, or named after the first rule it breaks", () => {
  const draft = buildPlan({ approval: undefined })
  const ready = buildPageData({ plan: draft })
  assert.deepEqual(ready.leaves[1].planState, { state: "ready" })
  assert.equal(ready.breaksRule, false)
  const withProblems = buildPageData({
    plan: { ...draft, questions: [{ ...QUESTION, answer: 1 }] },
    problems: [
      PROBLEM_OF_DAY_TIMELINE,
      { ...PROBLEM_OF_DAY_TIMELINE, rule: "F3" },
    ],
  })
  assert.deepEqual(withProblems.leaves[1].planState, {
    state: "problem",
    rule: "L3",
  })
  // An open question comes first, and is not listed among the broken rules: the page
  // shows the question itself.
  const openQuestionProblem = {
    rule: "Q1",
    leafIds: ["4.2"],
    subject: "p1",
    text: "the question p1 waits for the developer's answer",
  }
  const toDecide = buildPageData({
    plan: { ...draft, questions: [QUESTION] },
    problems: [
      openQuestionProblem,
      { ...openQuestionProblem, leafIds: [] },
      PROBLEM_OF_DAY_TIMELINE,
    ],
  })
  assert.deepEqual(toDecide.leaves[1].planState, { state: "to-decide" })
  assert.deepEqual(toDecide.leaves[1].problems, [PROBLEM_OF_DAY_TIMELINE])
  assert.deepEqual(toDecide.planProblems, [])
  assert.equal(toDecide.breaksRule, true)
  // A question answered with an option it does not have breaks the same rule, and is
  // listed: nothing else on the page says it.
  const wronglyAnswered = buildPageData({
    plan: { ...draft, questions: [{ ...QUESTION, answer: 7 }] },
    problems: [openQuestionProblem],
  })
  assert.deepEqual(wronglyAnswered.leaves[1].planState, {
    state: "problem",
    rule: "Q1",
  })
  assert.deepEqual(
    [ready, toDecide, withProblems].map((pageData) =>
      describeLeafPlanState(pageData.leaves[1].planState, translate),
    ),
    ["Prête", "À décider", "Au-dessus de la cible"],
  )
})

test("a leaf's box can be ticked unless it breaks a rule, waits for a decision or carries a correction; its hash follows what is read", () => {
  const draft = buildPlan({ approval: undefined })
  const pageData = buildPageData({
    plan: { ...draft, questions: [{ ...QUESTION, answer: 0 }] },
  })
  const [contractCheck, dayTimelineCheck] = listLeafChecks(pageData, [])
  assert.deepEqual(
    [contractCheck.leafId, contractCheck.whyNotYet, dayTimelineCheck.whyNotYet],
    ["4.1", null, null],
  )
  assert.match(dayTimelineCheck.hash, /^4\.2:[0-9a-f]{12}$/)
  assert.deepEqual(
    [
      listLeafChecks(pageData, [
        { type: "plan-correction", leaf: "4.2", words: "Split it." },
      ]),
      listLeafChecks(pageData, [
        { type: "plan-answer", question: "p1", option: 1 },
      ]),
      listLeafChecks(pageData, [
        { type: "plan-correction", leaf: null, words: "Fewer leaves." },
        { type: "plan-setting", setting: "agentsPerWave", value: 3 },
        { type: "plan-answer", question: "p9", option: 0 },
      ]),
      listLeafChecks(
        buildPageData({ plan: draft, problems: [PROBLEM_OF_DAY_TIMELINE] }),
        [],
      ),
      listLeafChecks(
        buildPageData({ plan: { ...draft, questions: [QUESTION] } }),
        [],
      ),
    ].map((checks) => checks.map((check) => check.whyNotYet)),
    [
      [null, "corrected"],
      [null, "corrected"],
      [null, null],
      [null, "problem"],
      [null, "to-decide"],
    ],
  )
  const [, dayTimelineLeftToTick] = listLeafChecks(pageData, [])
  assert.deepEqual(
    listChecksLeftToTick(listLeafChecks(pageData, []), [contractCheck.hash]),
    [dayTimelineLeftToTick],
  )

  // A problem or a warning does not change what was read; a field or the brief does.
  /** @param {Parameters<typeof buildPageData>[0]} options */
  const hashOfDayTimeline = (options) =>
    buildPageData(options).leaves[1].readHash
  const hash = hashOfDayTimeline({ plan: draft })
  assert.equal(
    hashOfDayTimeline({ plan: draft, problems: [PROBLEM_OF_DAY_TIMELINE] }),
    hash,
  )
  const [contractLeaf, dayTimelineLeaf, ...otherLeaves] = draft.leaves
  assert.notEqual(
    hashOfDayTimeline({
      plan: {
        ...draft,
        leaves: [
          contractLeaf,
          { ...dayTimelineLeaf, estimateLines: 221 },
          ...otherLeaves,
        ],
      },
    }),
    hash,
  )
  assert.notEqual(
    hashOfDayTimeline({
      plan: draft,
      briefOfLeaf: { [dayTimelineLeaf.id]: "Another brief." },
    }),
    hash,
  )
})

test("a correction replaces the earlier one about the same thing, and the text to paste carries the developer's words", () => {
  /** @type {import("../scripts/page/scripts/corrections.mjs").Correction[]} */
  const corrections = [
    { type: "plan-correction", leaf: "4.2", words: "Split the header out." },
    { type: "plan-correction", leaf: null, words: "One leaf per screen." },
    { type: "plan-answer", question: "p1", option: 0 },
    { type: "plan-setting", setting: "agentsPerWave", value: 3 },
  ]
  assert.deepEqual(corrections.map(findCorrectionSubject), [
    "leaf:4.2",
    "plan",
    "answer:p1",
    "setting:agentsPerWave",
  ])
  const changed = setCorrection(
    setCorrection(corrections, {
      type: "plan-answer",
      question: "p1",
      option: 1,
    }),
    { type: "plan-correction", leaf: "4.1", words: "Add the slot type." },
  )
  assert.deepEqual(changed.map(findCorrectionSubject), [
    "leaf:4.2",
    "plan",
    "setting:agentsPerWave",
    "answer:p1",
    "leaf:4.1",
  ])
  assert.deepEqual(
    removeCorrection(changed, "plan").map(findCorrectionSubject),
    ["leaf:4.2", "setting:agentsPerWave", "answer:p1", "leaf:4.1"],
  )
  const pageData = {
    story: { key: "NC-1499" },
    planHash: "0f3a9c1e77aa",
    questions: [QUESTION],
  }
  assert.equal(
    buildCorrectionsText(pageData, changed),
    `Corrections to the plan of NC-1499 (plan 0f3a9c1e):
- leaf 4.2: Split the header out.
- the plan: One leaf per screen.
- setting agentsPerWave: 3
- question p1: option 1, "No, 12"
- leaf 4.1: Add the slot type.
Apply them to plan.json. My words go to developerDecisions unchanged; a leaf I corrected gets decidedBy "developer", and is named with --corrected when you render the plan again.`,
  )
  assert.equal(
    buildApprovalText(
      pageData,
      "Pour ce plan seulement, j'autorise les agents à commiter.",
    ),
    `I approve the plan of NC-1499 (plan 0f3a9c1e).
My authorization, in my own words: « Pour ce plan seulement, j'autorise les agents à commiter. »`,
  )
})

test("the approval is offered for a draft that breaks no rule, with no correction waiting here or in the inbox", () => {
  const draft = buildPlan({ approval: undefined })
  /** @type {import("../scripts/page/scripts/corrections.mjs").Correction[]} */
  const oneCorrection = [{ type: "plan-correction", leaf: null, words: "No." }]
  const NOTHING_WAITS = { isPlanChangeWaiting: false, isApprovalWaiting: false }
  assert.deepEqual(
    [
      findWhyApprovalIsNotOffered(
        buildPageData({ plan: draft }),
        [],
        NOTHING_WAITS,
      ),
      findWhyApprovalIsNotOffered(
        buildPageData({ plan: draft }),
        oneCorrection,
        NOTHING_WAITS,
      ),
      // Sent, they wait for the orchestrator.
      findWhyApprovalIsNotOffered(buildPageData({ plan: draft }), [], {
        ...NOTHING_WAITS,
        isApprovalWaiting: true,
      }),
      findWhyApprovalIsNotOffered(buildPageData({ plan: draft }), [], {
        ...NOTHING_WAITS,
        isPlanChangeWaiting: true,
      }),
      findWhyApprovalIsNotOffered(
        buildPageData({ plan: draft, problems: [PROBLEM_OF_DAY_TIMELINE] }),
        oneCorrection,
        NOTHING_WAITS,
      ),
      findWhyApprovalIsNotOffered(
        buildPageData({
          plan: draft,
          problems: [{ ...PROBLEM_OF_DAY_TIMELINE, rule: "T1", leafIds: [] }],
        }),
        [],
        NOTHING_WAITS,
      ),
      findWhyApprovalIsNotOffered(
        buildPageData({
          plan: { ...draft, questions: [QUESTION] },
          problems: [
            {
              rule: "Q1",
              leafIds: ["4.2"],
              subject: "p1",
              text: "the question p1 waits for the developer's answer",
            },
          ],
        }),
        [],
        NOTHING_WAITS,
      ),
      findWhyApprovalIsNotOffered(buildPageData(), [], {
        ...NOTHING_WAITS,
        isApprovalWaiting: true,
      }),
    ],
    [
      null,
      "corrections",
      "sent",
      "correctionsSent",
      "problems",
      "problems",
      "questions",
      "done",
    ],
  )
})

test("what this page sent counts as waiting until a state computed after it holds it", () => {
  const state = /** @type {import("../scripts/lib/computeState.mjs").State} */ (
    /** @type {unknown} */ ({
      generatedAt: "2026-11-27T09:00:00.000Z",
      waitingInInbox: { isPlanChangeWaiting: false, isApprovalWaiting: true },
    })
  )
  assert.deepEqual(
    [
      findWhatWaitsForOrchestrator(null, null),
      findWhatWaitsForOrchestrator(null, "corrections"),
      findWhatWaitsForOrchestrator(state, null),
      isKeptInState({ keptAt: "2026-11-27T08:59:59.000Z" }, state),
      isKeptInState({ keptAt: "2026-11-27T09:00:01.000Z" }, state),
      isKeptInState({ keptAt: null }, state),
      isKeptInState({ keptAt: "2026-11-27T08:59:59.000Z" }, null),
    ],
    [
      { isPlanChangeWaiting: false, isApprovalWaiting: false },
      { isPlanChangeWaiting: true, isApprovalWaiting: false },
      { isPlanChangeWaiting: false, isApprovalWaiting: true },
      true,
      false,
      false,
      false,
    ],
  )
})

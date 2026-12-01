// @ts-check
// What the page works out without a document: the state of a leaf, its box, the
// corrections and the texts the developer pastes.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildTranslate } from "../scripts/page/pageTexts.mjs"
import {
  describeLeafPlanState,
  findLeafPlanState,
  findWhyApprovalIsNotOffered,
  hashWhatIsReadOfLeaf,
  listLeafChecks,
} from "../scripts/page/scripts/compose.mjs"
import {
  buildApprovalText,
  buildCorrectionsText,
  findCorrectionSubject,
  removeCorrection,
  setCorrection,
} from "../scripts/page/scripts/corrections.mjs"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { buildPlan } from "./support/planFixtures.mjs"

const QUESTION = {
  id: "p1",
  about: ["4.2"],
  text: "Does the timeline keep its 24 columns on a phone?",
  options: ["Yes", "No, 12"],
}
const PROBLEM_OF_DAY_TIMELINE = {
  rule: "L3",
  leafIds: ["4.2"],
  subject: "500",
  text: "the leaf 4.2 is estimated at 500 lines, over the target of 300: split it",
}
const translate = buildTranslate("fr")

test("a leaf is ready, to decide while a question about it is open, or named after the first rule it breaks", () => {
  const draft = buildPlan({ approval: undefined })
  const ready = buildPageData({ plan: draft })
  assert.deepEqual(findLeafPlanState(ready.leaves[1], ready.questions), {
    state: "ready",
  })
  const withProblems = buildPageData({
    plan: { ...draft, questions: [{ ...QUESTION, answer: 1 }] },
    problems: [
      PROBLEM_OF_DAY_TIMELINE,
      { ...PROBLEM_OF_DAY_TIMELINE, rule: "F3" },
    ],
  })
  const problemState = findLeafPlanState(
    withProblems.leaves[1],
    withProblems.questions,
  )
  assert.deepEqual(problemState, { state: "problem", rule: "L3" })
  // An open question comes first: the rule it breaks is that the question is open.
  const toDecide = buildPageData({
    plan: { ...draft, questions: [QUESTION] },
    problems: [{ ...PROBLEM_OF_DAY_TIMELINE, rule: "Q1" }],
  })
  const toDecideState = findLeafPlanState(
    toDecide.leaves[1],
    toDecide.questions,
  )
  assert.deepEqual(toDecideState, { state: "to-decide" })
  assert.deepEqual(
    [
      { state: /** @type {const} */ ("ready") },
      toDecideState,
      problemState,
    ].map((state) => describeLeafPlanState(state, translate)),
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
  assert.match(dayTimelineCheck.hash, /^4\.2:[0-9a-z]+$/)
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

  // A problem or a warning does not change what was read; a field or the brief does.
  const leaf = pageData.leaves[1]
  const hash = hashWhatIsReadOfLeaf(leaf)
  assert.equal(
    hashWhatIsReadOfLeaf({ ...leaf, problems: [PROBLEM_OF_DAY_TIMELINE] }),
    hash,
  )
  assert.notEqual(hashWhatIsReadOfLeaf({ ...leaf, estimateLines: 221 }), hash)
  assert.notEqual(
    hashWhatIsReadOfLeaf({ ...leaf, brief: "Another brief." }),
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

test("the approval is offered for a draft that breaks no rule and has no correction waiting", () => {
  const draft = buildPlan({ approval: undefined })
  /** @type {import("../scripts/page/scripts/corrections.mjs").Correction[]} */
  const oneCorrection = [{ type: "plan-correction", leaf: null, words: "No." }]
  assert.deepEqual(
    [
      findWhyApprovalIsNotOffered(buildPageData({ plan: draft }), []),
      findWhyApprovalIsNotOffered(
        buildPageData({ plan: draft }),
        oneCorrection,
      ),
      findWhyApprovalIsNotOffered(
        buildPageData({ plan: draft, problems: [PROBLEM_OF_DAY_TIMELINE] }),
        oneCorrection,
      ),
      findWhyApprovalIsNotOffered(
        buildPageData({
          plan: draft,
          problems: [{ ...PROBLEM_OF_DAY_TIMELINE, rule: "T1", leafIds: [] }],
        }),
        [],
      ),
      findWhyApprovalIsNotOffered(buildPageData(), []),
    ],
    [null, "corrections", "problems", "problems", "done"],
  )
})

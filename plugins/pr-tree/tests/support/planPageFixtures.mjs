// @ts-check
// A draft plan with something of everything the Plan view draws.
import {
  buildPageData,
  QUESTION_ABOUT_DAY_TIMELINE,
} from "./pageDataFixtures.mjs"
import { buildLeaf, buildPlan } from "./planFixtures.mjs"

export const DRAFT = buildPlan({ approval: undefined })
export const WEEK_GRID_LEAF = buildLeaf({
  id: "5",
  slug: "week-grid",
  title: "Week grid",
  ticket: "NC-1499",
  estimateLines: 500,
  needs: [],
  stackedOn: "4.2",
  owns: [],
  tests: [],
  decidedBy: "developer",
})

/** A plan with something of everything the view draws. */
export const buildBusyPageData = () =>
  buildPageData({
    plan: {
      ...DRAFT,
      leaves: [...DRAFT.leaves, WEEK_GRID_LEAF],
      questions: [
        QUESTION_ABOUT_DAY_TIMELINE,
        {
          id: "p2",
          about: [],
          text: "One PR to main per sub-task?",
          options: ["Yes", "No"],
          answer: 0,
        },
      ],
      developerDecisions: ["The header comes with the week grid."],
    },
    problems: [
      {
        rule: "Q1",
        leafIds: ["4.2"],
        subject: "p1",
        text: "the question p1 waits for the developer's answer",
      },
      {
        rule: "L3",
        leafIds: ["5"],
        subject: "500",
        text: "the leaf 5 is estimated at 500 lines, over the target of 300",
      },
      {
        rule: "T1",
        leafIds: [],
        subject: "review",
        text: "nobody knows how to do the step review",
      },
    ],
    warnings: [
      {
        rule: "small-leaf",
        leafIds: ["5"],
        subject: "12",
        text: "the leaf 5 is estimated at 12 lines",
      },
    ],
  })

/** @param {HTMLElement} element */
export const textOf = (element) => element.textContent

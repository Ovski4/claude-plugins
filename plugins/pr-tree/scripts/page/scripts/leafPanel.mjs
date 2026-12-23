// @ts-check
// The panel of the leaf picked in the breakdown: what waits for the developer about it,
// what it does, its brief, and a field for their correction.
import { drawQuestion, drawWordsField } from "./choices.mjs"
import { createElement, getElement, replaceContent } from "./dom.mjs"
import {
  drawLeafPickers,
  drawLeafPlanState,
  drawProblems,
} from "./planParts.mjs"

/** @typedef {import("./planView.mjs").PlanView} PlanView */

/**
 * The lines of a text the plan may write on several lines: "Done when" lists each point
 * on its own line, so that the developer reads them one by one.
 * @param {string} text
 */
const splitIntoLines = (text) =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")

/**
 * A field's value: a list when it holds several items, plain text otherwise.
 * @param {string | string[]} value
 * @param {string} noneText what an empty list reads
 */
function drawFieldValue(value, noneText) {
  if (typeof value === "string") return createElement("dd", { text: value })
  if (value.length === 0) return createElement("dd", { text: noneText })
  if (value.length === 1) return createElement("dd", { text: value[0] })
  return createElement("dd", {}, [
    createElement(
      "ul",
      { className: "field-items" },
      value.map((item) => createElement("li", { text: item })),
    ),
  ])
}

/** @param {PlanView} view */
export function drawLeafPanel(view) {
  const { pageData, translate } = view
  const panel = getElement("leaf-panel")
  const leaf = pageData.leaves.find((each) => each.id === view.pickedLeafId)
  if (!leaf) {
    panel.replaceChildren(
      createElement("p", {
        className: "page-hint",
        text: translate("panel.noLeaf"),
      }),
    )
    return
  }
  const noLeafText = translate("panel.none")
  /**
   * @param {string[]} leafIds
   * @returns {HTMLElement} the leaves, each named by a button that picks it
   */
  const drawLinkedLeaves = (leafIds) =>
    createElement(
      "dd",
      { className: "linked-leaves" },
      drawLeafPickers(view, leafIds, noLeafText),
    )
  /** @type {[name: string, value: string | string[] | HTMLElement][]} */
  const fields = [
    ["ticket", leaf.ticket],
    ["kind", translate(`kind.${leaf.kind}`)],
    ["package", leaf.package],
    ["lane", leaf.lane],
    ["branch", leaf.targetBranch],
    ["needs", drawLinkedLeaves(leaf.needs)],
    [
      "neededBy",
      drawLinkedLeaves(
        pageData.leaves
          .filter((each) => each.needs.includes(leaf.id))
          .map((each) => each.id),
      ),
    ],
    ["tests", leaf.tests],
    ["doneWhen", splitIntoLines(leaf.doneWhen)],
    [
      "owns",
      leaf.owns.map((owned) =>
        translate(`panel.owns.${owned.change}`, { path: owned.path }),
      ),
    ],
  ]
  const readBrief = createElement("button", {
    type: "button",
    id: "brief-read",
    text: translate("panel.brief.read"),
  })
  readBrief.addEventListener("click", () => view.showBrief(leaf))
  replaceContent(panel, [
    createElement("h3", {
      className: "panel-leaf",
      text: `${leaf.id} · ${leaf.title}`,
    }),
    drawLeafPlanState("p", leaf.planState, translate),
    leaf.decidedBy === "developer"
      ? createElement("p", {
          className: "developer-words",
          text: translate("panel.developerDecision"),
        })
      : null,
    ...pageData.questions
      .filter((question) => question.about.includes(leaf.id))
      .flatMap((question) => [
        createElement("h3", { text: translate("panel.question") }),
        drawQuestion(view, question),
      ]),
    ...drawProblems(translate, translate("panel.problems"), leaf.problems),
    ...drawProblems(translate, translate("panel.warnings"), leaf.warnings),
    createElement("h3", { text: translate("panel.fields") }),
    createElement("p", { text: leaf.purpose }),
    createElement(
      "dl",
      { className: "leaf-fields" },
      fields.flatMap(([name, value]) => [
        createElement("dt", { text: translate(`panel.field.${name}`) }),
        typeof value === "object" && !Array.isArray(value)
          ? value
          : drawFieldValue(value, noLeafText),
      ]),
    ),
    createElement("h3", { text: translate("panel.brief") }),
    createElement(
      "dl",
      { className: "leaf-fields" },
      ["specific", "fixed"].flatMap((part) => [
        createElement("dt", { text: translate(`panel.brief.${part}`) }),
        createElement("dd", { text: translate(`panel.brief.${part}Parts`) }),
      ]),
    ),
    readBrief,
    drawWordsField(view, leaf.id, {
      label: translate("panel.correction"),
      placeholder: translate("panel.correction.placeholder"),
    }),
  ])
}

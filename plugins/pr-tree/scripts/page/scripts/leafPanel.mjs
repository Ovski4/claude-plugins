// @ts-check
// The panel of the leaf picked in the breakdown: what waits for the developer about it,
// what it does, its brief, and a field for their correction.
import { drawQuestion, drawWordsField } from "./choices.mjs"
import { createElement, getElement, replaceContent } from "./dom.mjs"
import { drawLeafPlanState, drawProblems } from "./planParts.mjs"

/** @typedef {import("./planView.mjs").PlanView} PlanView */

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
  /** @type {[name: string, value: string][]} */
  const fields = [
    ["ticket", leaf.ticket],
    ["kind", translate(`kind.${leaf.kind}`)],
    ["package", leaf.package],
    ["lane", leaf.lane],
    ["branch", leaf.targetBranch],
    ["needs", leaf.needs.join(", ") || translate("panel.none")],
    ["tests", leaf.tests.join(" · ") || translate("panel.none")],
    ["doneWhen", leaf.doneWhen],
    [
      "owns",
      leaf.owns
        .map((owned) =>
          translate(`panel.owns.${owned.change}`, { path: owned.path }),
        )
        .join(" · "),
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
        createElement("dd", { text: value }),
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

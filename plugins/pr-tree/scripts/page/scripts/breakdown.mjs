// @ts-check
// The breakdown of the plan: one row per leaf, grouped by the branch its PR targets.
import { findDependencyOnPickedLeaf } from "./compose.mjs"
import { createElement, getElement } from "./dom.mjs"
import { drawLeafPickers, drawLeafPlanState } from "./planParts.mjs"

/** @typedef {import("./planView.mjs").PlanView} PlanView */

const COLUMNS = ["leaf", "owns", "needs", "lines", "wave", "state", "checked"]

/**
 * @param {PlanView} view
 * @param {import("../../lib/planPageData.mjs").PageLeaf} leaf
 * @returns {HTMLTableRowElement}
 */
function drawLeafRow(view, leaf) {
  const { translate } = view
  const check = /** @type {import("./compose.mjs").LeafCheck} */ (
    view.leafChecks.find((each) => each.leafId === leaf.id)
  )
  const isPicked = view.pickedLeafId === leaf.id
  const dependencyOnPickedLeaf = findDependencyOnPickedLeaf(
    leaf,
    view.pageData.leaves.find((each) => each.id === view.pickedLeafId),
  )
  const pickButton = createElement("button", {
    type: "button",
    className: "leaf-pick",
    text: `${leaf.id} · ${leaf.title}`,
    "aria-current": isPicked ? "true" : undefined,
  })
  pickButton.addEventListener("click", () => view.pickLeaf(leaf.id))
  const checkBox = createElement("input", {
    type: "checkbox",
    "aria-label": translate("review.checked", { leaf: leaf.id }),
    title:
      check.whyNotYet === null
        ? undefined
        : translate(`review.notYet.${check.whyNotYet}`),
  })
  checkBox.checked = view.tickedHashes.includes(check.hash)
  checkBox.disabled = check.whyNotYet !== null
  checkBox.addEventListener("change", () =>
    view.tickLeaf(check.hash, checkBox.checked),
  )
  const [firstOwned, ...otherOwned] = leaf.owns
  return createElement(
    "tr",
    { "data-leaf": leaf.id, className: dependencyOnPickedLeaf ?? undefined },
    [
      createElement("td", {}, [
        pickButton,
        dependencyOnPickedLeaf
          ? createElement("span", {
              className: "dependency-on-picked",
              text: translate(`dependency.${dependencyOnPickedLeaf}`, {
                picked: String(view.pickedLeafId),
              }),
            })
          : null,
        createElement("span", { className: "leaf-detail", text: leaf.lane }),
        leaf.stackedOn === undefined
          ? null
          : createElement("span", {
              className: "leaf-detail",
              text: translate("breakdown.stackedOn", { leaf: leaf.stackedOn }),
            }),
        leaf.writtenBy === "orchestrator"
          ? createElement("span", {
              className: "leaf-detail",
              text: translate("breakdown.writtenByOrchestrator"),
            })
          : null,
      ]),
      createElement("td", {}, [
        createElement("code", { text: firstOwned?.path }),
        otherOwned.length
          ? createElement("span", {
              className: "leaf-detail",
              text: translate("breakdown.moreFiles", {
                count: otherOwned.length,
              }),
            })
          : null,
      ]),
      createElement(
        "td",
        { className: "linked-leaves" },
        drawLeafPickers(view, leaf.needs, translate("breakdown.noNeed")),
      ),
      createElement("td", { text: String(leaf.estimateLines) }),
      createElement("td", { text: String(leaf.wave) }),
      drawLeafPlanState("td", leaf.planState, translate),
      createElement("td", {}, [
        createElement(
          "label",
          {
            className: `review-check${view.pointedLeafId === leaf.id ? " pointed" : ""}`,
          },
          [checkBox],
        ),
      ]),
    ],
  )
}

/** @param {PlanView} view */
export function drawBreakdown(view) {
  const { pageData, translate } = view
  getElement("breakdown").replaceChildren(
    createElement("thead", {}, [
      createElement(
        "tr",
        {},
        COLUMNS.map((column) =>
          createElement("th", {
            scope: "col",
            text: translate(`breakdown.${column}`),
          }),
        ),
      ),
    ]),
    ...pageData.targetBranches.map((targetBranch) =>
      createElement("tbody", {}, [
        createElement("tr", { className: "target-branch" }, [
          createElement(
            "th",
            { scope: "rowgroup", colspan: String(COLUMNS.length) },
            [
              createElement("code", { text: targetBranch.branch }),
              createElement("span", {
                className: "leaf-detail",
                text: translate(`target.${targetBranch.reason}`, {
                  ticket: targetBranch.ticket ?? "",
                }),
              }),
            ],
          ),
        ]),
        ...pageData.leaves
          .filter((leaf) => targetBranch.leafIds.includes(leaf.id))
          .map((leaf) => drawLeafRow(view, leaf)),
      ]),
    ),
  )
}

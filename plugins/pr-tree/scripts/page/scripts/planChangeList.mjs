// @ts-check
// What changed in the plan since the developer approved it, listed under the banner:
// what their approval of the change covers.
import { createElement, getElement, replaceContent } from "./dom.mjs"

/**
 * @param {unknown} value a field's value in plan.json; undefined for a field the leaf
 *   does not have
 * @param {import("../pageTexts.mjs").Translate} translate
 * @returns {string} the value as the developer reads it
 */
const showFieldValue = (value, translate) =>
  value === undefined
    ? translate("change.noValue")
    : typeof value === "string"
      ? value
      : JSON.stringify(value)

/**
 * Draws the list, or hides it for a plan that did not change since its approval.
 * @param {import("../../lib/planPageData.mjs").PlanPageData} pageData
 * @param {import("../pageTexts.mjs").Translate} translate
 */
export function drawPlanChange(pageData, translate) {
  const list = getElement("plan-change")
  const { change } = pageData.approval
  list.hidden = change === null
  if (change === null) return
  /** @param {string} leafId a leaf of the plan as it is */
  const nameLeaf = (leafId) => {
    const leaf = /** @type {{ title: string }} */ (
      pageData.leaves.find((each) => each.id === leafId)
    )
    return `${leafId} · ${leaf.title}`
  }
  replaceContent(list, [
    ...change.addedLeafIds.map((leafId) =>
      createElement("li", {
        text: translate("change.added", { leaf: nameLeaf(leafId) }),
      }),
    ),
    ...change.changedLeaves.map(({ leaf, fields }) =>
      createElement(
        "li",
        { text: translate("change.changed", { leaf: nameLeaf(leaf) }) },
        [
          createElement(
            "ul",
            {},
            fields.map(({ field, before, after }) =>
              createElement("li", {
                text: `${field}: ${showFieldValue(before, translate)} → ${showFieldValue(after, translate)}`,
              }),
            ),
          ),
        ],
      ),
    ),
    ...change.removedLeafIds.map((leafId) =>
      createElement("li", {
        text: translate("change.removed", { leaf: leafId }),
      }),
    ),
    change.changedOutsideLeaves.length
      ? createElement("li", {
          text: translate("change.besideLeaves", {
            fields: change.changedOutsideLeaves.join(", "),
          }),
        })
      : null,
  ])
}

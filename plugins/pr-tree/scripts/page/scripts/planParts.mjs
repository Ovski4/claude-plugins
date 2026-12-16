// @ts-check
// What several parts of the Plan view draw the same way: where a leaf stands in the
// plan, and a list of broken rules.
import { describeLeafPlanState } from "./compose.mjs"
import { createElement } from "./dom.mjs"

/**
 * @template {"td" | "p"} TagName
 * @param {TagName} tagName
 * @param {import("../../lib/planPageData.mjs").LeafPlanState} leafPlanState
 * @param {import("../pageTexts.mjs").Translate} translate
 * @returns {HTMLElementTagNameMap[TagName]} "Prête", "À décider" or the broken rule, in
 *   the state's colour
 */
export const drawLeafPlanState = (tagName, leafPlanState, translate) =>
  createElement(tagName, {
    className: `leaf-state ${leafPlanState.state}`,
    text: describeLeafPlanState(leafPlanState, translate),
  })

/**
 * @param {import("../pageTexts.mjs").Translate} translate
 * @param {string} headingText
 * @param {import("../../lib/planRules.mjs").PlanProblem[]} problems
 * @returns {HTMLElement[]} a heading and a list; nothing for no problem
 */
export const drawProblems = (translate, headingText, problems) =>
  problems.length
    ? [
        createElement("h3", { text: headingText }),
        createElement(
          "ul",
          { className: "problems" },
          problems.map((problem) =>
            createElement("li", {
              "data-rule": problem.rule,
              text: translate("problem.about", {
                sentence: translate(`rule.${problem.rule}.sentence`),
                subject: problem.subject,
              }),
            }),
          ),
        ),
      ]
    : []

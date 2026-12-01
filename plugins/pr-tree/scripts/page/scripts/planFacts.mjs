// @ts-check
// What holds for the plan as a whole, under the breakdown: what the script checked, the
// questions and the decisions that concern no leaf in particular, the plan's settings,
// and a field for a correction of the whole plan.
import { drawQuestion, drawWordsField } from "./choices.mjs"
import { findCorrectionAbout, nameSubjectOfSetting } from "./corrections.mjs"
import { createElement, getElement } from "./dom.mjs"
import { drawProblems } from "./planParts.mjs"

/** @typedef {import("./planView.mjs").PlanView} PlanView */

/** The settings of a plan the developer changes from the page, each with its field. */
const NUMBER_SETTINGS = /** @type {const} */ ([
  "agentsPerWave",
  "lineTarget",
  "lineLimit",
])

/**
 * @param {PlanView} view
 * @param {import("./corrections.mjs").PlanSettingName} setting
 * @param {HTMLInputElement | HTMLSelectElement} field
 * @returns {HTMLLabelElement} the field under its name; a value other than the plan's
 *   asks for a change of the setting
 */
function drawSetting(view, setting, field) {
  const { pageData, translate } = view
  const valueInPlan = pageData.settings[setting]
  const subject = nameSubjectOfSetting(setting)
  const correction = findCorrectionAbout(view.corrections, subject)
  const valueShown = String(
    correction?.type === "plan-setting" ? correction.value : valueInPlan,
  )
  field.value = valueShown
  // An approved plan is frozen: changing a setting is a correction said in the
  // conversation, after which the plan is a draft again.
  field.disabled = pageData.approval.state === "approved"
  field.setAttribute("data-setting", setting)
  field.addEventListener("change", () => {
    const value =
      typeof valueInPlan === "number" ? Number(field.value) : field.value
    // A number of lines or of agents is a whole number from 1: a field emptied or
    // given anything else asks for nothing, and shows again the value that stands.
    if (typeof value === "number" && !(Number.isInteger(value) && value >= 1)) {
      field.value = valueShown
      return
    }
    if (value === valueInPlan) view.removeCorrection(subject)
    else view.setCorrection({ type: "plan-setting", setting, value })
  })
  return createElement("label", { className: "plan-setting" }, [
    createElement("span", { text: translate(`planSettings.${setting}`) }),
    field,
  ])
}

/** @param {PlanView} view */
export function drawPlanFacts(view) {
  const { pageData, translate } = view
  const toolChoice = createElement("select")
  // The plan's tool is offered even when the repo's settings do not have it: the
  // field shows what the plan holds.
  for (const toolName of new Set([
    ...pageData.toolNames,
    pageData.settings.tool,
  ]))
    toolChoice.append(new Option(toolName, toolName))
  getElement("plan-facts").replaceChildren(
    createElement("h2", {
      className: "section-heading",
      text: translate("checks.title"),
    }),
    createElement(
      "ul",
      { className: "rule-groups" },
      pageData.ruleGroups.map(({ group, ruleIds, brokenRuleIds }) =>
        createElement(
          "li",
          { className: brokenRuleIds.length ? "broken" : "held" },
          [
            createElement("strong", {
              text: translate(`checks.group.${group}`),
            }),
            createElement("span", {
              text: brokenRuleIds.length
                ? translate("checks.broken", {
                    count: brokenRuleIds.length,
                    rules: brokenRuleIds.join(", "),
                  })
                : translate("checks.held", { count: ruleIds.length }),
            }),
          ],
        ),
      ),
    ),
    ...drawProblems(
      translate,
      translate("checks.planProblems"),
      pageData.planProblems,
    ),
    ...pageData.questions
      .filter((question) => question.about.length === 0)
      .map((question) => drawQuestion(view, question)),
    ...(pageData.developerDecisions.length
      ? [
          createElement("h2", {
            className: "section-heading",
            text: translate("decisions.title"),
          }),
          createElement(
            "ul",
            { className: "developer-words" },
            pageData.developerDecisions.map((decision) =>
              createElement("li", { text: decision }),
            ),
          ),
        ]
      : []),
    createElement("h2", {
      className: "section-heading",
      text: translate("planSettings.title"),
    }),
    createElement("p", {
      className: "page-hint",
      text: translate("planSettings.frozen"),
    }),
    createElement("div", { className: "plan-settings" }, [
      drawSetting(view, "tool", toolChoice),
      ...NUMBER_SETTINGS.map((setting) =>
        drawSetting(
          view,
          setting,
          createElement("input", { type: "number", min: "1" }),
        ),
      ),
      createElement("p", { className: "plan-setting" }, [
        createElement("span", { text: translate("planSettings.handover") }),
        createElement("strong", {
          text: translate(
            `planSettings.handover.${pageData.settings.handover}`,
          ),
        }),
      ]),
      createElement("p", { className: "plan-setting" }, [
        createElement("span", {
          text: translate("planSettings.authorization"),
        }),
        createElement("strong", {
          text:
            pageData.approval.state === "approved"
              ? translate("planSettings.authorization.given", {
                  date: /** @type {string} */ (pageData.approval.at),
                })
              : translate("planSettings.authorization.pending"),
        }),
      ]),
    ]),
    drawWordsField(view, null, {
      label: translate("planCorrection.title"),
      placeholder: translate("planCorrection.placeholder"),
    }),
  )
}

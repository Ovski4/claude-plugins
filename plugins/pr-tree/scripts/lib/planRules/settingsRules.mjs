// @ts-check
// The rules on what describes the story as a whole: the plan's own settings, the AI tool
// that runs it, and the questions left to the developer.
import { keepProblems } from "../commandFailure.mjs"
import { listPlanSizeProblems } from "../settings.mjs"
import { listStepsOfLeaf } from "../stepCatalog.mjs"

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
export function listSettingsProblems({ plan, facts }) {
  const { settings, stepsWithPrompt } = facts
  const { tool } = plan.settings
  const toolSettings = Object.hasOwn(settings.tools, tool)
    ? settings.tools[tool]
    : undefined
  /**
   * @param {string} rule
   * @param {string} subject
   * @param {string} text
   * @param {string[]} [leafIds]
   */
  const problem = (rule, subject, text, leafIds = []) => ({
    rule,
    leafIds,
    subject,
    text,
  })
  // The steps of the plan's leaves that each AI tool names its own way.
  const idsOfStepsNamedByTool = [
    ...new Set(
      plan.leaves
        .flatMap((leaf) => listStepsOfLeaf(leaf, settings.steps))
        .filter((step) => step.isNamedByTool)
        .map((step) => step.id),
    ),
  ]
  return keepProblems([
    ...listPlanSizeProblems(plan.settings).map((text) =>
      problem("P1", "settings", `in the plan's settings, ${text}`),
    ),
    !toolSettings &&
      problem(
        "T1",
        tool,
        `the plan's tool "${tool}" is not a key of "tools" in the settings (${Object.keys(settings.tools).join(", ") || "none"})`,
      ),
    ...(toolSettings
      ? idsOfStepsNamedByTool
          .filter(
            (stepId) =>
              !Object.hasOwn(toolSettings.steps, stepId) &&
              !stepsWithPrompt.includes(stepId),
          )
          .map((stepId) =>
            problem(
              "T1",
              stepId,
              `nobody knows how to do the step "${stepId}" with the tool ${tool}: name it in "tools.${tool}.steps" of the settings, or write .pr-tree/prompts/${stepId}.md`,
            ),
          )
      : []),
    ...plan.questions.map((question) => {
      if (question.answer === undefined)
        return problem(
          "Q1",
          question.id,
          `the question ${question.id} waits for the developer's answer: "${question.text}"`,
          question.about,
        )
      return (
        question.answer >= question.options.length &&
        problem(
          "Q1",
          question.id,
          `the question ${question.id} is answered with the option ${question.answer}, which it does not have: its options go from 0 to ${question.options.length - 1}`,
          question.about,
        )
      )
    }),
  ])
}

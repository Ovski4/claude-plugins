// @ts-check
// The rules on what describes the story as a whole: the plan's own settings, the AI tool
// that runs it, and the questions left to the developer.
import { LEAF_STEPS } from "../stepCatalog.mjs"

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
export function listSettingsProblems({ plan, facts }) {
  const { settings, stepsWithPrompt } = facts
  const toolSettings = settings.tools[plan.settings.tool]
  /**
   * @param {string} rule
   * @param {string} subject
   * @param {string} text
   */
  const problem = (rule, subject, text) => ({
    rule,
    leafIds: [],
    subject,
    text,
  })
  return [
    ...(plan.settings.lineTarget > plan.settings.lineLimit
      ? [
          problem(
            "P1",
            "lineTarget",
            `the plan's line target (${plan.settings.lineTarget}) is over its line limit (${plan.settings.lineLimit})`,
          ),
        ]
      : []),
    ...(plan.settings.agentsPerWave < 1
      ? [
          problem(
            "P1",
            "agentsPerWave",
            "the plan allows no agent at a time: agentsPerWave is at least 1",
          ),
        ]
      : []),
    ...(toolSettings
      ? LEAF_STEPS.filter(
          (step) =>
            step.isNamedByTool &&
            settings.steps[step.id]?.enabled !== false &&
            !Object.hasOwn(toolSettings.steps, step.id) &&
            !stepsWithPrompt.includes(step.id),
        ).map((step) =>
          problem(
            "T1",
            step.id,
            `nobody knows how to do the step "${step.id}" with the tool ${plan.settings.tool}: name it in "tools.${plan.settings.tool}.steps" of the settings, or write .pr-tree/prompts/${step.id}.md`,
          ),
        )
      : [
          problem(
            "T1",
            plan.settings.tool,
            `the plan's tool "${plan.settings.tool}" is not a key of "tools" in the settings (${Object.keys(settings.tools).join(", ") || "none"})`,
          ),
        ]),
    ...plan.questions.flatMap((question) => {
      if (question.answer === undefined)
        return [
          {
            rule: "Q1",
            leafIds: question.about,
            subject: question.id,
            text: `the question ${question.id} waits for the developer's answer: "${question.text}"`,
          },
        ]
      return question.answer < question.options.length
        ? []
        : [
            {
              rule: "Q1",
              leafIds: question.about,
              subject: question.id,
              text: `the question ${question.id} is answered with the option ${question.answer}, which it does not have: its options go from 0 to ${question.options.length - 1}`,
            },
          ]
    }),
  ]
}

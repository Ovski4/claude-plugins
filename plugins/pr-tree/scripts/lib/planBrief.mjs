// @ts-check
// plan-brief.md: what the orchestrator reads before it writes plan.json. A script
// writes it from the plan's sources and the repo's settings, so that the orchestrator
// starts from what was read and not from what it remembers.
import { describeLineWeights } from "./countLeafLines.mjs"
import { PLAN_RULES } from "./planRules/ruleCatalog.mjs"
import { joinOrNone } from "./shape.mjs"
import { readTargetsChoice } from "./targetBranches.mjs"

/** @type {Record<import("./targetBranches.mjs").TargetsChoice, string>} */
const TARGETS_TEXT = {
  story: "every leaf's PR targets the story's branch",
  "sub-task":
    "a sub-task with several leaves gets its own branch, the other leaves go to the story's branch or the main branch",
}

/**
 * @param {object} facts
 * @param {{ key: string, title: string }} facts.story
 * @param {import("./planSources.mjs").SpecsSource[]} facts.specsSources
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {import("./plan.mjs").PlanSettings} facts.planSettings what the new plan starts
 *   with, from the developer's preferences
 * @param {string[]} facts.otherStories the stories that already have a plan in this clone
 * @returns {string} the brief, in Markdown
 */
export function buildPlanBrief({
  story,
  specsSources,
  settings,
  planSettings,
  otherStories,
}) {
  const packageNames = Object.keys(settings.packages)
  const targetsChoice = readTargetsChoice(planSettings)
  return [
    `# Plan brief — ${story.key}: ${story.title}`,
    "",
    "Read this, then the code the leaves will touch, then fill `plan.json` beside this file: one leaf per small PR. Do not write `decidedBy`, `developerDecisions`, a question's `answer` or `approval`: they are the developer's.",
    "",
    "## Approved specs",
    "",
    ...specsSources.flatMap((source) => [
      `### ${source.file} — approved on ${source.approvedOn}`,
      "",
      ...(source.components.length
        ? source.components.map(
            (component) =>
              `- ${component.name}${component.verdict ? `: ${component.verdict}` : ""}`,
          )
        : ["- no component section"]),
      "",
    ]),
    "A `ui` leaf names one of these files in `specs.file`, as written above, and the components it implements in `specs.components`.",
    "",
    "## Packages of the repo",
    "",
    ...(packageNames.length
      ? packageNames.map(
          (packageName) =>
            `- \`${packageName}\`: ${settings.packages[packageName].path}`,
        )
      : [
          "- none: the settings must declare the package of each leaf before the plan renders",
        ]),
    "",
    `Exclusive resources, that one agent at a time may use: ${joinOrNone(settings.exclusiveResources)}.`,
    "",
    "## The plan's settings",
    "",
    "They come from the developer's preferences and are already in `plan.json`. The developer changes them, not you.",
    "",
    `- tool: ${planSettings.tool}`,
    `- line target: ${planSettings.lineTarget}; line limit: ${planSettings.lineLimit}`,
    `- a leaf's estimate counts its added or modified lines the way \`pr-tree lines\` will count them: ${
      settings.lineCap.excluded.length
        ? `${settings.lineCap.excluded.join(", ")} left out`
        : "no file left out"
    }; ${
      describeLineWeights(settings.lineCap.weights)
        ? `each line of the files these globs match counts its weight: ${describeLineWeights(settings.lineCap.weights)} (the first glob that matches decides); every other line counts 1`
        : "every line counts 1"
    }`,
    `- agents per wave: ${planSettings.agentsPerWave}`,
    `- a leaf estimated under ${planSettings.orchestratorLeafUnder} lines may be written by the orchestrator (\`writtenBy: "orchestrator"\`)`,
    `- targets: ${targetsChoice}, ${TARGETS_TEXT[targetsChoice]}; pr-tree computes the branches from it and from the leaves' tickets`,
    "",
    "## The rules `pr-tree plan render` checks",
    "",
    ...PLAN_RULES.map((rule) => `- **${rule.id}** ${rule.sentence}`),
    "",
    "When neither the sources nor the code decide something, write a question in `questions` with 2 to 4 options: never a guess.",
    "",
    "## Other plans of this clone",
    "",
    ...(otherStories.length
      ? otherStories.map((otherStory) => `- ${otherStory}`)
      : ["- none"]),
    "",
  ].join("\n")
}

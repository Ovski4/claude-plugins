// @ts-check
// What the page draws of a plan: the plan, the branch each leaf targets, the rules it
// breaks leaf by leaf, each leaf's brief and what its approval stands on. Pure: the page
// receives facts and composes its own sentences from them, in the developer's language.
import { findApprovalState, hashPlan } from "./approval.mjs"
import { PLAN_RULES } from "./planRules/ruleCatalog.mjs"
import { findTargetBranches } from "./targetBranches.mjs"

/**
 * @typedef {import("./plan.mjs").Leaf & { brief: string, problems: import("./planRules.mjs").PlanProblem[], warnings: import("./planRules.mjs").PlanProblem[] }} PageLeaf
 * A leaf of the plan with what the page shows beside its fields: its brief as the agent
 * would receive it, the rules it breaks and the warnings about it.
 */

/**
 * @typedef {object} PlanPageData
 * @property {{ key: string, title: string }} story
 * @property {string} planHash the hash of the plan the page shows: what the developer
 *   approves, and what tells their corrections belong to this version
 * @property {{ state: "never-approved" | "approved" | "changed-since-approval", at: string | null }} approval
 *   `at`: the day of the last approval
 * @property {{ gitCommit: string | null, specs: { file: string, approvedOn: string }[], tool: string }} fingerprint
 *   what the plan is built on; `gitCommit` is null until the plan is approved
 * @property {import("./plan.mjs").PlanSettings} settings
 * @property {string[]} toolNames the AI tools of the repo's settings: what the plan's
 *   tool can be
 * @property {import("./targetBranches.mjs").TargetBranch[]} targetBranches the groups of
 *   the breakdown
 * @property {PageLeaf[]} leaves
 * @property {import("./planRules.mjs").PlanProblem[]} planProblems the broken rules that
 *   concern no leaf in particular
 * @property {import("./plan.mjs").Plan["questions"]} questions
 * @property {string[]} developerDecisions
 * @property {{ group: import("./planRules/ruleCatalog.mjs").RuleGroup, ruleIds: string[], brokenRuleIds: string[] }[]} ruleGroups
 *   what the script checked: per group of rules, the rules it holds and those the plan
 *   breaks
 */

/**
 * @param {object} facts
 * @param {import("./plan.mjs").Plan} facts.plan
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {import("./planRender.mjs").PlanRender} facts.render the last render, of the
 *   plan as it is
 * @param {Record<string, string>} facts.briefOfLeaf per leaf id, the brief as written
 * @param {import("./planSources.mjs").SpecsSource[]} facts.specsSources
 * @returns {PlanPageData}
 */
export function buildPlanPageData({
  plan,
  settings,
  render,
  briefOfLeaf,
  specsSources,
}) {
  const brokenRuleIds = new Set(render.problems.map((problem) => problem.rule))
  /** @type {import("./planRules/ruleCatalog.mjs").RuleGroup[]} */
  const groups = [...new Set(PLAN_RULES.map((rule) => rule.group))]
  return {
    story: plan.story,
    planHash: hashPlan(plan),
    approval: {
      state: findApprovalState(plan),
      at: plan.approval?.at ?? null,
    },
    fingerprint: {
      gitCommit: plan.approval?.fingerprint.gitCommit ?? null,
      specs: specsSources.map(({ file, approvedOn }) => ({ file, approvedOn })),
      tool: plan.settings.tool,
    },
    settings: plan.settings,
    toolNames: Object.keys(settings.tools),
    targetBranches: findTargetBranches(plan, settings),
    leaves: plan.leaves.map((leaf) => ({
      ...leaf,
      brief: briefOfLeaf[leaf.id],
      problems: render.problems.filter((problem) =>
        problem.leafIds.includes(leaf.id),
      ),
      warnings: render.warnings.filter((warning) =>
        warning.leafIds.includes(leaf.id),
      ),
    })),
    planProblems: render.problems.filter(
      (problem) => problem.leafIds.length === 0,
    ),
    questions: plan.questions,
    developerDecisions: plan.developerDecisions,
    ruleGroups: groups.map((group) => {
      const ruleIds = PLAN_RULES.filter((rule) => rule.group === group).map(
        (rule) => rule.id,
      )
      return {
        group,
        ruleIds,
        brokenRuleIds: ruleIds.filter((ruleId) => brokenRuleIds.has(ruleId)),
      }
    }),
  }
}

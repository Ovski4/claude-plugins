// @ts-check
// What the page draws of a plan: the plan, the branch each leaf targets, the rules it
// breaks leaf by leaf, each leaf's brief and what its approval stands on. Pure: the page
// receives facts and composes its own sentences from them, in the developer's language.
import { findApprovalState, hashJsonValue, hashPlan } from "./approval.mjs"
import { findPlanChange } from "./planChange.mjs"
import { PLAN_RULES } from "./planRules/ruleCatalog.mjs"
import { findTargetBranches } from "./targetBranches.mjs"

/** The rule a question breaks while it waits for the developer's answer. */
const OPEN_QUESTION_RULE = "Q1"
// How much of a hash tells what was read of a leaf from what is read of it after a change.
const READ_HASH_LENGTH = 12

/**
 * @typedef {{ state: "ready" } | { state: "to-decide" } | { state: "problem", rule: string } | { state: "brief-edited" }} LeafPlanState
 * Where a leaf stands in the plan. `to-decide`: a question about it waits for the
 * developer. `problem`: it breaks a rule; `rule` is the first one. `brief-edited`: its
 * brief file was edited by hand since pr-tree wrote it, so no rule checked what the page
 * shows of it: `plan render` writes it again. `ready`: none of these.
 */

/**
 * @typedef {object} LeafPageFacts what the page shows of a leaf beside its fields
 * @property {string} brief the brief as the agent would receive it
 * @property {string} targetBranch the branch the leaf's PR targets
 * @property {LeafPlanState} planState
 * @property {import("./planRules.mjs").PlanProblem[]} problems the rules the leaf
 *   breaks, without the open questions about it: the page shows those as questions
 * @property {import("./planRules.mjs").PlanProblem[]} warnings
 * @property {string} readHash a short fingerprint of what the developer reads of the
 *   leaf, its fields and its brief: "4.2:0f3a9c1e77aa". A page drawn again from a changed
 *   plan keeps the ticks of the leaves whose fingerprint did not change.
 */
/** @typedef {import("./plan.mjs").Leaf & LeafPageFacts} PageLeaf */

/**
 * @typedef {object} PlanPageData
 * @property {{ key: string, title: string }} story
 * @property {string} planHash the hash of the plan the page shows: what the developer
 *   approves, and what tells their corrections belong to this version
 * @property {{ state: "never-approved" | "approved" | "changed-since-approval", at: string | null, change: import("./planChange.mjs").PlanChange | null }} approval
 *   `at`: the day the developer gave their authorization. `change`: how a plan changed
 *   since its approval differs from the approved one, which is what their next approval
 *   covers; null otherwise, and when no copy of the approved plan was kept
 * @property {{ gitCommit: string | null, specs: { file: string, approvedOn: string }[] }} fingerprint
 *   what the plan is built on, beside its tool; `gitCommit` is null until the plan is
 *   approved
 * @property {import("./plan.mjs").PlanSettings} settings
 * @property {string[]} toolNames the AI tools of the repo's settings: what the plan's
 *   tool can be
 * @property {import("./targetBranches.mjs").TargetBranch[]} targetBranches the groups of
 *   the breakdown
 * @property {PageLeaf[]} leaves
 * @property {boolean} breaksRule whether the plan breaks a rule, whatever it concerns
 * @property {import("./planRules.mjs").PlanProblem[]} planProblems the broken rules that
 *   concern no leaf in particular, without the open questions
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
 * @param {string[]} facts.leafIdsWithEditedBrief the leaves whose brief file was edited
 *   by hand since pr-tree wrote it
 * @param {import("./planSources.mjs").SpecsSource[]} facts.specsSources
 * @param {import("./plan.mjs").Plan | null} [facts.approvedPlan] the plan as the
 *   developer last approved it; null when no copy of it was kept
 * @returns {PlanPageData}
 */
export function buildPlanPageData({
  plan,
  settings,
  render,
  briefOfLeaf,
  leafIdsWithEditedBrief,
  specsSources,
  approvedPlan = null,
}) {
  const brokenRuleIds = new Set(render.problems.map((problem) => problem.rule))
  const openQuestions = plan.questions.filter(
    (question) => question.answer === undefined,
  )
  // An open question is shown as the question itself, not as the rule it breaks.
  const problemsToShow = render.problems.filter(
    (problem) =>
      problem.rule !== OPEN_QUESTION_RULE ||
      !openQuestions.some((question) => question.id === problem.subject),
  )
  const targetBranches = findTargetBranches(plan, settings)
  /** @type {import("./planRules/ruleCatalog.mjs").RuleGroup[]} */
  const groups = [...new Set(PLAN_RULES.map((rule) => rule.group))]
  return {
    story: plan.story,
    planHash: hashPlan(plan),
    approval: {
      state: findApprovalState(plan),
      at: plan.approval?.at ?? null,
      change:
        approvedPlan && findApprovalState(plan) === "changed-since-approval"
          ? findPlanChange(approvedPlan, plan)
          : null,
    },
    fingerprint: {
      gitCommit: plan.approval?.fingerprint.gitCommit ?? null,
      specs: specsSources.map(({ file, approvedOn }) => ({ file, approvedOn })),
    },
    settings: plan.settings,
    toolNames: Object.keys(settings.tools),
    targetBranches,
    leaves: plan.leaves.map((leaf) => {
      const brief = briefOfLeaf[leaf.id]
      const problems = problemsToShow.filter((problem) =>
        problem.leafIds.includes(leaf.id),
      )
      const waitsForDecision = openQuestions.some((question) =>
        question.about.includes(leaf.id),
      )
      return {
        ...leaf,
        brief,
        targetBranch:
          /** @type {import("./targetBranches.mjs").TargetBranch} */ (
            targetBranches.find((each) => each.leafIds.includes(leaf.id))
          ).branch,
        planState: waitsForDecision
          ? { state: "to-decide" }
          : problems.length
            ? { state: "problem", rule: problems[0].rule }
            : leafIdsWithEditedBrief.includes(leaf.id)
              ? { state: "brief-edited" }
              : { state: "ready" },
        problems,
        warnings: render.warnings.filter((warning) =>
          warning.leafIds.includes(leaf.id),
        ),
        readHash: `${leaf.id}:${hashJsonValue({ leaf, brief }).slice(0, READ_HASH_LENGTH)}`,
      }
    }),
    breaksRule: render.problems.length > 0,
    planProblems: problemsToShow.filter(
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

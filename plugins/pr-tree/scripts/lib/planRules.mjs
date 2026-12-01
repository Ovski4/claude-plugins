// @ts-check
// The rules a plan must hold before the developer can approve it: what its leaves say
// one against another, against the repo's settings and against the repo's files. Pure:
// the plan and the facts in, every broken rule out, each with its id.
import { listFileProblems } from "./planRules/fileRules.mjs"
import { listLeafProblems } from "./planRules/leafRules.mjs"
import { listLockProblems } from "./planRules/lockRules.mjs"
import { listOrderProblems } from "./planRules/orderRules.mjs"
import { listSettingsProblems } from "./planRules/settingsRules.mjs"
import {
  findTargetBranches,
  findTargetBranchOfEachLeaf,
} from "./targetBranches.mjs"

/**
 * @typedef {object} PlanProblem a rule the plan breaks, or a warning
 * @property {string} rule the rule's id, the same in every text that names it: "F1"
 * @property {string[]} leafIds the leaves concerned; [] when the plan as a whole is
 * @property {string} subject what the problem is about, as the plan writes it: a path, a
 *   leaf id, a wave, a setting
 * @property {string} text the problem in one English sentence, readable alone
 */

/**
 * @typedef {object} PlanFacts what the rules need beside the plan
 * @property {import("./settings.mjs").Settings} settings
 * @property {string[]} stepsWithPrompt the step ids the repo gives a prompt for
 *   (.pr-tree/prompts/<step>.md)
 * @property {{ file: string, sections: string[] }[]} specsSources the approved specs
 *   files given to the plan, each with the titles of its sections; `file` as a leaf
 *   names it: "sources/specs/editor-modes.md"
 * @property {string[] | null} knownTickets the tickets read from Jira; null when the
 *   plan has no Jira source, and any ticket is then taken
 * @property {(path: string) => boolean} isPathInRepo whether a path, from the repo's
 *   root, exists at the commit the plan is built on
 * @property {import("./plan.mjs").Leaf[]} leavesDecidedByDeveloper the leaves the
 *   developer corrected, as they were kept at the last render
 * @property {import("./plan.mjs").Leaf[]} launchedLeaves the leaves an agent was started
 *   on, as the plan had them at that time
 */

/**
 * @typedef {object} PlanContext the plan and its facts, with what several rules look up
 * @property {import("./plan.mjs").Plan} plan
 * @property {PlanFacts} facts
 * @property {Map<string, import("./plan.mjs").Leaf>} leafById
 * @property {Map<string, Set<string>>} neededIdsOfLeaf per leaf id, the ids of the leaves
 *   it needs, directly or through another
 * @property {Record<string, import("./targetBranches.mjs").TargetBranch>} targetOfLeaf
 */

/**
 * @param {import("./plan.mjs").Plan} plan
 * @returns {Map<string, Set<string>>} per leaf id, every leaf it needs, directly or not;
 *   a leaf in a cycle of needs is among its own
 */
function listNeededLeaves(plan) {
  const directNeeds = new Map(plan.leaves.map((leaf) => [leaf.id, leaf.needs]))
  return new Map(
    plan.leaves.map((leaf) => {
      /** @type {Set<string>} */
      const neededIds = new Set()
      const idsToFollow = [...leaf.needs]
      while (idsToFollow.length) {
        const neededId = /** @type {string} */ (idsToFollow.pop())
        if (neededIds.has(neededId)) continue
        neededIds.add(neededId)
        idsToFollow.push(...(directNeeds.get(neededId) ?? []))
      }
      return [leaf.id, neededIds]
    }),
  )
}

/**
 * @param {import("./plan.mjs").Plan} plan
 * @param {PlanFacts} facts
 * @returns {PlanContext}
 */
const buildPlanContext = (plan, facts) => ({
  plan,
  facts,
  leafById: new Map(plan.leaves.map((leaf) => [leaf.id, leaf])),
  neededIdsOfLeaf: listNeededLeaves(plan),
  targetOfLeaf: findTargetBranchOfEachLeaf(
    findTargetBranches(plan, facts.settings),
  ),
})

/**
 * Every rule the plan breaks. A plan with one of them cannot be approved.
 * @param {import("./plan.mjs").Plan} plan
 * @param {PlanFacts} facts
 * @returns {PlanProblem[]}
 */
export function listPlanProblems(plan, facts) {
  const context = buildPlanContext(plan, facts)
  return [
    ...listLeafProblems(context),
    ...listFileProblems(context),
    ...listOrderProblems(context),
    ...listSettingsProblems(context),
    ...listLockProblems(context),
  ]
}

// Under this estimate a leaf that is no contract may be too small to be worth a PR.
const SMALL_LEAF_LINES = 20

/**
 * What is worth a second look and does not hold the approval back.
 * @param {import("./plan.mjs").Plan} plan
 * @param {PlanFacts} facts
 * @returns {PlanProblem[]}
 */
export function listPlanWarnings(plan, facts) {
  const lanes = plan.leaves.map((leaf) => leaf.lane)
  return plan.leaves.flatMap((leaf) => {
    const packagePath = facts.settings.packages[leaf.package]?.path
    return [
      ...(leaf.kind !== "contract" && leaf.estimateLines < SMALL_LEAF_LINES
        ? [
            {
              rule: "small-leaf",
              leafIds: [leaf.id],
              subject: String(leaf.estimateLines),
              text: `the leaf ${leaf.id} is estimated at ${leaf.estimateLines} lines: it may be merged with another leaf`,
            },
          ]
        : []),
      ...(lanes.indexOf(leaf.lane) === lanes.lastIndexOf(leaf.lane)
        ? [
            {
              rule: "lane-with-one-leaf",
              leafIds: [leaf.id],
              subject: leaf.lane,
              text: `the lane "${leaf.lane}" has a single leaf, ${leaf.id}`,
            },
          ]
        : []),
      ...leaf.owns
        .filter(
          ({ path, change }) =>
            change === "modify" &&
            packagePath !== undefined &&
            !path.startsWith(`${packagePath}/`),
        )
        .map(({ path }) => ({
          rule: "modify-outside-package",
          leafIds: [leaf.id],
          subject: path,
          text: `the leaf ${leaf.id} modifies ${path}, outside its package ${leaf.package} (${packagePath})`,
        })),
    ]
  })
}

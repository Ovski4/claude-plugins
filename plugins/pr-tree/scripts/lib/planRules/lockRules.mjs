// @ts-check
// The rules that keep a model from rewriting what is settled: an entry the developer
// corrected, and what a leaf promised once an agent was started on it.
import { isDeepStrictEqual } from "node:util"

/**
 * What a launched leaf keeps: its agent's brief was written from these, and its branch is
 * named after its ticket and its slug.
 */
const FIELDS_LOCKED_AT_LAUNCH = /** @type {const} */ ([
  "slug",
  "ticket",
  "owns",
  "needs",
  "kind",
  "package",
])

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
export function listLockProblems({ facts, leafById }) {
  return [
    ...facts.leavesDecidedByDeveloper
      .filter(
        (decidedLeaf) =>
          !isDeepStrictEqual(leafById.get(decidedLeaf.id), decidedLeaf),
      )
      .map((decidedLeaf) => ({
        rule: "K1",
        leafIds: [decidedLeaf.id],
        subject: decidedLeaf.id,
        text: `the leaf ${decidedLeaf.id} was decided by the developer and differs from what they decided: undo your change, or ask them to correct the leaf in the page`,
      })),
    ...facts.launchedLeaves.flatMap((launchedLeaf) => {
      const leaf = leafById.get(launchedLeaf.id)
      if (!leaf)
        return [
          {
            rule: "K2",
            leafIds: [launchedLeaf.id],
            subject: launchedLeaf.id,
            text: `the leaf ${launchedLeaf.id} was launched and is no longer in the plan: a launched leaf keeps its id`,
          },
        ]
      return FIELDS_LOCKED_AT_LAUNCH.filter(
        (field) => !isDeepStrictEqual(leaf[field], launchedLeaf[field]),
      ).map((field) => ({
        rule: "K2",
        leafIds: [leaf.id],
        subject: field,
        text: `the leaf ${leaf.id} was launched and its "${field}" changed since: add a leaf for the remainder instead`,
      }))
    }),
  ]
}

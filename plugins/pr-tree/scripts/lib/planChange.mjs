// @ts-check
// What changed in a plan since the developer last approved it, leaf by leaf: what an
// approval of the change covers, and which leaves the change leaves as they were
// approved. Pure.
import { hashJsonValue } from "./approval.mjs"

/**
 * @typedef {object} FieldChange one field of a leaf that differs from the approved plan
 * @property {string} field its name in plan.json: "estimateLines"
 * @property {unknown} [before] its value in the approved plan; absent when the leaf
 *   did not have the field
 * @property {unknown} [after] its value now; absent when the leaf no longer has the field
 */
/**
 * @typedef {object} PlanChange how a plan differs from the one the developer approved
 * @property {string[]} addedLeafIds the leaves the approved plan did not have
 * @property {string[]} removedLeafIds the leaves of the approved plan that are gone
 * @property {{ leaf: string, fields: FieldChange[] }[]} changedLeaves the leaves both
 *   plans have whose content differs, each with the fields that differ
 * @property {string[]} changedOutsideLeaves what differs beside the leaves, by its name
 *   in plan.json: "settings", "questions", "developerDecisions", "story"
 */

/**
 * @param {unknown} value
 * @param {unknown} other
 * @returns {boolean} whether two JSON values say the same thing, whatever the order of
 *   their keys
 */
const isSameJsonValue = (value, other) =>
  hashJsonValue(value ?? null) === hashJsonValue(other ?? null)

/**
 * @param {Record<string, unknown>} before
 * @param {Record<string, unknown>} after
 * @returns {string[]} the keys whose values differ, in the order of `after`, then those
 *   only `before` has
 */
const listKeysThatDiffer = (before, after) =>
  [...new Set([...Object.keys(after), ...Object.keys(before)])].filter(
    (key) => !isSameJsonValue(before[key], after[key]),
  )

/**
 * @param {import("./plan.mjs").Plan} approvedPlan the plan as the developer last
 *   approved it
 * @param {import("./plan.mjs").Plan} plan the plan as it is
 * @returns {PlanChange} the leaves in the plan's order
 */
export function findPlanChange(approvedPlan, plan) {
  /** @param {string} leafId */
  const findApprovedLeaf = (leafId) =>
    approvedPlan.leaves.find((leaf) => leaf.id === leafId)
  const leafIds = plan.leaves.map((leaf) => leaf.id)
  const {
    leaves: _leavesBefore,
    approval: _stampBefore,
    ...restBefore
  } = approvedPlan
  const { leaves: _leavesAfter, approval: _stampAfter, ...restAfter } = plan
  return {
    addedLeafIds: leafIds.filter((leafId) => !findApprovedLeaf(leafId)),
    removedLeafIds: approvedPlan.leaves
      .map((leaf) => leaf.id)
      .filter((leafId) => !leafIds.includes(leafId)),
    changedLeaves: plan.leaves.flatMap((leaf) => {
      const approvedLeaf = findApprovedLeaf(leaf.id)
      if (!approvedLeaf || isSameJsonValue(approvedLeaf, leaf)) return []
      const before = /** @type {Record<string, unknown>} */ (approvedLeaf)
      const after = /** @type {Record<string, unknown>} */ (leaf)
      return [
        {
          leaf: leaf.id,
          fields: listKeysThatDiffer(before, after).map((field) => ({
            field,
            ...(field in before && { before: before[field] }),
            ...(field in after && { after: after[field] }),
          })),
        },
      ]
    }),
    changedOutsideLeaves: listKeysThatDiffer(restBefore, restAfter),
  }
}

/**
 * @param {PlanChange} change
 * @returns {boolean} whether the plan is the approved one
 */
export const isPlanChangeEmpty = (change) =>
  Object.values(change).every((changed) => changed.length === 0)

/**
 * @param {PlanChange} change
 * @returns {string[]} one line per kind of change that happened, readable alone
 */
export const describePlanChange = ({
  addedLeafIds,
  removedLeafIds,
  changedLeaves,
  changedOutsideLeaves,
}) => [
  ...(addedLeafIds.length ? [`leaves added: ${addedLeafIds.join(", ")}`] : []),
  ...(changedLeaves.length
    ? [
        `leaves changed: ${changedLeaves
          .map(
            ({ leaf, fields }) =>
              `${leaf} (${fields.map(({ field }) => field).join(", ")})`,
          )
          .join("; ")}`,
      ]
    : []),
  ...(removedLeafIds.length
    ? [`leaves removed: ${removedLeafIds.join(", ")}`]
    : []),
  ...(changedOutsideLeaves.length
    ? [`changed beside the leaves: ${changedOutsideLeaves.join(", ")}`]
    : []),
]

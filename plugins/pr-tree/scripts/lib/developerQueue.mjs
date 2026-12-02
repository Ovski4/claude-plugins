// @ts-check
// What waits for the developer, in the order to do it: what the page puts first. Pure.
// TODO: the questions to answer, the merges and the reviews are listed. Missing, with
// what brings each: the plan questions to decide and the plan to approve (the Plan
// view's own state), the wave to pick (the page's pick).
import { findStepOfChecklist } from "./stepCatalog.mjs"

/**
 * @typedef {object} QueueItem
 * @property {"answer" | "merge" | "review"} type `answer`: a question of a leaf waits
 *   for the developer's answer. `merge`: a pull request can be merged now. `review`: a
 *   leaf's pull request waits for the developer's review
 * @property {{ kind: "leaf", id: string } | { kind: "integration", branch: string }} node
 *   what it is about: a leaf, or the pull request that takes a feature branch to the
 *   main branch
 * @property {number | null} prNumber the pull request's; null for a question of a leaf
 *   that has none
 * @property {string | null} url the pull request's, where the developer acts on a merge
 *   or a review
 * @property {import("./questions.mjs").Question} [question] the question to answer
 * @property {string[]} unblocks the leaves that need this one and are not merged
 * @property {number | null} lines the size of the leaf's diff; null for an integration
 *   pull request
 * @property {boolean} isQuick true for a review of a small diff that other leaves wait
 *   for: under the plan's `quickReviewUnder`
 * @property {string | null} since when it became the developer's move, as far as a
 *   step dates it; null otherwise
 */

// A question that waits holds an agent's work back; a merge is quick and unblocks other
// leaves; a review is the long task.
const TYPES_IN_ORDER = ["answer", "merge", "review"]

// What an item no step dates is sorted by: compared character by character, it comes
// after every date, which starts with a digit.
const AFTER_EVERY_DATE = "~"

/** @param {{ since: string | null }} item */
const findSortDate = (item) => item.since ?? AFTER_EVERY_DATE

/**
 * @param {import("./computeState.mjs").Group[]} groups
 * @param {import("./plan.mjs").Plan} plan
 * @returns {QueueItem[]} merges first, then reviews; within a type, what unblocks the
 *   most leaves first, then what waits since the longest
 */
export function buildDeveloperQueue(groups, plan) {
  const leaves = groups.flatMap((group) => group.leaves)
  const notMergedLeafIds = leaves
    .filter((leaf) => leaf.status !== "merged")
    .map((leaf) => leaf.id)
  /** @type {QueueItem[]} */
  const items = []
  for (const group of groups) {
    for (const leaf of group.leaves) {
      const unblocksOfLeaf = plan.leaves
        .filter(
          (otherLeaf) =>
            otherLeaf.needs.includes(leaf.id) &&
            notMergedLeafIds.includes(otherLeaf.id),
        )
        .map((otherLeaf) => otherLeaf.id)
      for (const question of leaf.questions)
        if (question.status === "open")
          items.push({
            type: "answer",
            node: { kind: "leaf", id: leaf.id },
            prNumber: leaf.pr?.number ?? null,
            url: leaf.pr?.url ?? null,
            question,
            unblocks: unblocksOfLeaf,
            lines: leaf.lines.count,
            isQuick: false,
            since: question.askedAt,
          })
      const type =
        leaf.status === "mergeable"
          ? "merge"
          : leaf.status === "to-review"
            ? "review"
            : null
      if (type === null || !leaf.pr) continue
      const unblocks = unblocksOfLeaf
      /** @param {string} stepId */
      const dateOfStep = (stepId) => findStepOfChecklist(leaf.steps, stepId).at
      items.push({
        type,
        node: { kind: "leaf", id: leaf.id },
        prNumber: leaf.pr.number,
        url: leaf.pr.url,
        unblocks,
        lines: leaf.lines.count,
        isQuick:
          type === "review" &&
          unblocks.length > 0 &&
          leaf.lines.count !== null &&
          leaf.lines.count < plan.settings.quickReviewUnder,
        since: dateOfStep(type === "merge" ? "developer-review" : "report"),
      })
    }
    const integrationPr = group.integration?.pr
    if (
      group.integration &&
      integrationPr &&
      findStepOfChecklist(group.integration.steps, "merged").state === "yours"
    )
      items.push({
        type: "merge",
        node: { kind: "integration", branch: group.branch },
        prNumber: integrationPr.number,
        url: integrationPr.url,
        unblocks: [],
        lines: null,
        isQuick: false,
        since: null,
      })
  }
  // The sort keeps the plan's order between two items it does not tell apart.
  return items.sort(
    (item, other) =>
      TYPES_IN_ORDER.indexOf(item.type) - TYPES_IN_ORDER.indexOf(other.type) ||
      other.unblocks.length - item.unblocks.length ||
      Number(findSortDate(item) > findSortDate(other)) -
        Number(findSortDate(item) < findSortDate(other)),
  )
}

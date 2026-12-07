// @ts-check
// What waits for the developer, in the order to do it: what the page puts first. Pure.
import { DEVELOPER_MOVE_OF_LEAF_STATUS } from "./developerMoveOfLeafStatus.mjs"
import { findStepOfChecklist } from "./stepCatalog.mjs"

/**
 * @typedef {object} QueueItem
 * @property {"decide" | "approve" | "answer" | "pick-wave" | "ci-failed" | "merge" | "review"} type
 *   `decide`: a question of the plan has no answer. `approve`: the plan is a draft that
 *   breaks no rule. `answer`: a question of a leaf waits for the developer's answer.
 *   `pick-wave`: leaves can be launched, a slot is free and none is picked. `ci-failed`: a
 *   reviewed pull request whose last commit failed a check cannot be merged as it is, and
 *   the developer asks for changes on it. `merge`: a
 *   pull request can be merged now. `review`: a leaf's pull request waits for the
 *   developer's review
 * @property {{ kind: "leaf", id: string } | { kind: "integration", branch: string } | null} node
 *   what it is about: a leaf, or the pull request that takes a feature branch to the
 *   main branch; null when it is about the plan
 * @property {{ id: string, text: string, options: string[] }} [planQuestion] the
 *   question of the plan to decide
 * @property {import("./orchestratorQueue.mjs").WaveToOffer} [wave] what to pick the
 *   leaves to launch from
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
 * @property {string[]} [stepsNotDone] for the merge of a leaf, the steps before the
 *   developer's review that are not done: the developer merges knowing them
 */

// The plan comes first: nothing starts without it. Then a question that waits and a
// free slot hold agents' work back, as does a failed CI until the developer asks for
// changes; a merge is quick and unblocks other leaves; a review is the long task.
const TYPES_IN_ORDER = [
  "decide",
  "approve",
  "answer",
  "pick-wave",
  "ci-failed",
  "merge",
  "review",
]

/** What an item about the plan leaves empty: it has no pull request and no size. */
export const NOTHING_OF_A_PULL_REQUEST = {
  node: null,
  prNumber: null,
  url: null,
  unblocks: [],
  lines: null,
  isQuick: false,
  since: null,
}

/**
 * @typedef {object} FactsOfDeveloperQueue
 * @property {import("./computeState.mjs").Group[]} groups
 * @property {import("./plan.mjs").Plan} plan
 * @property {boolean} canPlanBeApproved whether the plan is a draft that was rendered
 *   as it is and breaks no rule
 * @property {import("./computeState.mjs").WaitingInInbox} waitingInInbox what the
 *   developer decided already: it does not wait for them
 * @property {import("./orchestratorQueue.mjs").WaveToOffer | undefined} waveToOffer
 *   undefined when no leaf can be launched, no slot is free, or a pick waits already
 */

// What an item no step dates is sorted by: compared character by character, it comes
// after every date, which starts with a digit.
const AFTER_EVERY_DATE = "~"

/** @param {{ since: string | null }} item */
const findSortDate = (item) => item.since ?? AFTER_EVERY_DATE

/**
 * @param {FactsOfDeveloperQueue} facts
 * @returns {QueueItem[]} by type, in the order to do them; within a type, what unblocks
 *   the most leaves first, then what waits since the longest
 */
export function buildDeveloperQueue({
  groups,
  plan,
  canPlanBeApproved,
  waitingInInbox,
  waveToOffer,
}) {
  const leaves = groups.flatMap((group) => group.leaves)
  const notMergedLeafIds = leaves
    .filter((leaf) => leaf.status !== "merged")
    .map((leaf) => leaf.id)
  /** @type {QueueItem[]} */
  const items = plan.questions
    .filter(
      (question) =>
        question.answer === undefined &&
        !waitingInInbox.planQuestionsAnswered.includes(question.id),
    )
    .map(({ id, text, options }) => ({
      ...NOTHING_OF_A_PULL_REQUEST,
      type: /** @type {const} */ ("decide"),
      planQuestion: { id, text, options },
    }))
  // A change of the plan that waits would make an approval given now stand for nothing.
  if (
    canPlanBeApproved &&
    !waitingInInbox.isPlanChangeWaiting &&
    !waitingInInbox.isApprovalWaiting
  )
    items.push({ ...NOTHING_OF_A_PULL_REQUEST, type: "approve" })
  if (waveToOffer)
    items.push({
      ...NOTHING_OF_A_PULL_REQUEST,
      type: "pick-wave",
      wave: waveToOffer,
    })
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
      const type = DEVELOPER_MOVE_OF_LEAF_STATUS[leaf.status]
      if (!type || !leaf.pr) continue
      /** @param {string} stepId */
      const dateOfStep = (stepId) => findStepOfChecklist(leaf.steps, stepId).at
      items.push({
        type,
        node: { kind: "leaf", id: leaf.id },
        prNumber: leaf.pr.number,
        url: leaf.pr.url,
        unblocks: unblocksOfLeaf,
        lines: leaf.lines.count,
        isQuick:
          type === "review" &&
          unblocksOfLeaf.length > 0 &&
          leaf.lines.count !== null &&
          leaf.lines.count < plan.settings.quickReviewUnder,
        // A failed CI is not dated: it is the developer's since their review, as far as
        // a step tells.
        since: dateOfStep(type === "review" ? "report" : "developer-review"),
        ...(type === "merge" && {
          stepsNotDone: /** @type {string[]} */ (
            findStepOfChecklist(leaf.steps, "merged").facts.stepsNotDone
          ),
        }),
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

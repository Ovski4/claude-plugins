// @ts-check
// What the developer decides for a leaf once the plan is approved: in a review, in the
// conversation. It is kept beside the plan and not in it, so that the plan stays
// approved. Decided before the leaf's first agent was started, the leaf's brief carries
// it with what the plan decided ahead; decided after, the brief of each follow-up does.
import path from "node:path"
import { appendJsonLine, readJsonLines } from "./jsonFiles.mjs"

/**
 * @typedef {object} LaterDecision
 * @property {string} leaf the leaf it holds for
 * @property {string} text the decision, in the developer's words
 * @property {string} at when it was recorded, ISO 8601 in UTC
 */

const LATER_DECISIONS_FILE = "later-decisions.jsonl"

/**
 * @param {string} planFolder
 * @param {LaterDecision} decision
 */
export const appendLaterDecision = (planFolder, decision) =>
  appendJsonLine(path.join(planFolder, LATER_DECISIONS_FILE), decision)

/**
 * @param {string} planFolder
 * @param {string} leafId
 * @param {string} [firstLaunchAt] when the leaf's first agent was started, ISO 8601 in
 *   UTC: keeps only what was decided after it, which the first brief does not hold
 * @returns {string[]} what was decided for the leaf since the plan was approved, oldest
 *   first, each as a brief words it
 */
export const listLaterDecisionsOfLeaf = (planFolder, leafId, firstLaunchAt) =>
  readJsonLines(path.join(planFolder, LATER_DECISIONS_FILE))
    .map((line) => /** @type {LaterDecision} */ (JSON.parse(line)))
    .filter(
      (decision) =>
        decision.leaf === leafId &&
        (firstLaunchAt === undefined || decision.at > firstLaunchAt),
    )
    .map(
      (decision) =>
        `${decision.text} (decided by the developer on ${decision.at.slice(0, "YYYY-MM-DD".length)})`,
    )

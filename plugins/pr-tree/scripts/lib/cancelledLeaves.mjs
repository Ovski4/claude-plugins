// @ts-check
// The leaves the developer gave up once the plan was approved: their work moved to
// another story, or is no longer wanted. A cancellation is kept beside the plan and
// not in it: the plan stays approved, and a launched leaf, which the plan cannot lose,
// has a way to stop counting.
import path from "node:path"
import { appendJsonLine, readJsonLines } from "./jsonFiles.mjs"

/**
 * @typedef {object} LeafCancellation
 * @property {string} leaf the leaf given up
 * @property {string} reason why, in the developer's words: "Covered by the story
 *   NC-1672."
 * @property {string} at when it was recorded, ISO 8601 in UTC
 */

const CANCELLED_LEAVES_FILE = "cancelled-leaves.jsonl"

/**
 * @param {string} planFolder
 * @param {LeafCancellation} cancellation
 */
export const appendLeafCancellation = (planFolder, cancellation) =>
  appendJsonLine(path.join(planFolder, CANCELLED_LEAVES_FILE), cancellation)

/**
 * @param {string} planFolder
 * @returns {LeafCancellation[]} oldest first; [] when no leaf of the plan was cancelled
 */
export const readLeafCancellations = (planFolder) =>
  readJsonLines(path.join(planFolder, CANCELLED_LEAVES_FILE)).map(
    (line) => /** @type {LeafCancellation} */ (JSON.parse(line)),
  )

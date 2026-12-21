// @ts-check
// The items of the orchestrator's queue that `pr-tree next` or `pr-tree wait` printed
// last: what the orchestrator was shown. `pr-tree wait` ends on an item that is not
// among them, so that an item the orchestrator leaves in the queue, because it waits for
// the developer, does not end every wait at once.
import path from "node:path"
import { readJsonFileIfThere, writeJsonFile } from "./jsonFiles.mjs"
import { nameOrchestratorItem } from "./orchestratorQueue.mjs"

const QUEUE_SHOWN_FILE = "queue-shown.json"

/**
 * @param {string} planFolder
 * @returns {string[]} the names of the items of the last queue printed; none when no
 *   queue of the plan was printed yet
 */
export const readNamesOfItemsShown = (planFolder) =>
  readJsonFileIfThere(path.join(planFolder, QUEUE_SHOWN_FILE))?.items ?? []

/**
 * @param {string} planFolder
 * @param {import("./orchestratorQueue.mjs").OrchestratorItem[]} queue the queue a
 *   command has just printed
 */
export const recordItemsShown = (planFolder, queue) =>
  writeJsonFile(path.join(planFolder, QUEUE_SHOWN_FILE), {
    at: new Date().toISOString(),
    items: queue.map(nameOrchestratorItem),
  })

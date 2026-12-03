// @ts-check
// pr-tree wait <story> [--timeout <seconds>] [--poll <seconds>]: blocks until the
// orchestrator's queue gains an item it did not have when the command started, then
// prints the queue as `pr-tree next` does. This is how what the developer does in the
// page, or on GitHub, reaches an orchestrator that cannot be written to. On timeout it
// prints that nothing is new, and still ends with code 0: the orchestrator runs it again.
import { setTimeout as sleep } from "node:timers/promises"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import {
  describeOrchestratorQueue,
  findNewItems,
} from "../lib/orchestratorQueue.mjs"

// Under the longest a shell command may run in the AI tools that call it: 600 seconds
// in Claude Code.
const DEFAULT_TIMEOUT_SECONDS = 540
// How often the plan folder and Git are read again. GitHub is asked at its own pace,
// the settings' `github.pollSeconds`, whatever this is.
const DEFAULT_POLL_SECONDS = 5

/**
 * @param {string | undefined} given an option of the command line
 * @param {number} defaultSeconds
 * @param {string} name the option's name
 * @returns {number} in milliseconds
 * @throws {CommandFailure} when it is not a number of seconds
 */
function readSeconds(given, defaultSeconds, name) {
  const seconds = given === undefined ? defaultSeconds : Number(given)
  if (!(seconds >= 0) || !Number.isFinite(seconds))
    throw new CommandFailure(
      `--${name} takes a number of seconds: "${given}" is none.`,
      EXIT_CODE_NOT_USABLE,
    )
  return seconds * 1000
}

/** @type {import("../cli.mjs").Command} */
export const waitCommand = {
  usage: "pr-tree wait <story> [--timeout <seconds>] [--poll <seconds>]",
  argumentCount: 1,
  options: ["timeout", "poll"],
  async run([story], { currentFolder, print, options }) {
    const timeoutMs = readSeconds(
      options.timeout,
      DEFAULT_TIMEOUT_SECONDS,
      "timeout",
    )
    const pollMs = readSeconds(options.poll, DEFAULT_POLL_SECONDS, "poll")
    // The plan is opened again at each reading: the orchestrator may change it meanwhile.
    const readQueue = () =>
      readStateOfPlan(openStoryPlan(currentFolder, story)).orchestratorQueue
    const queueAtStart = readQueue()
    const endsAtMs = Date.now() + timeoutMs
    while (Date.now() < endsAtMs) {
      await sleep(Math.min(pollMs, Math.max(0, endsAtMs - Date.now())))
      const queue = readQueue()
      if (findNewItems(queueAtStart, queue).length > 0)
        return print(describeOrchestratorQueue(story, queue))
    }
    print(
      `Nothing new waits for the orchestrator on ${story} after ${timeoutMs / 1000} seconds. Run pr-tree wait ${story} again.`,
    )
  },
}

// @ts-check
// pr-tree wait <story> [--timeout <seconds>] [--poll <seconds>]: blocks until the
// orchestrator's queue holds an item the orchestrator was not shown yet, by `pr-tree next`
// or by an earlier wait, then prints the queue as `pr-tree next` does. This is how what
// the developer does in the page, or on GitHub, reaches an orchestrator that cannot be
// written to. On timeout it prints that nothing is new, with the items shown already
// that still wait, and ends with code 0: the orchestrator runs it again.
import { setTimeout as sleep } from "node:timers/promises"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import {
  describeOrchestratorQueue,
  listItemsNotShownYet,
  nameOrchestratorItem,
} from "../lib/orchestratorQueue.mjs"
import { readNamesOfItemsShown, recordItemsShown } from "../lib/queueShown.mjs"

// Under the longest a shell command may run in the AI tools that call it: 600 seconds
// in Claude Code.
const DEFAULT_TIMEOUT_SECONDS = 540
// How often the plan folder and Git are read again. GitHub is asked at its own pace,
// whatever this is: the pull requests every `github.pollSeconds` of the settings, the
// review threads of the open ones every `github.reviewCommentPollSeconds`, so that the
// developer's answer in a thread ends the wait within that time.
const DEFAULT_POLL_SECONDS = 5

// A shorter pause would read Git without rest; a longer wait than a day is a mistake.
const SHORTEST_POLL_SECONDS = 0.1
const LONGEST_SECONDS = 86_400

/**
 * @param {string | undefined} given an option of the command line
 * @param {{ name: string, defaultSeconds: number, atLeast: number }} option
 * @returns {number} in milliseconds
 * @throws {CommandFailure} when it is not a number of seconds the option takes
 */
function readSeconds(given, { name, defaultSeconds, atLeast }) {
  const seconds =
    given === undefined ? defaultSeconds : Number(given.trim() || NaN)
  if (
    !Number.isFinite(seconds) ||
    seconds < atLeast ||
    seconds > LONGEST_SECONDS
  )
    throw new CommandFailure(
      `--${name} takes a number of seconds from ${atLeast} to ${LONGEST_SECONDS}: "${given}" is none.`,
      EXIT_CODE_NOT_USABLE,
    )
  return seconds * 1000
}

/** @type {import("../cli.mjs").Command} */
export const waitCommand = {
  usage: "pr-tree wait <story> [--timeout <seconds>] [--poll <seconds>]",
  argumentCount: 1,
  options: ["timeout", "poll"],
  async run([story], { currentFolder, homeFolder, print, options }) {
    const timeoutMs = readSeconds(options.timeout, {
      name: "timeout",
      defaultSeconds: DEFAULT_TIMEOUT_SECONDS,
      atLeast: 0,
    })
    const pollMs = readSeconds(options.poll, {
      name: "poll",
      defaultSeconds: DEFAULT_POLL_SECONDS,
      atLeast: SHORTEST_POLL_SECONDS,
    })
    const { planFolder } = openStoryPlan(currentFolder, story)
    // The plan is opened again at each reading: the orchestrator may change it meanwhile.
    const readQueue = () =>
      readStateOfPlan({ ...openStoryPlan(currentFolder, story), homeFolder })
        .orchestratorQueue
    /** @param {string} whatIsPrinted @param {import("../lib/orchestratorQueue.mjs").OrchestratorItem[]} queue */
    const printAndRecord = (whatIsPrinted, queue) => {
      print(whatIsPrinted)
      recordItemsShown(planFolder, queue)
    }
    /** @type {number | null} */
    let endsAtMs = null
    let namesOfItemsShown = readNamesOfItemsShown(planFolder)
    for (;;) {
      const queue = readQueue()
      // The time to wait is counted from the end of the first reading, which can take
      // longer than a short timeout: a wait always looks, then waits its whole time.
      endsAtMs ??= Date.now() + timeoutMs
      // An item that left the queue is forgotten: if it comes back, it is new.
      const namesInQueue = queue.map(nameOrchestratorItem)
      namesOfItemsShown = namesOfItemsShown.filter((name) =>
        namesInQueue.includes(name),
      )
      if (listItemsNotShownYet(namesOfItemsShown, queue).length > 0)
        return printAndRecord(describeOrchestratorQueue(story, queue), queue)
      const msLeft = endsAtMs - Date.now()
      if (msLeft <= 0) {
        const nothingNew = `Nothing new waits for the orchestrator on ${story} after ${timeoutMs / 1000} seconds.`
        return printAndRecord(
          queue.length === 0
            ? `${nothingNew} Run pr-tree wait ${story} again.`
            : [
                nothingNew,
                describeOrchestratorQueue(story, queue),
                `You were shown these already. Do what you can of them now, leave what waits for the developer, then run pr-tree wait ${story} again.`,
              ].join("\n"),
          queue,
        )
      }
      await sleep(Math.min(pollMs, msLeft))
    }
  },
}

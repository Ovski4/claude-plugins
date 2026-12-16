// @ts-check
// pr-tree inbox: the items of a plan's inbox, from a shell.
// - inbox add <story> --type <type> …: writes an item the developer gave in the chat,
//   as the page does when they give it there; before a pick of leaves is refused for
//   a needed leaf not merged, GitHub is asked at once about that leaf;
// - inbox list <story> [--all]: prints the items the orchestrator has not acted on yet,
//   or all of them;
// - inbox done <story> <id>: marks an item as acted on.
import { hashPlan } from "../lib/approval.mjs"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { buildStateReader } from "../lib/factsOfPlan.mjs"
import {
  consumeInboxItem,
  describeInboxItem,
  INBOX_TYPES,
  keepGivenItems,
  readInboxItems,
} from "../lib/inbox.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import {
  describeMergesNotAskedAgain,
  readStateOnceNeededMergesAreAsked,
} from "../lib/neededMerges.mjs"

/**
 * @param {string | undefined} word a value of the command line
 * @returns {number | string | undefined} the number it writes, when it is made of
 *   digits only
 */
const readWholeNumberOrText = (word) =>
  word !== undefined && /^\d+$/.test(word) ? Number(word) : word

/**
 * @param {Record<string, string>} options what the command line gives after the story
 * @param {import("../lib/plan.mjs").Plan} plan
 * @returns {Record<string, unknown>} the item as the developer gave it; an approval
 *   given in the chat is of the plan as it is
 */
function readGivenItem(options, plan) {
  const { type, option, value, leaves, ...texts } = options
  return {
    type,
    ...texts,
    ...(option !== undefined && { option: readWholeNumberOrText(option) }),
    ...(value !== undefined && { value: readWholeNumberOrText(value) }),
    ...(leaves !== undefined && { leaves: leaves.split(",") }),
    ...(type === "plan-approved" && { planHash: hashPlan(plan) }),
  }
}

/** @type {import("../cli.mjs").Command} */
export const inboxAddCommand = {
  usage: `pr-tree inbox add <story> --type <${INBOX_TYPES.join("|")}> [--leaf <leaf>] [--words "<words>"] [--setting <name> --value <value>] [--question <id> --option <position from 0>] [--leaves <leaf>,<leaf>] [--authorization "<words>"]`,
  argumentCount: 1,
  options: [
    "type",
    "leaf",
    "words",
    "setting",
    "value",
    "question",
    "option",
    "leaves",
    "authorization",
  ],
  async run([story], { currentFolder, homeFolder, print, options }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    const itemAsGiven = readGivenItem(options, plan)
    const readState = buildStateReader({
      mainCheckout,
      planFolder,
      plan,
      settings,
      homeFolder,
    })
    /** @type {string | null} */
    let githubFailureOnNeededMerges = null
    const [item] = await keepGivenItems({
      itemsAsGiven: [itemAsGiven],
      via: "chat",
      settings,
      planFolder,
      plan,
      // A request for changes reads the state too, and names no leaf to launch.
      readState() {
        const { state, githubFailure } = readStateOnceNeededMergesAreAsked({
          mainCheckout,
          planFolder,
          state: readState(),
          leafIds:
            /** @type {string[] | undefined} */ (itemAsGiven.leaves) ?? [],
          readState,
        })
        githubFailureOnNeededMerges = githubFailure
        return state
      },
    }).catch((error) => {
      throw githubFailureOnNeededMerges !== null &&
        error instanceof CommandFailure
        ? new CommandFailure(
            `${error.message}\n${describeMergesNotAskedAgain(githubFailureOnNeededMerges)}`,
            error.exitCode,
          )
        : error
    })
    print(`Kept in the inbox of ${story}: ${describeInboxItem(item)}`)
  },
}

/** @type {import("../cli.mjs").Command} */
export const inboxListCommand = {
  usage: "pr-tree inbox list <story> [--all]",
  argumentCount: 1,
  flags: ["all"],
  run([story], { currentFolder, print, flags }) {
    const { planFolder } = openStoryPlan(currentFolder, story)
    const items = readInboxItems(planFolder).filter(
      (item) => flags.includes("all") || item.consumedAt === undefined,
    )
    print(
      items.length
        ? items.map(describeInboxItem).join("\n")
        : `The inbox of ${story} holds nothing${flags.includes("all") ? "" : " to act on"}.`,
    )
  },
}

/** @type {import("../cli.mjs").Command} */
export const inboxDoneCommand = {
  usage: "pr-tree inbox done <story> <id>",
  argumentCount: 2,
  run([story, id], { currentFolder, print }) {
    const { planFolder } = openStoryPlan(currentFolder, story)
    if (!consumeInboxItem(planFolder, id, new Date().toISOString()))
      throw new CommandFailure(
        `The inbox of ${story} has no item "${id}" to act on: see pr-tree inbox list ${story}.`,
        EXIT_CODE_NOT_USABLE,
      )
    print(`The item ${id} is consumed.`)
  },
}

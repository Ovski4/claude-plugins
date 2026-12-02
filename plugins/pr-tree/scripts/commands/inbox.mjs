// @ts-check
// pr-tree inbox: the items of a plan's inbox, from a shell.
// - inbox add <story> --type <type> …: writes an item the developer gave in the chat,
//   as the page does when they give it there;
// - inbox list <story> [--all]: prints the items the orchestrator has not acted on yet,
//   or all of them;
// - inbox done <story> <id>: marks an item as acted on.
import { hashPlan } from "../lib/approval.mjs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import {
  consumeInboxItem,
  describeInboxItem,
  INBOX_TYPES,
  listGivenItemProblems,
  readInboxItems,
  writeInboxItem,
} from "../lib/inbox.mjs"
import { listItemProblemsAgainstPlan } from "../lib/inboxRules.mjs"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { readPlanRender } from "../lib/planRender.mjs"

const WHOLE_NUMBER = /^\d+$/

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
    ...(option !== undefined && {
      option: WHOLE_NUMBER.test(option) ? Number(option) : option,
    }),
    ...(value !== undefined && {
      value: WHOLE_NUMBER.test(value) ? Number(value) : value,
    }),
    ...(leaves !== undefined && { leaves: leaves.split(",") }),
    ...(type === "plan-approved" && { planHash: hashPlan(plan) }),
  }
}

/**
 * Keeps an item the developer gave, once its shape and what it says against the plan
 * are checked.
 * @param {object} input
 * @param {unknown} input.given
 * @param {"page" | "chat"} input.via
 * @param {string} input.mainCheckout
 * @param {import("../lib/settings.mjs").Settings} input.settings
 * @param {string} input.planFolder
 * @param {import("../lib/plan.mjs").Plan} input.plan
 * @returns {import("../lib/inbox.mjs").InboxItem}
 * @throws {CommandFailure} when the item is refused, with every reason
 */
export function keepGivenItem({
  given,
  via,
  mainCheckout,
  settings,
  planFolder,
  plan,
}) {
  const heading = "The item is refused"
  failOnProblems(heading, listGivenItemProblems(given), EXIT_CODE_NOT_USABLE)
  const givenItem = /** @type {import("../lib/inbox.mjs").GivenItem} */ (given)
  failOnProblems(
    heading,
    listItemProblemsAgainstPlan(givenItem, {
      plan,
      toolNames: Object.keys(settings.tools),
      render: readPlanRender(planFolder),
      readState: () =>
        readStateOfPlan({ mainCheckout, planFolder, plan, settings }),
    }),
    EXIT_CODE_NOT_USABLE,
  )
  return writeInboxItem(planFolder, givenItem, via, new Date().toISOString())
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
  run([story], { currentFolder, print, options }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    const item = keepGivenItem({
      given: readGivenItem(options, plan),
      via: "chat",
      mainCheckout,
      settings,
      planFolder,
      plan,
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

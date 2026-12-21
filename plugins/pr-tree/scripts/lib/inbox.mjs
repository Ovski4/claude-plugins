// @ts-check
// The inbox of a plan: what the developer decided, in the page or in the chat, kept one
// file per item until the orchestrator acted on it. An item is checked before it is
// kept (its shape here, what it says against the plan in inboxRules.mjs), and never
// edited afterwards, except to say when it was consumed.
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { EXIT_CODE_NOT_USABLE, failOnProblems } from "./commandFailure.mjs"
import {
  isCheckedAgainstState,
  listItemProblemsAgainstPlan,
} from "./inboxRules.mjs"
import { writeJsonFile } from "./jsonFiles.mjs"
import { LEAF_ID } from "./plan.mjs"
import { readPlanRender } from "./planRender.mjs"
import { answerQuestion, readQuestions } from "./questions.mjs"
import {
  checkJsonText,
  filledText,
  listOf,
  listRepeatedValues,
  objectOf,
  oneOf,
  optional,
  wholeNumber,
} from "./shape.mjs"

const INBOX_FOLDER = "inbox"

/**
 * What the developer gives for each type of item, beside its type.
 * `plan-correction`: their words about a leaf, or about the plan when no leaf is named.
 * `plan-setting`: a setting of the plan they change.
 * `plan-answer`: their answer to a question of the plan: an option by its position from
 *   0, or their own words.
 * `plan-approved`: their approval of the plan the page showed, named by its hash, with
 *   the authorization they give the agents in their own words; without one, it approves
 *   the change of a plan approved before, whose authorization stays.
 * `answer`: their answer to a question a leaf's agent asked, as for `plan-answer`. It is
 *   kept in the question as soon as it is taken in: the developer's answer is a fact.
 * `wave-picked`: the leaves they want launched now.
 * `changes-requested`: what they ask to change on a leaf whose pull request they read.
 */
const FIELDS_OF_TYPE = {
  "plan-correction": { leaf: optional(LEAF_ID), words: filledText },
  "plan-setting": {
    // agentsPerWave: only in the items kept while the number of agents at a time was a
    // setting of the plan; a new item cannot name it (inboxRules.mjs).
    setting: oneOf(["tool", "lineTarget", "lineLimit", "agentsPerWave"]),
    /** @type {import("./shape.mjs").ShapeCheck} */
    value: (value, where) =>
      Number.isInteger(value) || (typeof value === "string" && value.trim())
        ? []
        : [`"${where}" must be a whole number or a non-empty text`],
  },
  "plan-answer": {
    question: filledText,
    option: optional(wholeNumber),
    words: optional(filledText),
  },
  "plan-approved": {
    authorization: optional(filledText),
    planHash: filledText,
  },
  answer: {
    question: filledText,
    option: optional(wholeNumber),
    words: optional(filledText),
  },
  "wave-picked": { leaves: listOf(LEAF_ID, { atLeast: 1 }) },
  "changes-requested": { leaf: LEAF_ID, words: filledText },
}

/** @typedef {keyof typeof FIELDS_OF_TYPE} InboxType */
export const INBOX_TYPES = /** @type {InboxType[]} */ (
  Object.keys(FIELDS_OF_TYPE)
)

/**
 * @typedef {object} GivenItem what the developer gives: a type and its fields
 * @property {InboxType} type
 * @property {string} [leaf]
 * @property {string} [words]
 * @property {string} [setting]
 * @property {string | number} [value]
 * @property {string} [question]
 * @property {number} [option]
 * @property {string} [authorization]
 * @property {string} [planHash]
 * @property {string[]} [leaves]
 */
/**
 * @typedef {GivenItem & { id: string, at: string, via: "page" | "chat", consumedAt?: string }} InboxItem
 * `id`: the name of its file. `at`: when it was written, ISO 8601 in UTC. `via`: where
 * the developer gave it. `consumedAt`: when the orchestrator acted on it; absent until
 * then.
 */

/**
 * @param {unknown} given what a request or a command line holds
 * @returns {string[]} what is wrong with its shape; none for an item that can be kept
 */
export function listGivenItemProblems(given) {
  const type = /** @type {{ type?: unknown } | null} */ (given)?.type
  const typeProblems = oneOf(INBOX_TYPES)(type, "type")
  if (typeProblems.length) return typeProblems
  return objectOf({
    type: filledText,
    ...FIELDS_OF_TYPE[/** @type {InboxType} */ (type)],
  })(given, "")
}

// The name of an item's file: when it was written, its place among the items written
// together, its type, then what tells apart two items of one instant. Files sort in
// the order the developer gave the items.
const ITEM_ID = /^\d{8}T\d{9}Z-\d{2}-[a-z-]+-[0-9a-f]{6}$/

/**
 * @param {string} planFolder
 * @param {string} id of the right form
 */
const locateItem = (planFolder, id) =>
  path.join(planFolder, INBOX_FOLDER, `${id}.json`)

/**
 * @param {string} itemFile
 * @returns {InboxItem}
 * @throws {import("./commandFailure.mjs").CommandFailure} when the file is not an item:
 *   it was edited by hand, or cut short
 */
function readItemFile(itemFile) {
  const { problems, content } = checkJsonText(
    fs.readFileSync(itemFile, "utf8"),
    (value, where) =>
      objectOf({
        id: filledText,
        at: filledText,
        via: oneOf(["page", "chat"]),
        consumedAt: optional(filledText),
        type: oneOf(INBOX_TYPES),
        // A type the inbox does not have brings no field: the check of `type` says it.
        ...FIELDS_OF_TYPE[
          /** @type {{ type: InboxType }} */ (Object(value)).type
        ],
      })(value, where),
  )
  failOnProblems(`${itemFile} is refused`, problems, EXIT_CODE_NOT_USABLE)
  return /** @type {InboxItem} */ (content)
}

/**
 * @param {string} planFolder
 * @returns {InboxItem[]} every item of the plan, consumed or not, in the order given
 */
export function readInboxItems(planFolder) {
  const inboxFolder = path.join(planFolder, INBOX_FOLDER)
  if (!fs.existsSync(inboxFolder)) return []
  return fs
    .readdirSync(inboxFolder)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => readItemFile(path.join(inboxFolder, file)))
}

/**
 * @param {string} planFolder
 * @param {string} id as a command line gives it
 * @param {InboxType} [type] the type the item must have
 * @returns {InboxItem | null} the item the orchestrator has not acted on yet; null when
 *   the inbox has no such item, of that type, or it was consumed already
 */
export function findItemToActOn(planFolder, id, type) {
  // An id names a file: only one of the form the inbox gives is looked for.
  const itemFile = locateItem(planFolder, id)
  if (!ITEM_ID.test(id) || !fs.existsSync(itemFile)) return null
  const item = readItemFile(itemFile)
  return item.consumedAt === undefined && (!type || item.type === type)
    ? item
    : null
}

/**
 * Marks an item as acted on.
 * @param {string} planFolder
 * @param {string} id
 * @param {string} now ISO 8601 in UTC
 * @returns {InboxItem | null} the item as it is from then on; null when the inbox has
 *   no such item, or it was consumed already
 */
export function consumeInboxItem(planFolder, id, now) {
  const item = findItemToActOn(planFolder, id)
  if (!item) return null
  const consumed = { ...item, consumedAt: now }
  writeJsonFile(locateItem(planFolder, id), consumed)
  return consumed
}

/**
 * Takes in what the developer gave, from the page or from the chat: every item is
 * checked, its shape then what it says against the plan, and they are kept only when
 * all of them hold. The state of the plan is read only when the cheaper checks pass and
 * an item needs it.
 * @param {object} input
 * @param {unknown[]} input.itemsAsGiven one or several
 * @param {"page" | "chat"} input.via
 * @param {import("./settings.mjs").Settings} input.settings
 * @param {string} input.planFolder
 * @param {import("./plan.mjs").Plan} input.plan
 * @param {() => import("./computeState.mjs").State | Promise<import("./computeState.mjs").State>} input.readState
 * @returns {Promise<InboxItem[]>} the items kept, in the order given
 * @throws {import("./commandFailure.mjs").CommandFailure} when an item is refused, with
 *   every reason: nothing is kept then
 */
export async function keepGivenItems({
  itemsAsGiven,
  via,
  settings,
  planFolder,
  plan,
  readState,
}) {
  const heading =
    itemsAsGiven.length > 1
      ? "The items are refused, and none was kept"
      : "The item is refused"
  /** @param {(given: any) => string[]} listProblemsOfItem */
  const failOnProblemsOfItems = (listProblemsOfItem) =>
    failOnProblems(
      heading,
      itemsAsGiven.flatMap((given, position) =>
        listProblemsOfItem(given).map((problem) =>
          itemsAsGiven.length > 1
            ? `item ${position + 1}: ${problem}`
            : problem,
        ),
      ),
      EXIT_CODE_NOT_USABLE,
    )
  failOnProblemsOfItems(listGivenItemProblems)
  const givenItems = /** @type {GivenItem[]} */ (itemsAsGiven)
  const planAsItIs = {
    plan,
    toolNames: Object.keys(settings.tools),
    render: readPlanRender(planFolder),
    questions: readQuestions(planFolder),
    state: null,
  }
  // Two answers to one question, sent together, would each be checked against the
  // question as it was: only one would count.
  const questionsAnsweredTwice = listRepeatedValues(
    givenItems
      .filter((given) => given.type === "answer")
      .map((given) => given.question),
  )
  failOnProblemsOfItems((given) => [
    ...listItemProblemsAgainstPlan(given, planAsItIs),
    ...(given.type === "answer" &&
    questionsAnsweredTwice.includes(given.question)
      ? [`the question ${given.question} is answered twice in what was sent`]
      : []),
  ])
  if (givenItems.some(isCheckedAgainstState)) {
    const state = await readState()
    failOnProblemsOfItems((given) =>
      isCheckedAgainstState(given)
        ? listItemProblemsAgainstPlan(given, { ...planAsItIs, state })
        : [],
    )
  }
  const now = new Date().toISOString()
  return givenItems.map((given, position) => {
    const id = [
      now.replaceAll(/[-:.]/g, ""),
      String(position).padStart(2, "0"),
      given.type,
      crypto.randomBytes(3).toString("hex"),
    ].join("-")
    /** @type {InboxItem} */
    const item = { id, at: now, via, ...given }
    // The question is what the state reads: it is marked before the item is written,
    // so that an item never waits for a question that is still open.
    if (given.type === "answer")
      answerQuestion(planFolder, /** @type {string} */ (given.question), {
        ...(given.option !== undefined && { option: given.option }),
        ...(given.words !== undefined && { words: given.words }),
        at: now,
        via,
        inboxItem: id,
      })
    writeJsonFile(locateItem(planFolder, id), item)
    return item
  })
}

/**
 * @param {InboxItem} item
 * @returns {string} the item in one line, for the orchestrator: its id, then what the
 *   developer gave
 */
export function describeInboxItem({ id, at, via, consumedAt, type, ...given }) {
  const fields = Object.entries(given)
    .map(([name, value]) => `${name}: ${JSON.stringify(value)}`)
    .join(", ")
  return `${id} (${type}, via the ${via}${consumedAt ? `, consumed ${consumedAt}` : ""}): ${fields}`
}

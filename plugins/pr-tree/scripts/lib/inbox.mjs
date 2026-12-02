// @ts-check
// The inbox of a plan: what the developer decided, in the page or in the chat, kept one
// file per item until the orchestrator acted on it. An item is never edited, except to
// say when it was consumed.
// TODO: the type "answer" (the developer's answer to a leaf's question) is missing: it
// comes with the questions.
import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { readJsonFileIfThere, writeJsonFile } from "./jsonFiles.mjs"
import { LEAF_ID } from "./plan.mjs"
import {
  filledText,
  listOf,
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
 *   the authorization they give the agents in their own words.
 * `wave-picked`: the leaves they want launched now.
 * `changes-requested`: what they ask to change on a leaf whose pull request they read.
 */
const FIELDS_OF_TYPE = {
  "plan-correction": { leaf: optional(LEAF_ID), words: filledText },
  "plan-setting": {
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
  "plan-approved": { authorization: filledText, planHash: filledText },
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

/**
 * @param {string} planFolder
 * @param {string} id
 */
const locateItem = (planFolder, id) =>
  path.join(planFolder, INBOX_FOLDER, `${id}.json`)

/**
 * Keeps an item the developer gave. Its shape is the caller's to check first.
 * @param {string} planFolder
 * @param {GivenItem} given
 * @param {"page" | "chat"} via
 * @param {string} now ISO 8601 in UTC
 * @returns {InboxItem}
 */
export function writeInboxItem(planFolder, given, via, now) {
  // The time comes first in the name: the files sort oldest first.
  const id = `${now.replaceAll(/[-:.]/g, "")}-${given.type}-${crypto.randomBytes(3).toString("hex")}`
  /** @type {InboxItem} */
  const item = { id, at: now, via, ...given }
  writeJsonFile(locateItem(planFolder, id), item)
  return item
}

/**
 * @param {string} planFolder
 * @returns {InboxItem[]} every item of the plan, consumed or not, oldest first
 */
export function readInboxItems(planFolder) {
  const inboxFolder = path.join(planFolder, INBOX_FOLDER)
  if (!fs.existsSync(inboxFolder)) return []
  return fs
    .readdirSync(inboxFolder)
    .filter((file) => file.endsWith(".json"))
    .sort()
    .map((file) => readJsonFileIfThere(path.join(inboxFolder, file)))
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
  const item = readInboxItems(planFolder).find((each) => each.id === id)
  if (!item || item.consumedAt !== undefined) return null
  const consumed = { ...item, consumedAt: now }
  writeJsonFile(locateItem(planFolder, id), consumed)
  return consumed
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

// @ts-check
// The fixed text of the agent brief: the frame every leaf's brief is written in. A repo
// keeps its own in .pr-tree/brief-fixed.md, with its rules, its languages and what must
// not regress; the slots in {braces} are filled by a script from the plan, so that no
// model writes a brief freehand.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import {
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "./commandFailure.mjs"

export const BRIEF_FIXED_PATH = ".pr-tree/brief-fixed.md"
const DEFAULT_BRIEF_FIXED_FILE = fileURLToPath(
  new URL("../../templates/brief-fixed.md", import.meta.url),
)

/**
 * The slots a fixed text must hold, whatever the repo writes around them: without one of
 * them an agent would not know where to work, what its leaf is, or a rule it may not
 * break, the developer's own standing rules among them.
 */
export const REQUIRED_BRIEF_SLOTS = /** @type {const} */ ([
  "where",
  "context",
  "leaf",
  "standingRules",
  "steps",
  "gate",
  "authorization",
  "forbidden",
  "whenInDoubt",
  "reportFormat",
])
/** The slots a repo may leave out of its fixed text, or write its own way. */
const OPTIONAL_BRIEF_SLOTS = /** @type {const} */ ([
  "intro",
  "decided",
  "regressionProof",
  "design",
])
/** @typedef {(typeof REQUIRED_BRIEF_SLOTS)[number] | (typeof OPTIONAL_BRIEF_SLOTS)[number]} BriefSlot */

// A slot is a word in braces. Braces around anything else (a JSON example) and a shell
// variable, "${HOME}", are plain text of the repo.
const SLOT_PATTERN = /(?<!\$)\{([A-Za-z]+)\}/g

/** @returns {string} the fixed text a repo starts from */
export const readDefaultBriefFixed = () =>
  fs.readFileSync(DEFAULT_BRIEF_FIXED_FILE, "utf8")

/**
 * What is wrong with a fixed text: a required slot it lacks, a slot nothing fills.
 * @param {string} briefFixed
 * @returns {string[]}
 */
export function listBriefFixedProblems(briefFixed) {
  const slots = [...briefFixed.matchAll(SLOT_PATTERN)].map((match) => match[1])
  /** @type {readonly string[]} */
  const knownSlots = [...REQUIRED_BRIEF_SLOTS, ...OPTIONAL_BRIEF_SLOTS]
  return keepProblems([
    ...REQUIRED_BRIEF_SLOTS.map(
      (slot) =>
        !slots.includes(slot) &&
        `the slot {${slot}} is missing${slot === "standingRules" ? ": add it under a title of its own, as the default text does (templates/brief-fixed.md of pr-tree)" : ""}`,
    ),
    ...[...new Set(slots)].map(
      (slot) =>
        !knownSlots.includes(slot) && `{${slot}} is a slot nothing fills`,
    ),
  ])
}

/**
 * The repo's fixed text, or the default one when the repo has none. A fixed text with a
 * problem stops the command: a brief written from it would miss a rule.
 * @param {string} mainCheckout
 * @returns {string}
 */
export function readBriefFixed(mainCheckout) {
  const briefFixedFile = path.join(mainCheckout, BRIEF_FIXED_PATH)
  const briefFixed = fs.existsSync(briefFixedFile)
    ? fs.readFileSync(briefFixedFile, "utf8")
    : readDefaultBriefFixed()
  failOnProblems(
    `${BRIEF_FIXED_PATH} is refused`,
    listBriefFixedProblems(briefFixed),
    EXIT_CODE_NOT_USABLE,
  )
  return briefFixed
}

/**
 * @param {string} briefFixed
 * @param {Record<BriefSlot, string>} textOfSlot
 * @returns {string} the brief: the fixed text with each slot replaced, and no run of
 *   empty lines where a slot was filled with nothing
 */
export const fillBriefSlots = (briefFixed, textOfSlot) =>
  briefFixed
    .replaceAll(SLOT_PATTERN, (slotInBraces, slot) =>
      Object.hasOwn(textOfSlot, slot)
        ? textOfSlot[/** @type {BriefSlot} */ (slot)]
        : slotInBraces,
    )
    .replaceAll(/\n{3,}/g, "\n\n")

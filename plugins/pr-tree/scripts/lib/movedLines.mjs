// @ts-check
// The lines of a leaf its agent declares as only moved, inside a file or from one file
// to another. Git shows a moved line as an added one, and moved lines are not hard to
// review: they are taken off the leaf's size before it is compared with the plan's
// target and limit. The agent declares them with `pr-tree lines --moved <n>` before the
// gate, and its report must give the same number. The number is attested, not observed.
import path from "node:path"
import { keepAcceptedFile, readAcceptedFile } from "./jsonFiles.mjs"

const MOVED_LINES_FILE = "moved-lines.json"

/**
 * @typedef {object} MovedLinesDeclaration
 * @property {number} movedLines
 * @property {string} head the commit the worktree was on when the agent declared them
 */

/**
 * Records the agent's count, in place of an earlier one.
 * @param {string} leafFolder
 * @param {MovedLinesDeclaration} declaration
 */
export const declareMovedLines = (leafFolder, declaration) =>
  keepAcceptedFile(
    path.join(leafFolder, MOVED_LINES_FILE),
    JSON.stringify(declaration, null, 2),
  )

/**
 * @param {string} leafFolder
 * @returns {number} the lines the agent declared as only moved; 0 when it declared none
 */
export const readDeclaredMovedLines = (leafFolder) =>
  /** @type {MovedLinesDeclaration | undefined} */ (
    readAcceptedFile(path.join(leafFolder, MOVED_LINES_FILE))?.content
  )?.movedLines ?? 0

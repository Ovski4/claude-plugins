// @ts-check
// Reading the JSON files of the plan folder and of the settings: one way to tell a
// missing file from a refused one, and one way to read a file of one JSON value per line.
import fs from "node:fs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
} from "./commandFailure.mjs"
import { checkJsonText } from "./shape.mjs"

/**
 * @param {string} file
 * @param {import("./shape.mjs").ShapeCheck} shape
 * @returns {unknown} what the file holds, of the right shape; null when there is no such
 *   file. A file of the wrong shape stops the command with every problem.
 */
export function readCheckedJsonFile(file, shape) {
  if (!fs.existsSync(file)) return null
  const { problems, content } = checkJsonText(
    fs.readFileSync(file, "utf8"),
    shape,
  )
  failOnProblems(`${file} is refused`, problems, EXIT_CODE_NOT_USABLE)
  return content
}

/**
 * @param {string} file one JSON value per line
 * @returns {string[]} its lines that hold something, oldest first; [] when there is no
 *   such file
 */
export function readJsonLines(file) {
  if (!fs.existsSync(file)) return []
  return fs
    .readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
}

/**
 * @param {string} file a file an agent wrote and gives to a command
 * @returns {string} its text; the command stops when there is no such file
 */
export function readFileToRegister(file) {
  if (!fs.existsSync(file))
    throw new CommandFailure(`${file} does not exist.`, EXIT_CODE_NOT_USABLE)
  return fs.readFileSync(file, "utf8")
}

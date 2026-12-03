// @ts-check
// Reading the JSON files of the plan folder and of the settings: one way to tell a
// missing file from a refused one, and one way to read a file of one JSON value per line.
import fs from "node:fs"
import path from "node:path"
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

/**
 * Keeps a file an agent wrote, once it passed its checks, as the proof of a step.
 * @param {string} acceptedFile where the proof is kept, in the leaf's folder
 * @param {string} fileText
 */
export function keepAcceptedFile(acceptedFile, fileText) {
  fs.mkdirSync(path.dirname(acceptedFile), { recursive: true })
  fs.writeFileSync(acceptedFile, fileText)
}

/**
 * @param {string} acceptedFile
 * @returns {{ content: any, acceptedAt: string } | null} what was accepted and when (ISO
 *   8601 in UTC: the time the CLI wrote the file); null when nothing was accepted
 */
export const readAcceptedFile = (acceptedFile) =>
  fs.existsSync(acceptedFile)
    ? {
        content: JSON.parse(fs.readFileSync(acceptedFile, "utf8")),
        acceptedAt: fs.statSync(acceptedFile).mtime.toISOString(),
      }
    : null

/**
 * @param {string} file a JSON file only the CLI writes
 * @returns {any} what it holds; null when there is no such file
 */
export const readJsonFileIfThere = (file) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null

/**
 * Writes a JSON file the way a person reads it: indented, with a last line break. The
 * file is replaced in one move, so that a command reading it at the same time finds the
 * earlier content or the new one, never half of it.
 * @param {string} file
 * @param {unknown} content
 */
export function writeJsonFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const fileBeingWritten = `${file}.${process.pid}.tmp`
  fs.writeFileSync(fileBeingWritten, `${JSON.stringify(content, null, 2)}\n`)
  fs.renameSync(fileBeingWritten, file)
}

/**
 * Adds one line to a JSON-lines file, created with its folder when it is not there.
 * @param {string} file
 * @param {unknown} value what the line holds
 */
export function appendJsonLine(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.appendFileSync(file, `${JSON.stringify(value)}\n`)
}

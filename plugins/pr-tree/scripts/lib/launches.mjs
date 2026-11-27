// @ts-check
// The launch register of a plan, launches.jsonl: one line each time an agent is started
// on a leaf. It is what tells which leaf a branch belongs to: a branch name is never
// parsed.
// TODO: writing the register, ending a launch that will not report and follow-up
// launches are missing: they come with the command `launch`.
import fs from "node:fs"
import path from "node:path"
import { EXIT_CODE_NOT_USABLE, failOnProblems } from "./commandFailure.mjs"
import {
  checkJsonText,
  filledText,
  objectOf,
  oneOf,
  wholeNumber,
} from "./shape.mjs"

/**
 * @typedef {object} Launch
 * @property {string} leaf the leaf's id
 * @property {string} at when the agent was started, ISO 8601 in UTC
 * @property {number} slot which of the agents running together it is, from 0: decides
 *   its ports
 * @property {string} briefHash SHA-256 of the brief the agent received
 * @property {"first-run" | "follow-up"} kind `follow-up`: an agent started again on a
 *   leaf that already reported, to apply an answer or a request for changes
 * @property {string} branch the leaf's branch: "NC-1520-day-header"
 * @property {string} worktree the absolute path of the leaf's worktree
 * @property {string} base the ref the branch was created from and its PR targets:
 *   "origin/feature/NC-1520", or the branch of the leaf it is stacked on. The leaf's
 *   diff and its line count are measured against it.
 */

const LAUNCH_SHAPE = objectOf({
  leaf: filledText,
  at: filledText,
  slot: wholeNumber,
  briefHash: filledText,
  kind: oneOf(["first-run", "follow-up"]),
  branch: filledText,
  worktree: filledText,
  base: filledText,
})

/**
 * @param {string} planFolder
 * @returns {Launch[]} oldest first; [] when no agent was ever launched for the plan
 */
export function readLaunches(planFolder) {
  const launchesFile = path.join(planFolder, "launches.jsonl")
  if (!fs.existsSync(launchesFile)) return []
  const lines = fs
    .readFileSync(launchesFile, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
  const checkedLines = lines.map((line) => checkJsonText(line, LAUNCH_SHAPE))
  failOnProblems(
    `${launchesFile} is refused`,
    checkedLines.flatMap(({ problems }, lineIndex) =>
      problems.map((problem) => `line ${lineIndex + 1}: ${problem}`),
    ),
    EXIT_CODE_NOT_USABLE,
  )
  return checkedLines.map(({ content }) => /** @type {Launch} */ (content))
}

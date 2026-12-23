// @ts-check
// The launch register of a plan, launches.jsonl: one line each time an agent is started
// on a leaf. It is what tells which leaf a branch belongs to: a branch name is never
// parsed.
import path from "node:path"
import {
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "./commandFailure.mjs"
import { appendJsonLine, readJsonLines } from "./jsonFiles.mjs"
import { LEAF_ID } from "./plan.mjs"
import {
  checkJsonText,
  filledText,
  objectOf,
  oneOf,
  optional,
  tableOf,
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
 * @property {string} [replacesLaunchAt] set on a launch whose agent goes on with the
 *   work of an agent that stopped before it finished: the `at` of that agent's launch,
 *   the one before it on the leaf. Its brief names the brief that agent received.
 * @property {{ at: string, reason: string }} [ended] set once the launch was ended
 *   without a report of its agent: when, and why. The orchestrator ends it with
 *   `pr-tree launch --end`, in its own words; `pr-tree check` ends a follow-up whose
 *   work it accepts ("follow-up checked at 10e7f9c")
 * @property {string} [agent] the reference the plan's tool gives to the agent, which a
 *   follow-up resumes
 * @property {string} [agentNotedAt] when that reference was last noted, ISO 8601 in
 *   UTC: when the orchestrator started the agent, sent it back to work or saw it at work
 * @property {Record<string, number>} [usage] what the agent cost, as the tool reports
 *   it: { tokens: 120302, seconds: 346 }
 */

const LAUNCH_SHAPE = objectOf({
  leaf: LEAF_ID,
  at: filledText,
  slot: wholeNumber,
  briefHash: filledText,
  kind: oneOf(["first-run", "follow-up"]),
  branch: filledText,
  worktree: filledText,
  base: filledText,
  replacesLaunchAt: optional(filledText),
})

const LAUNCHES_FILE = "launches.jsonl"

/**
 * @param {string} planFolder
 * @param {Launch} launch
 */
export const appendLaunch = (planFolder, launch) =>
  appendJsonLine(path.join(planFolder, LAUNCHES_FILE), launch)

/**
 * @typedef {object} LaunchNote what is learnt of a launch after it was recorded. The
 *   register of launches is never rewritten: the notes are kept beside it.
 * @property {string} leaf
 * @property {string} launchAt the `at` of the launch it is about
 * @property {string} at ISO 8601 in UTC
 * @property {string} [endReason] the launch is ended, for this reason
 * @property {string} [agent] the tool's reference to the agent
 * @property {Record<string, number>} [usage] what the agent cost
 */

const LAUNCH_NOTES_FILE = "launch-notes.jsonl"
const LAUNCH_NOTE_SHAPE = objectOf({
  leaf: LEAF_ID,
  launchAt: filledText,
  at: filledText,
  endReason: optional(filledText),
  agent: optional(filledText),
  usage: optional(tableOf(wholeNumber)),
})

/**
 * @param {string} planFolder
 * @param {LaunchNote} note
 */
export const appendLaunchNote = (planFolder, note) =>
  appendJsonLine(path.join(planFolder, LAUNCH_NOTES_FILE), note)

const AGENT_USAGE_PATTERN = /^[a-z]+=\d+(,[a-z]+=\d+)*$/i

/**
 * @param {string} usageWords what an agent cost, as the option --usage gives it:
 *   "tokens=120302,seconds=346"
 * @returns {{ usage: Record<string, number>, problem: null } | { usage: null, problem: string }}
 *   `problem`: why the words are refused, when they are not names with whole numbers
 */
export const readAgentUsage = (usageWords) =>
  AGENT_USAGE_PATTERN.test(usageWords)
    ? {
        usage: Object.fromEntries(
          usageWords.split(",").map((pair) => {
            const [name, amount] = pair.split("=")
            return [name, Number(amount)]
          }),
        ),
        problem: null,
      }
    : {
        usage: null,
        problem: `"${usageWords}" is not what an agent cost: give names and whole numbers, as tokens=120302,seconds=346`,
      }

/**
 * @param {string} leafId
 * @param {Pick<LaunchNote, "endReason" | "agent" | "usage">} noted what a command just
 *   noted of the leaf's last launch
 * @returns {string[]} what the command prints of it, one line per thing noted
 */
export const describeLaunchNote = (leafId, { endReason, agent, usage }) =>
  keepProblems([
    endReason !== undefined &&
      `The launch of the leaf ${leafId} is ended: ${endReason}. Its slot is free; the leaf keeps what its agent recorded.`,
    agent !== undefined && `The agent of the leaf ${leafId} is ${agent}.`,
    usage !== undefined &&
      `The agent of the leaf ${leafId} cost ${Object.entries(usage)
        .map(([name, amount]) => `${amount} ${name}`)
        .join(", ")}.`,
  ])

/**
 * @param {string} planFolder
 * @param {string} file a JSON-lines file of the plan folder
 * @param {import("./shape.mjs").ShapeCheck} lineShape
 * @returns {any[]} its lines, each of the right shape
 * @throws {import("./commandFailure.mjs").CommandFailure} when a line is not
 */
function readCheckedLines(planFolder, file, lineShape) {
  const linesFile = path.join(planFolder, file)
  const checkedLines = readJsonLines(linesFile).map((line) =>
    checkJsonText(line, lineShape),
  )
  failOnProblems(
    `${linesFile} is refused`,
    checkedLines.flatMap(({ problems }, lineIndex) =>
      problems.map((problem) => `line ${lineIndex + 1}: ${problem}`),
    ),
    EXIT_CODE_NOT_USABLE,
  )
  return checkedLines.map(({ content }) => content)
}

/**
 * @param {string} planFolder
 * @returns {Launch[]} oldest first, each with what was noted of it since; [] when no
 *   agent was ever launched for the plan
 */
export function readLaunches(planFolder) {
  /** @type {LaunchNote[]} */
  const notes = readCheckedLines(
    planFolder,
    LAUNCH_NOTES_FILE,
    LAUNCH_NOTE_SHAPE,
  )
  return readCheckedLines(planFolder, LAUNCHES_FILE, LAUNCH_SHAPE).map(
    (/** @type {Launch} */ launch) =>
      notes
        .filter(
          (note) => note.leaf === launch.leaf && note.launchAt === launch.at,
        )
        .reduce(
          (noted, { at, endReason, agent, usage }) => ({
            ...noted,
            ...(endReason !== undefined && {
              ended: { at, reason: endReason },
            }),
            ...(agent !== undefined && { agent, agentNotedAt: at }),
            ...(usage !== undefined && { usage: { ...noted.usage, ...usage } }),
          }),
          launch,
        ),
  )
}

/**
 * @param {Launch[]} launches of a plan, oldest first
 * @param {string} leafId
 * @returns {string | undefined} the branch the leaf is on, its last launch's; undefined
 *   for a leaf no agent was started on
 */
export const findBranchOfLaunchedLeaf = (launches, leafId) =>
  findLastLaunchOfLeaf(launches, leafId)?.branch

/**
 * @param {Launch[]} launches of a plan, oldest first
 * @param {string} leafId
 * @returns {Launch | undefined} undefined for a leaf no agent was started on
 */
export const findLastLaunchOfLeaf = (launches, leafId) =>
  launches.findLast((launch) => launch.leaf === leafId)

/**
 * Whether an agent is at work for a launch. A launch holds its slot while it is live.
 * @param {Launch | undefined} launch the last launch of a leaf; undefined for a leaf
 *   never launched
 * @param {object} facts
 * @param {string | null} facts.reportAcceptedAt when the leaf's report was last
 *   accepted; null when it has none
 * @param {boolean} facts.hasReportStep whether the repo keeps the step `report`
 * @param {boolean} facts.isPrStepDone whether the leaf's pull request is opened and
 *   reviewed by its author
 * @param {boolean} facts.isPrMerged whether the leaf's pull request is merged
 * @returns {boolean} false once the launch is ended (`ended`), the leaf's pull
 *   request is merged (nothing is left to work on), or its agent finished. With the report step: a report accepted after the launch, an earlier one
 *   being of an earlier launch. Without it: a first run finishes when its pull request
 *   is opened and reviewed by its author; a follow-up, whose pull request is there
 *   from the start, only ends when it is ended.
 */
export function isLaunchLive(
  launch,
  { reportAcceptedAt, hasReportStep, isPrStepDone, isPrMerged },
) {
  if (!launch || launch.ended || isPrMerged) return false
  if (hasReportStep)
    return reportAcceptedAt === null || reportAcceptedAt < launch.at
  return launch.kind === "follow-up" || !isPrStepDone
}

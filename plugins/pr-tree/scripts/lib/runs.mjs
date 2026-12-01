// @ts-check
// runs.jsonl of a leaf: one line per run of the configured commands and per step marker,
// appended by the CLI only. A command run is an observed proof because the CLI ran the
// commands itself: an agent cannot pass its own.
import { spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fillPlaceholders } from "./commandPlaceholders.mjs"
import { readJsonLines } from "./jsonFiles.mjs"

/** The steps whose commands the settings give, per package. */
export const PACKAGE_COMMAND_STEPS = /** @type {const} */ (["setup", "checks"])
/**
 * The steps proven by commands the CLI runs itself. The command of "smoke" is the one
 * the plan gives for the leaf.
 */
export const COMMAND_STEPS = /** @type {const} */ ([
  ...PACKAGE_COMMAND_STEPS,
  "smoke",
])
/** @typedef {(typeof COMMAND_STEPS)[number]} CommandStep */

/**
 * @typedef {object} RunOfOneCommand
 * @property {string} command as it ran, placeholders replaced; as the settings write it
 *   when it was skipped
 * @property {number | null} exitCode null when the command was skipped or killed
 * @property {boolean} skipped true when one of its placeholders resolved to nothing (no
 *   file changed yet): the command did not run, which is not a pass
 * @property {number} seconds
 */
/**
 * @typedef {object} CommandRun the configured commands of a step, run in order until one fails
 * @property {"command"} kind
 * @property {CommandStep} step
 * @property {string} startedAt ISO 8601 in UTC
 * @property {string} endedAt
 * @property {string} head the commit the worktree was on
 * @property {RunOfOneCommand[]} commands those that ran or were skipped; the ones after a
 *   failure are absent
 */
/**
 * @typedef {object} StepMarker says an agent started a step whose proof is a file, so
 *   that the step shows as running; it proves nothing
 * @property {"marker"} kind
 * @property {string} step a step id
 * @property {"start"} mark
 * @property {string} at ISO 8601 in UTC
 * @property {string} head
 */
/** @typedef {CommandRun | StepMarker} Run */

const RUNS_FILE = "runs.jsonl"

/**
 * @param {string} leafFolder
 * @param {Run} run
 */
export function appendRun(leafFolder, run) {
  fs.mkdirSync(leafFolder, { recursive: true })
  fs.appendFileSync(
    path.join(leafFolder, RUNS_FILE),
    `${JSON.stringify(run)}\n`,
  )
}

/**
 * Records that an agent starts a step.
 * @param {string} leafFolder
 * @param {string} stepId
 * @param {string} head the commit the worktree is on
 */
export const appendStepMarker = (leafFolder, stepId, head) =>
  appendRun(leafFolder, {
    kind: "marker",
    step: stepId,
    mark: "start",
    at: new Date().toISOString(),
    head,
  })

/**
 * @param {string} leafFolder
 * @returns {Run[]} oldest first; [] when nothing was recorded for the leaf
 */
export const readRuns = (leafFolder) =>
  readJsonLines(path.join(leafFolder, RUNS_FILE)).map((line) =>
    JSON.parse(line),
  )

/** @param {RunOfOneCommand} commandRun */
const hasCommandFailed = (commandRun) =>
  !commandRun.skipped && commandRun.exitCode !== 0

/** @param {CommandRun} run */
export const findFailedCommand = (run) => run.commands.find(hasCommandFailed)

const MILLISECONDS_PER_SECOND = 1000

/**
 * Runs the commands of a step in order, their output going to the terminal, and stops at
 * the first that fails.
 * @param {object} options
 * @param {CommandStep} options.step
 * @param {string[]} options.commands as the settings write them
 * @param {Record<string, string>} options.placeholderValues
 * @param {string} options.folder where they run: the worktree's root
 * @param {string} options.head the commit the worktree is on
 * @param {(text: string) => void} options.print
 * @returns {CommandRun}
 */
export function runConfiguredCommands({
  step,
  commands,
  placeholderValues,
  folder,
  head,
  print,
}) {
  const startedAt = new Date().toISOString()
  /** @type {RunOfOneCommand[]} */
  const commandRuns = []
  for (const configuredCommand of commands) {
    const { command, emptyPlaceholders } = fillPlaceholders(
      configuredCommand,
      placeholderValues,
    )
    if (emptyPlaceholders.length) {
      print(
        `- skipped: ${configuredCommand} ({${emptyPlaceholders.join("}, {")}} resolves to nothing)`,
      )
      commandRuns.push({
        command: configuredCommand,
        exitCode: null,
        skipped: true,
        seconds: 0,
      })
      continue
    }
    print(`$ ${command}`)
    const startedAtMilliseconds = Date.now()
    const { status } = spawnSync(command, {
      shell: true,
      cwd: folder,
      stdio: "inherit",
    })
    const commandRun = {
      command,
      exitCode: status,
      skipped: false,
      seconds: (Date.now() - startedAtMilliseconds) / MILLISECONDS_PER_SECOND,
    }
    commandRuns.push(commandRun)
    if (hasCommandFailed(commandRun)) break
  }
  return {
    kind: "command",
    step,
    startedAt,
    endedAt: new Date().toISOString(),
    head,
    commands: commandRuns,
  }
}

/**
 * @param {Run[]} runs
 * @param {CommandStep} step
 * @returns {CommandRun | undefined} the last time the step's commands were run
 */
export const findLastCommandRun = (runs, step) =>
  /** @type {CommandRun | undefined} */ (
    runs.findLast((run) => run.kind === "command" && run.step === step)
  )

/**
 * @param {Run[]} runs
 * @param {string} stepId
 */
export const hasStartMarker = (runs, stepId) =>
  runs.some((run) => run.kind === "marker" && run.step === stepId)

/**
 * What a command run shows of itself, whatever its step: the commands that ran, those
 * that were skipped, the time they took, and the one that failed when one did.
 * @param {CommandRun} run
 * @returns {{ commands: string[], skippedCommands: string[], seconds: number, failedCommand?: string }}
 */
export function describeCommandRun(run) {
  const failedCommand = findFailedCommand(run)
  return {
    commands: run.commands
      .filter((commandRun) => !commandRun.skipped)
      .map((commandRun) => commandRun.command),
    skippedCommands: run.commands
      .filter((commandRun) => commandRun.skipped)
      .map((commandRun) => commandRun.command),
    seconds: run.commands.reduce(
      (sum, commandRun) => sum + commandRun.seconds,
      0,
    ),
    ...(failedCommand && { failedCommand: failedCommand.command }),
  }
}
/** @typedef {ReturnType<typeof describeCommandRun>} CommandRunFacts */

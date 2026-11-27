// @ts-check
// The pr-tree command: finds which command is asked, runs it, and turns the way it stops
// into an exit code: 0 done; 1 unexpected error; 2 not usable or not allowed now; 3 a
// file breaks a rule; 4 a setup or check command of the settings failed. Codes 2 and 3
// come with every reason listed.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "./lib/commandFailure.mjs"
import { captureBeforeCommand } from "./commands/captureBefore.mjs"
import { findingsCommand } from "./commands/findings.mjs"
import { gateCommand } from "./commands/gate.mjs"
import { linesCommand } from "./commands/lines.mjs"
import { reportCommand } from "./commands/report.mjs"
import { runCommand } from "./commands/run.mjs"
import { settingsCheckCommand } from "./commands/settingsCheck.mjs"
import { statusCommand } from "./commands/status.mjs"
import { stepCommand } from "./commands/step.mjs"

const EXIT_CODE_DONE = 0
const EXIT_CODE_UNEXPECTED_ERROR = 1

/**
 * @typedef {object} CommandContext
 * @property {string} currentFolder the folder the command is run from
 * @property {string} homeFolder the developer's home folder
 * @property {(text: string) => void} print writes on the standard output, for the model
 *   or the person who ran the command: what it did, then what to do next
 * @property {string[]} flags the "--name" words of the command line, without the dashes
 * @property {Record<string, string>} options the "--name value" pairs of the command line
 */
/**
 * @typedef {object} Command
 * @property {string} usage how to call it, shown when it is called wrongly
 * @property {number} argumentCount how many words it takes after its name
 * @property {boolean} [takesSeveralLastArguments] true when its last argument may be
 *   repeated: several files
 * @property {(readonly string[] | null)[]} [argumentChoices] per argument, the words it
 *   accepts; null for an argument that is free
 * @property {string[]} [flags] the flags it accepts: ["json"]
 * @property {string[]} [options] the names it accepts followed by a value: ["moved"]
 * @property {(commandArguments: string[], context: CommandContext) => void | Promise<void>} run
 */

/** @type {Record<string, Command>} */
const COMMANDS = {
  "settings check": settingsCheckCommand,
  run: runCommand,
  "capture before": captureBeforeCommand,
  lines: linesCommand,
  step: stepCommand,
  findings: findingsCommand,
  gate: gateCommand,
  report: reportCommand,
  status: statusCommand,
}

/**
 * @param {string[]} words the command line after "pr-tree"
 * @returns {{ command: Command, commandArguments: string[], flags: string[], options: Record<string, string> }}
 */
function findCommand(words) {
  const commandName = Object.keys(COMMANDS).find((name) =>
    `${words.join(" ")} `.startsWith(`${name} `),
  )
  if (!commandName)
    throw new CommandFailure(
      [
        "Unknown command. The commands are:",
        ...Object.values(COMMANDS).map(({ usage }) => `  ${usage}`),
      ].join("\n"),
      EXIT_CODE_NOT_USABLE,
    )
  const command = COMMANDS[commandName]
  const wordsAfterName = words.slice(commandName.split(" ").length)
  /** @type {string[]} */
  const commandArguments = []
  /** @type {string[]} */
  const flags = []
  /** @type {Record<string, string>} */
  const options = {}
  for (let index = 0; index < wordsAfterName.length; index += 1) {
    const word = wordsAfterName[index]
    const name = word.slice(2)
    if (!word.startsWith("--")) commandArguments.push(word)
    else if (
      command.options?.includes(name) &&
      index + 1 < wordsAfterName.length
    )
      options[name] = wordsAfterName[(index += 1)]
    else flags.push(name)
  }
  const hasRightArgumentCount = command.takesSeveralLastArguments
    ? commandArguments.length >= command.argumentCount
    : commandArguments.length === command.argumentCount
  const unknownFlag = flags.find((flag) => !command.flags?.includes(flag))
  const hasRightWords = commandArguments.every(
    (argument, index) =>
      command.argumentChoices?.[index]?.includes(argument) ?? true,
  )
  if (!hasRightArgumentCount || !hasRightWords || unknownFlag !== undefined)
    throw new CommandFailure(`Usage: ${command.usage}`, EXIT_CODE_NOT_USABLE)
  return { command, commandArguments, flags, options }
}

/**
 * @param {string[]} words the command line after "pr-tree"
 * @param {Omit<CommandContext, "flags" | "options"> & { printError: (text: string) => void }} context
 * @returns {Promise<number>} the exit code
 */
export async function runCli(words, { printError, ...context }) {
  try {
    const { command, commandArguments, flags, options } = findCommand(words)
    await command.run(commandArguments, { ...context, flags, options })
    return EXIT_CODE_DONE
  } catch (error) {
    if (error instanceof CommandFailure) {
      printError(error.message)
      return error.exitCode
    }
    printError(String(/** @type {Error} */ (error).stack))
    return EXIT_CODE_UNEXPECTED_ERROR
  }
}

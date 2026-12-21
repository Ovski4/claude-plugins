// @ts-check
// The pr-tree command: finds which command is asked, runs it, and turns the way it stops
// into an exit code: 0 done; 1 unexpected error; 2 not usable or not allowed now; 3 a
// file breaks a rule; 4 a setup or check command of the settings failed. Codes 2 and 3
// come with every reason listed.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "./lib/commandFailure.mjs"
import { branchCommand } from "./commands/branch.mjs"
import { agentsCommand } from "./commands/agents.mjs"
import { cancelCommand } from "./commands/cancel.mjs"
import { captureBeforeCommand } from "./commands/captureBefore.mjs"
import { captureQuestionCommand } from "./commands/captureQuestion.mjs"
import { checkCommand } from "./commands/check.mjs"
import { cleanupCommand } from "./commands/cleanup.mjs"
import { decideCommand } from "./commands/decide.mjs"
import { findingsCommand } from "./commands/findings.mjs"
import { gateCommand } from "./commands/gate.mjs"
import {
  inboxAddCommand,
  inboxDoneCommand,
  inboxListCommand,
} from "./commands/inbox.mjs"
import { initCommand } from "./commands/init.mjs"
import { launchCommand } from "./commands/launch.mjs"
import { linesCommand } from "./commands/lines.mjs"
import { nextCommand } from "./commands/next.mjs"
import { planApproveCommand } from "./commands/planApprove.mjs"
import { planInitCommand } from "./commands/planInit.mjs"
import {
  questionAnswerCommand,
  questionApplyCommand,
} from "./commands/question.mjs"
import { planRenderCommand } from "./commands/planRender.mjs"
import { prContextCommand } from "./commands/prContext.mjs"
import { reportCommand } from "./commands/report.mjs"
import { reviewCommentDoneCommand } from "./commands/reviewComment.mjs"
import { runCommand } from "./commands/run.mjs"
import { serveCommand } from "./commands/serve.mjs"
import { settingsCheckCommand } from "./commands/settingsCheck.mjs"
import { snapshotCommand } from "./commands/snapshot.mjs"
import { statusCommand } from "./commands/status.mjs"
import { stepCommand } from "./commands/step.mjs"
import { waitCommand } from "./commands/wait.mjs"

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
 * @property {Record<string, string[]>} listOptions per name, the values of a "--name
 *   value" pair the command line may hold several times; no entry for a name it lacks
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
 * @property {string[]} [listOptions] the names it accepts followed by a value, as many
 *   times as needed: ["specs"]
 * @property {(commandArguments: string[], context: CommandContext) => void | Promise<void>} run
 */

/** @type {Record<string, Command>} */
const COMMANDS = {
  init: initCommand,
  "settings check": settingsCheckCommand,
  "plan init": planInitCommand,
  "plan render": planRenderCommand,
  "plan approve": planApproveCommand,
  snapshot: snapshotCommand,
  serve: serveCommand,
  branch: branchCommand,
  launch: launchCommand,
  "inbox add": inboxAddCommand,
  "inbox list": inboxListCommand,
  "inbox done": inboxDoneCommand,
  "question answer": questionAnswerCommand,
  "question apply": questionApplyCommand,
  "review-comment done": reviewCommentDoneCommand,
  decide: decideCommand,
  cancel: cancelCommand,
  agents: agentsCommand,
  check: checkCommand,
  next: nextCommand,
  wait: waitCommand,
  cleanup: cleanupCommand,
  run: runCommand,
  "capture before": captureBeforeCommand,
  "capture question": captureQuestionCommand,
  lines: linesCommand,
  step: stepCommand,
  findings: findingsCommand,
  gate: gateCommand,
  "pr-context": prContextCommand,
  report: reportCommand,
  status: statusCommand,
}

/** What follows "pr-tree" to name each command: "plan render", "launch". */
export const COMMAND_NAMES = Object.keys(COMMANDS)

/**
 * @param {string[]} words the command line after "pr-tree"
 * @returns {{ command: Command, commandArguments: string[], flags: string[], options: Record<string, string>, listOptions: Record<string, string[]> }}
 */
function findCommand(words) {
  const commandName = COMMAND_NAMES.find((name) =>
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
  /** @type {Record<string, string[]>} */
  const listOptions = {}
  for (let index = 0; index < wordsAfterName.length; index += 1) {
    const word = wordsAfterName[index]
    const name = word.slice(2)
    const hasValue = index + 1 < wordsAfterName.length
    if (!word.startsWith("--")) commandArguments.push(word)
    else if (command.options?.includes(name) && hasValue)
      options[name] = wordsAfterName[(index += 1)]
    else if (command.listOptions?.includes(name) && hasValue)
      listOptions[name] = [
        ...(listOptions[name] ?? []),
        wordsAfterName[(index += 1)],
      ]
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
  return { command, commandArguments, flags, options, listOptions }
}

/**
 * @param {string[]} words the command line after "pr-tree"
 * @param {Omit<CommandContext, "flags" | "options" | "listOptions"> & { printError: (text: string) => void }} context
 * @returns {Promise<number>} the exit code
 */
export async function runCli(words, { printError, ...context }) {
  try {
    const { command, commandArguments, ...flagsAndOptions } = findCommand(words)
    await command.run(commandArguments, { ...context, ...flagsAndOptions })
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

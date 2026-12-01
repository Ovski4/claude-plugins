// @ts-check
// How a command stops, with an exit code that tells its caller why.

/** The command cannot run now: an input is missing, the settings are invalid, the plan is
 * not approved, the branch is no leaf's. Every reason is listed. */
export const EXIT_CODE_NOT_USABLE = 2
/** A file a model or a person wrote breaks a rule. Every broken rule is listed. */
export const EXIT_CODE_RULE_BROKEN = 3

/** A setup or check command of the settings failed: the code under check is wrong, not
 * pr-tree. */
export const EXIT_CODE_CONFIGURED_COMMAND_FAILED = 4

/** Stops the command: the message goes to the error output, the code tells the caller why. */
export class CommandFailure extends Error {
  /**
   * @param {string} message
   * @param {number} exitCode
   */
  constructor(message, exitCode) {
    super(message)
    this.exitCode = exitCode
  }
}

/**
 * A list of problems written as one line per rule: `isWrong && "what is wrong"`. A
 * problem is a sentence, or an object that describes it.
 * @template {string | object} Problem
 * @param {(Problem | false | null | undefined)[]} problemsOrNot
 * @returns {Problem[]} the rules that are broken
 */
export const keepProblems = (problemsOrNot) =>
  problemsOrNot.filter(
    /** @returns {problem is Problem} */
    (problem) => problem !== false && problem !== null && problem !== undefined,
  )

/**
 * Stops the command when something is wrong, with every reason on its own line.
 * @param {string} heading what could not be done: "findings.json is refused"
 * @param {string[]} problems
 * @param {number} exitCode
 */
export function failOnProblems(heading, problems, exitCode) {
  if (problems.length)
    throw new CommandFailure(
      [`${heading}:`, ...problems.map((problem) => `- ${problem}`)].join("\n"),
      exitCode,
    )
}

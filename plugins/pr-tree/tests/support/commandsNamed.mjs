// @ts-check
import { COMMAND_NAMES } from "../../scripts/cli.mjs"

/**
 * @param {string} text
 * @returns {string[]} each `pr-tree …` the text gives as a command, cut after the words
 *   that can name it: "plan render week-view" for `pr-tree plan render week-view --x`
 */
export const listCommandsNamed = (text) =>
  [...text.matchAll(/`pr-tree ([a-z][a-z -]*)/g)].map(([, words]) =>
    words.trim(),
  )

/**
 * @param {string} text
 * @returns {string[]} the commands it names that the CLI does not have
 */
export const listUnknownCommands = (text) =>
  listCommandsNamed(text).filter(
    (words) =>
      !COMMAND_NAMES.some((commandName) =>
        `${words} `.startsWith(`${commandName} `),
      ),
  )

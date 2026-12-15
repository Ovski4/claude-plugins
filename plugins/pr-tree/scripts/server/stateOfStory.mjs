// @ts-check
// The state of a story's plan, computed for the server by the command a person would
// run, `pr-tree status <story> --json`, in a process of its own: reading Git and GitHub
// takes seconds at times, during which the server must go on answering.
import { execFile } from "node:child_process"
import { fileURLToPath } from "node:url"

const PR_TREE_COMMAND = fileURLToPath(
  new URL("../../bin/pr-tree.mjs", import.meta.url),
)
// A state of a few dozen leaves is far under this.
const LARGEST_STATE_BYTES = 64 * 1024 * 1024

/**
 * @typedef {{ state: import("../lib/computeState.mjs").State } | { problem: string }} StateOrProblem
 * `problem`: why the state cannot be computed now, in the command's own words when it
 * gave any: a plan or a settings file that is refused.
 */

/**
 * @param {Error | null} failure how the command failed; null when it ended with 0
 * @param {string} output what it printed
 * @param {string} errorOutput what it printed as errors
 * @returns {StateOrProblem}
 */
export function readStatusOutcome(failure, output, errorOutput) {
  if (failure)
    return {
      problem:
        errorOutput.trim() || `pr-tree status failed: ${failure.message}`,
    }
  try {
    return { state: JSON.parse(output) }
  } catch {
    return { problem: "pr-tree status printed something else than a state." }
  }
}

/**
 * @param {string} mainCheckout
 * @param {string} homeFolder the developer's home folder, where the command reads their
 *   own preferences
 * @param {string} story a story that has a plan
 * @returns {Promise<StateOrProblem>}
 */
export const computeStateOfStory = (mainCheckout, homeFolder, story) =>
  new Promise((resolve) => {
    execFile(
      process.execPath,
      [PR_TREE_COMMAND, "status", story, "--json"],
      {
        cwd: mainCheckout,
        env: { ...process.env, HOME: homeFolder },
        maxBuffer: LARGEST_STATE_BYTES,
      },
      (failure, output, errorOutput) =>
        resolve(readStatusOutcome(failure, output, errorOutput)),
    )
  })

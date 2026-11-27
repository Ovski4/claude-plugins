// @ts-check
// What the scripts ask Git: the only module that runs it.
import { execFileSync } from "node:child_process"

/**
 * @param {string} folder where Git runs: the main checkout or a worktree
 * @param {string[]} gitArguments
 * @returns {string} what Git printed, without the last line break
 */
export function runGit(folder, ...gitArguments) {
  return execFileSync("git", gitArguments, {
    cwd: folder,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).replace(/\n$/, "")
}

/**
 * For a question Git answers by failing: a ref that may not exist, a folder that may not
 * be in a repo.
 * @param {string} folder
 * @param {string[]} gitArguments
 * @returns {string | null} null when Git failed
 */
export function tryGit(folder, ...gitArguments) {
  try {
    return runGit(folder, ...gitArguments)
  } catch {
    return null
  }
}

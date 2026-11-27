// @ts-check
// Where a command works: the main checkout of the repo, whatever folder or worktree it
// is run from. The plans and the leaves' proofs are git-ignored, so they exist only
// there, and every command reads and writes them there.
import path from "node:path"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "./commandFailure.mjs"
import { tryGit } from "./gitFacts.mjs"

/**
 * @param {string} currentFolder the folder the command is run from
 * @returns {string} the absolute path of the main checkout
 */
export function findMainCheckout(currentFolder) {
  // The answer is relative to the current folder in the main checkout ("../.git") and
  // absolute in a worktree: resolving it covers both, on every version of Git.
  const commonGitFolder = tryGit(currentFolder, "rev-parse", "--git-common-dir")
  if (commonGitFolder === null)
    throw new CommandFailure(
      `${currentFolder} is not inside a Git repository: run pr-tree from the repo or from one of its worktrees.`,
      EXIT_CODE_NOT_USABLE,
    )
  return path.dirname(path.resolve(currentFolder, commonGitFolder))
}

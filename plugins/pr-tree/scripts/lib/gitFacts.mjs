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

/**
 * @typedef {object} ChangedFile a file that differs between a leaf's base and its branch
 * @property {string} path from the repo's root; the new path of a renamed file
 * @property {"added" | "modified" | "deleted" | "renamed"} change
 * @property {number | null} addedLines the lines added or modified in it (Git shows a
 *   modified line as one added line); null for a binary file
 */
/**
 * @typedef {object} LeafGitFacts what Git says of a leaf's branch
 * @property {string} head the last commit of the branch
 * @property {string} mergeBase the commit the leaf's work starts from: where the branch
 *   left its base
 * @property {{ sha: string, subject: string }[]} commits the leaf's own commits, oldest first
 * @property {ChangedFile[]} changedFiles the leaf's diff: merge base against head
 */

const CHANGE_OF_STATUS_LETTER = /** @type {const} */ ({
  A: "added",
  D: "deleted",
  R: "renamed",
})

/**
 * @param {string} repoFolder
 * @param {string} range "<merge base>..<branch>"
 * @returns {ChangedFile[]}
 */
function readChangedFiles(repoFolder, range) {
  // With -z a path is never quoted, and a renamed file gives its two paths as two fields.
  const numstatFields = runGit(
    repoFolder,
    "diff",
    "--numstat",
    "-M",
    "-z",
    range,
  )
    .split("\0")
    .filter((field) => field !== "")
  /** @type {Map<string, number | null>} */
  const addedLinesByPath = new Map()
  for (let index = 0; index < numstatFields.length; index += 1) {
    const [addedLines, , pathWhenNotRenamed] = numstatFields[index].split("\t")
    // A renamed file: "<added>\t<deleted>\t", then the old path, then the new one.
    if (pathWhenNotRenamed === "") index += 2
    addedLinesByPath.set(
      pathWhenNotRenamed || numstatFields[index],
      addedLines === "-" ? null : Number(addedLines),
    )
  }
  const statusFields = runGit(
    repoFolder,
    "diff",
    "--name-status",
    "-M",
    "-z",
    range,
  )
    .split("\0")
    .filter((field) => field !== "")
  /** @type {ChangedFile[]} */
  const changedFiles = []
  for (let index = 0; index < statusFields.length; index += 2) {
    const statusLetter = /** @type {keyof typeof CHANGE_OF_STATUS_LETTER} */ (
      statusFields[index][0]
    )
    // A renamed file: "R<similarity>", then the old path, then the new one.
    if (statusLetter === "R") index += 1
    const changedPath = statusFields[index + 1]
    changedFiles.push({
      path: changedPath,
      change: CHANGE_OF_STATUS_LETTER[statusLetter] ?? "modified",
      addedLines: /** @type {number | null} */ (
        addedLinesByPath.get(changedPath)
      ),
    })
  }
  return changedFiles
}

/**
 * @param {string} repoFolder the main checkout or any worktree: they share one database
 * @param {string} branch the leaf's branch
 * @param {string} base the ref the branch was created from
 * @returns {LeafGitFacts | null} null when the branch or its base is gone
 */
export function readLeafGitFacts(repoFolder, branch, base) {
  const head = tryGit(
    repoFolder,
    "rev-parse",
    "--verify",
    "--quiet",
    `${branch}^{commit}`,
  )
  const mergeBase = tryGit(repoFolder, "merge-base", base, branch)
  if (head === null || mergeBase === null) return null
  const range = `${mergeBase}..${branch}`
  return {
    head,
    mergeBase,
    commits: runGit(repoFolder, "log", "--reverse", "--format=%H%x09%s", range)
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => {
        const [sha, ...subjectParts] = line.split("\t")
        return { sha, subject: subjectParts.join("\t") }
      }),
    changedFiles: readChangedFiles(repoFolder, range),
  }
}

/**
 * @param {string} worktree
 * @returns {{ root: string, branch: string, head: string, hasModifiedTrackedFiles: boolean }}
 *   `branch` is "" when no branch is checked out; `hasModifiedTrackedFiles` tells an
 *   edit that is not committed, staged or not
 */
export function readWorktreeState(worktree) {
  return {
    root: runGit(worktree, "rev-parse", "--show-toplevel"),
    branch: runGit(worktree, "branch", "--show-current"),
    head: runGit(worktree, "rev-parse", "HEAD"),
    hasModifiedTrackedFiles:
      runGit(worktree, "status", "--porcelain", "--untracked-files=no") !== "",
  }
}

/**
 * @param {string} worktree
 * @returns {string[]} every file Git tracks there, from the worktree's root
 */
export const listTrackedFiles = (worktree) =>
  runGit(worktree, "ls-files", "-z").split("\0").filter(Boolean)

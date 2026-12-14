// @ts-check
// What git says about the files a screenshot is drawn from (its source paths): the commit they
// were on, and which of them differed from that commit, each with the hash of its content. The
// hashes let a later check tell "still the same uncommitted change" from "changed again".
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

/**
 * @typedef {{ path: string, hash: string | null }} DirtyFile
 *   `path` from the repo's root; `hash` from `git hash-object`, null for a deleted file
 * @typedef {{ commit: string, branch: string | null, dirty: boolean, dirty_files: DirtyFile[] }} GitFacts
 */

/**
 * `--literal-pathspecs`: a source path is a file or folder name, never a pattern, so that
 * `pages/[id].tsx` means that file and not `pages/i.tsx` or `pages/d.tsx`.
 * @param {string} repositoryRoot
 * @param {string[]} gitArguments
 */
function runGit(repositoryRoot, gitArguments) {
  return execFileSync("git", ["--literal-pathspecs", ...gitArguments], {
    cwd: repositoryRoot,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  })
}

/**
 * @param {string} gitOutput paths printed with `-z`: each one ends with a NUL character, and is
 *   written as it is on disk (without `-z`, git quotes and escapes a name such as `café.tsx`)
 */
function splitNulSeparatedPaths(gitOutput) {
  return gitOutput.split("\0").filter(Boolean)
}

/**
 * @param {string} repositoryRoot
 * @param {string} commit
 */
export function isCommitKnown(repositoryRoot, commit) {
  try {
    runGit(repositoryRoot, ["cat-file", "-e", `${commit}^{commit}`])
    return true
  } catch {
    return false
  }
}

/**
 * @param {string} repositoryRoot
 * @param {string} commit any name git knows for it: a full or short hash, a branch
 * @returns {string | null} its full hash, or null when the repo has no such commit
 */
export function resolveCommit(repositoryRoot, commit) {
  try {
    return runGit(repositoryRoot, [
      "rev-parse",
      "--verify",
      "--quiet",
      `${commit}^{commit}`,
    ]).trim()
  } catch {
    return null
  }
}

/**
 * @param {string} repositoryRoot
 * @param {string} commit full hash
 * @param {string[]} sourcePaths from the repo's root
 * @returns {string[]} those that were not in the repo at that commit
 */
export function listPathsMissingAtCommit(repositoryRoot, commit, sourcePaths) {
  return sourcePaths.filter((sourcePath) => {
    try {
      runGit(repositoryRoot, ["cat-file", "-e", `${commit}:${sourcePath}`])
      return false
    } catch {
      return true
    }
  })
}

/**
 * The files under `sourcePaths` whose content in the working tree is not the one of `commit`:
 * changed, added, deleted, staged or not, and untracked files git doesn't ignore.
 * @param {string} repositoryRoot
 * @param {string} commit
 * @param {string[]} sourcePaths from the repo's root
 * @returns {string[]} paths from the repo's root, sorted
 */
export function listFilesDifferingFromCommit(
  repositoryRoot,
  commit,
  sourcePaths,
) {
  const changedTrackedFiles = splitNulSeparatedPaths(
    runGit(repositoryRoot, [
      "diff",
      "--name-only",
      "-z",
      commit,
      "--",
      ...sourcePaths,
    ]),
  )
  const untrackedFiles = splitNulSeparatedPaths(
    runGit(repositoryRoot, [
      "ls-files",
      "--others",
      "--exclude-standard",
      "-z",
      "--",
      ...sourcePaths,
    ]),
  )
  return [...new Set([...changedTrackedFiles, ...untrackedFiles])].sort()
}

/**
 * @param {string} repositoryRoot
 * @param {string} file from the repo's root
 * @returns {string | null} the hash of the file's content now, or null when it doesn't exist
 */
export function hashFileInWorkingTree(repositoryRoot, file) {
  if (!fs.existsSync(path.join(repositoryRoot, file))) return null
  return runGit(repositoryRoot, ["hash-object", "--", file]).trim()
}

/**
 * @param {string} repositoryRoot
 * @param {string[]} sourcePaths from the repo's root
 * @returns {GitFacts}
 * @throws when git can't name the current commit, as in a repo that has no commit yet
 */
export function readGitFacts(repositoryRoot, sourcePaths) {
  const commit = runGit(repositoryRoot, ["rev-parse", "HEAD"]).trim()
  const branch = runGit(repositoryRoot, ["branch", "--show-current"]).trim()
  const dirtyFiles = listFilesDifferingFromCommit(
    repositoryRoot,
    commit,
    sourcePaths,
  ).map((file) => ({
    path: file,
    hash: hashFileInWorkingTree(repositoryRoot, file),
  }))
  return {
    commit,
    branch: branch || null,
    dirty: dirtyFiles.length > 0,
    dirty_files: dirtyFiles,
  }
}

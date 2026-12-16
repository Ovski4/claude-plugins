// @ts-check
// What the scripts ask Git: the only module that runs it.
import { execFileSync } from "node:child_process"

// Node stops a command that prints more than 1 MB by default, which the list of the
// tracked files of a large monorepo passes.
const LARGEST_GIT_OUTPUT_BYTES = 512 * 1024 * 1024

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
    maxBuffer: LARGEST_GIT_OUTPUT_BYTES,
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
 * @property {string} [previousPath] the path a renamed file had before the leaf
 * @property {number | null} addedLines the lines added or modified in it (Git shows a
 *   modified line as one added line); null for a binary file
 */
/**
 * @typedef {object} LeafCommit
 * @property {string} sha
 * @property {string} subject the first line of its message
 * @property {string[]} trailers the trailers its message ends with, one "Key: value"
 *   each: "Co-Authored-By: Someone <someone@example.com>"
 */
/**
 * @typedef {object} LeafGitFacts what Git says of a leaf's branch
 * @property {string} head the last commit of the branch
 * @property {string} headCommittedAt when that commit was made, ISO 8601 in UTC
 * @property {string} mergeBase the commit the leaf's work starts from: where the branch
 *   left its base
 * @property {LeafCommit[]} commits the leaf's own commits, oldest first
 * @property {ChangedFile[]} changedFiles the leaf's diff: merge base against head
 */

/**
 * @param {ChangedFile[]} changedFiles the leaf's diff
 * @returns {ChangedFile[]} the files that existed before the leaf and that it changed,
 *   moved or deleted
 */
export const keepExistingFilesChanged = (changedFiles) =>
  changedFiles.filter((changedFile) => changedFile.change !== "added")

// What separates the fields of one commit, and its trailers from one another, in what
// `git log` prints: two characters no commit message holds.
const FIELD_SEPARATOR = "\x1e"
const TRAILER_SEPARATOR = "\x1f"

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
  // Both commands list the same files in the same order. With -z a path is never
  // quoted, and a renamed file gives its old path then its new one as two fields.
  /** @param {string} format */
  const readDiffFields = (format) =>
    runGit(repoFolder, "diff", format, "-M", "-z", range)
      .split("\0")
      .filter((field) => field !== "")
  const statusFields = readDiffFields("--name-status")
  const numstatFields = readDiffFields("--numstat")
  /** @type {ChangedFile[]} */
  const changedFiles = []
  while (statusFields.length) {
    const statusLetter = /** @type {keyof typeof CHANGE_OF_STATUS_LETTER} */ (
      /** @type {string} */ (statusFields.shift())[0]
    )
    const [addedLines] = /** @type {string} */ (numstatFields.shift()).split(
      "\t",
    )
    const previousPath = statusLetter === "R" ? statusFields.shift() : undefined
    if (statusLetter === "R") numstatFields.splice(0, 2)
    changedFiles.push({
      path: /** @type {string} */ (statusFields.shift()),
      ...(previousPath !== undefined && { previousPath }),
      change: CHANGE_OF_STATUS_LETTER[statusLetter] ?? "modified",
      addedLines: addedLines === "-" ? null : Number(addedLines),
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
  // The last commit and its date, in one call.
  const headAndDate = tryGit(
    repoFolder,
    "log",
    "-1",
    "--format=%H%x1e%cI",
    `${branch}^{commit}`,
    "--",
  )
  const mergeBase = tryGit(repoFolder, "merge-base", base, branch)
  if (headAndDate === null || mergeBase === null) return null
  const [head, committedAt] = headAndDate.split(FIELD_SEPARATOR)
  const range = `${mergeBase}..${branch}`
  return {
    head,
    headCommittedAt: new Date(committedAt).toISOString(),
    mergeBase,
    commits: runGit(
      repoFolder,
      "log",
      "--reverse",
      "--format=%H%x1e%s%x1e%(trailers:only,unfold,separator=%x1f)",
      range,
    )
      .split("\n")
      .filter((line) => line !== "")
      .map((line) => {
        const [sha, subject, trailers] = line.split(FIELD_SEPARATOR)
        return {
          sha,
          subject,
          trailers: trailers.split(TRAILER_SEPARATOR).filter(Boolean),
        }
      }),
    changedFiles: readChangedFiles(repoFolder, range),
  }
}

/**
 * @param {string} repoFolder
 * @param {string} branch "feature/NC-1520"
 * @returns {boolean} whether the remote had this branch when the repo last fetched it
 *   or pushed it: the remote itself is not asked
 */
export const hasRemoteBranch = (repoFolder, branch) =>
  tryGit(
    repoFolder,
    "rev-parse",
    "--verify",
    "--quiet",
    `refs/remotes/origin/${branch}`,
  ) !== null

const NO_BRANCH_CHECKED_OUT = "HEAD"

/**
 * @param {string} worktree
 * @returns {{ root: string, head: string, branch: string }} `branch` is "" when no
 *   branch is checked out
 */
export function readWorktreeState(worktree) {
  const [root, head, branch] = runGit(
    worktree,
    "rev-parse",
    "--show-toplevel",
    "HEAD",
    "--abbrev-ref",
    "HEAD",
  ).split("\n")
  return { root, head, branch: branch === NO_BRANCH_CHECKED_OUT ? "" : branch }
}

/**
 * @param {string} folder a folder that exists
 * @returns {boolean} whether Git works in it as the root of a checkout: false for a
 *   subfolder of a checkout, and for a folder outside any, as a removed worktree's
 *   folder is once something wrote there again
 */
export const isCheckoutRoot = (folder) =>
  tryGit(folder, "rev-parse", "--show-prefix") === ""

/**
 * Whether a tracked file of the worktree holds an edit that is not committed, staged or
 * not. Git compares every tracked file: asked only by the commands that need the answer.
 * @param {string} worktree
 */
export const hasModifiedTrackedFiles = (worktree) =>
  runGit(worktree, "status", "--porcelain", "--untracked-files=no") !== ""

/**
 * @param {string} worktree
 * @returns {string[]} every file Git tracks there, from the worktree's root
 */
export const listTrackedFiles = (worktree) =>
  runGit(worktree, "ls-files", "-z").split("\0").filter(Boolean)

/**
 * @param {string} worktree
 * @returns {string[]} the files of the worktree Git neither tracks nor ignores, from
 *   its root: what a commit would leave behind
 */
export const listUntrackedFiles = (worktree) =>
  runGit(worktree, "ls-files", "--others", "--exclude-standard", "-z")
    .split("\0")
    .filter(Boolean)

/**
 * The commit a plan is built on: the main branch as the remote has it, since each leaf's
 * branch starts from there, whatever the main checkout has checked out. In a repo
 * without that remote branch, the commit the folder is on.
 * @param {string} repoFolder
 * @param {string} mainBranch
 * @returns {string | null} null in a repo without a commit
 */
export const readCommitPlansAreBuiltOn = (repoFolder, mainBranch) =>
  tryGit(
    repoFolder,
    "rev-parse",
    "--verify",
    "--quiet",
    `origin/${mainBranch}^{commit}`,
  ) ?? tryGit(repoFolder, "rev-parse", "--verify", "--quiet", "HEAD")

/**
 * @param {string} repoFolder
 * @param {string | null} commit
 * @returns {Set<string>} every path the repo holds at that commit, from the repo's root;
 *   none without a commit
 */
export const listPathsAtCommit = (repoFolder, commit) =>
  new Set(
    commit === null
      ? []
      : runGit(
          repoFolder,
          "ls-tree",
          "-r",
          "-z",
          "--name-only",
          "--full-tree",
          commit,
        )
          .split("\0")
          .filter(Boolean),
  )

/**
 * Asks the remote whether it has a branch, and reads the branch when it does.
 * @param {string} repoFolder
 * @param {string} branch "feature/NC-1520"
 * @returns {"there" | "missing" | "unreachable"} `unreachable`: the remote did not
 *   answer, so nothing is known of the branch
 */
export function findRemoteBranch(repoFolder, branch) {
  try {
    execFileSync(
      "git",
      ["ls-remote", "--exit-code", "--heads", "origin", `refs/heads/${branch}`],
      { cwd: repoFolder, stdio: "ignore" },
    )
  } catch (error) {
    // Git ends with 2 when the remote answered and has no such branch.
    return /** @type {{ status?: number }} */ (error).status === 2
      ? "missing"
      : "unreachable"
  }
  runGit(repoFolder, "fetch", "--quiet", "origin", branch)
  return "there"
}

/**
 * Creates a branch on the remote where the remote's main branch was when this clone
 * last fetched it, then reads it back: nothing of this clone's local branches is pushed.
 * A branch the remote has already is never moved: the push is refused.
 * @param {string} repoFolder
 * @param {string} branch the branch to create: "feature/NC-1520"
 * @param {string} fromBranch a branch of the remote, fetched: "main"
 * @throws {Error} when the remote refuses
 */
export function createRemoteBranch(repoFolder, branch, fromBranch) {
  runGit(
    repoFolder,
    "push",
    "--quiet",
    // An empty expected value: the push passes only when the remote has no such branch.
    `--force-with-lease=refs/heads/${branch}:`,
    "origin",
    `refs/remotes/origin/${fromBranch}:refs/heads/${branch}`,
  )
  runGit(repoFolder, "fetch", "--quiet", "origin", branch)
}

/**
 * @param {string} repoFolder
 * @param {string} branch
 * @returns {boolean} whether this clone has the local branch
 */
export const hasLocalBranch = (repoFolder, branch) =>
  tryGit(
    repoFolder,
    "rev-parse",
    "--verify",
    "--quiet",
    `refs/heads/${branch}`,
  ) !== null

/**
 * Creates a worktree on a new branch.
 * @param {string} repoFolder
 * @param {string} worktree the absolute path of the folder to create
 * @param {string} branch the branch to create
 * @param {string} base the ref the branch starts from
 * @throws {Error} when Git refuses
 */
export const addWorktree = (repoFolder, worktree, branch, base) =>
  runGit(
    repoFolder,
    "worktree",
    "add",
    "--quiet",
    "--no-track",
    worktree,
    "-b",
    branch,
    base,
  )

/**
 * @param {string} repoFolder the main checkout
 * @param {string} worktree the absolute path of a worktree whose folder exists
 * @throws {Error} when Git refuses: the worktree holds changes that are not committed
 */
export const removeWorktree = (repoFolder, worktree) =>
  runGit(repoFolder, "worktree", "remove", worktree)

/**
 * Deletes a local branch no worktree is on any more, even when Git does not see it as
 * merged: a pull request merged by squashing leaves no trace of the branch's commits in
 * its target.
 * @param {string} repoFolder the main checkout
 * @param {string} branch
 */
export function deleteLocalBranch(repoFolder, branch) {
  // A worktree whose folder was deleted by hand still holds its branch until then.
  runGit(repoFolder, "worktree", "prune")
  runGit(repoFolder, "branch", "--quiet", "-D", branch)
}

// How long the remote is given to answer: a remote that hangs, or asks for a password,
// must not hold back what reads the state.
const LONGEST_FETCH_MS = 20_000

/**
 * Reads again what the remote has, so that a branch pushed from another clone or
 * merged on GitHub shows in this one. A remote that does not answer in time, that asks
 * for a password, or a clone without one, changes nothing: what was last fetched stays.
 * @param {string} repoFolder
 */
export function fetchRemoteIfReachable(repoFolder) {
  try {
    execFileSync("git", ["fetch", "--quiet", "origin"], {
      cwd: repoFolder,
      stdio: "ignore",
      timeout: LONGEST_FETCH_MS,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GIT_SSH_COMMAND: process.env.GIT_SSH_COMMAND ?? "ssh -o BatchMode=yes",
      },
    })
  } catch {
    // Nothing was fetched.
  }
}

/**
 * @param {string} repoFolder
 * @param {string} commit
 * @param {string} laterCommit
 * @returns {boolean} whether the later commit holds everything the first one does: it
 *   is the same commit, or one made on top of it. False when either is unknown here.
 */
export const isCommitHeldBy = (repoFolder, commit, laterCommit) =>
  tryGit(repoFolder, "merge-base", "--is-ancestor", commit, laterCommit) !==
  null

/**
 * @param {string} worktree
 * @returns {string[]} the files and folders of the worktree that Git ignores, from its
 *   root, a folder wholly ignored given once: what removing the worktree deletes
 *   without a word
 */
export const listIgnoredPaths = (worktree) =>
  runGit(
    worktree,
    "ls-files",
    "--others",
    "--ignored",
    "--exclude-standard",
    "--directory",
    "-z",
  )
    .split("\0")
    .filter(Boolean)

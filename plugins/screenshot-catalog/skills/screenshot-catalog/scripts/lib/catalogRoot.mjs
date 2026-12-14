// @ts-check
// Where a repo keeps its catalog of screenshots: `.claude/local/screenshots` at the repo's root,
// unless `.claude/screenshot-catalog.json` names another folder:
//   { "root": "docs/screenshots" }
// `root` is relative to the repo's root.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"

export const REPOSITORY_SETTINGS_FILE = path.join(
  ".claude",
  "screenshot-catalog.json",
)
const DEFAULT_CATALOG_ROOT = path.join(".claude", "local", "screenshots")

/**
 * @param {string} folder any folder inside the repo
 * @returns {string | null} the repo's root, or null outside a git repo
 */
export function findRepositoryRoot(folder) {
  try {
    return execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd: folder,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim()
  } catch {
    return null
  }
}

/**
 * @param {string} repositoryRoot
 * @param {string} givenPath relative to the current folder, or absolute
 * @returns {string} that path from the repo's root, with `/` separators
 */
export function toRepositoryPath(repositoryRoot, givenPath) {
  return path
    .relative(repositoryRoot, path.resolve(givenPath))
    .split(path.sep)
    .join("/")
}

/**
 * @param {string} repositoryPath a path from the repo's root, as `toRepositoryPath` returns it
 * @returns {boolean} whether it leaves the repo (`../sibling`). A name that only starts with
 *   two dots (`..generated/`) stays inside.
 */
export function isOutsideRepository(repositoryPath) {
  return (
    repositoryPath === ".." ||
    repositoryPath.startsWith("../") ||
    path.isAbsolute(repositoryPath)
  )
}

/**
 * @param {string} repositoryRoot
 * @returns {string} the catalog's root, absolute
 * @throws with a one-sentence message when the settings file can't be read as JSON, or when its
 *   `root` is not a folder inside the repo
 */
export function readCatalogRoot(repositoryRoot) {
  const settingsFile = path.join(repositoryRoot, REPOSITORY_SETTINGS_FILE)
  if (!fs.existsSync(settingsFile)) {
    return path.join(repositoryRoot, DEFAULT_CATALOG_ROOT)
  }
  let settings
  try {
    settings = JSON.parse(fs.readFileSync(settingsFile, "utf8"))
  } catch {
    throw new Error(`${settingsFile} is not valid JSON.`)
  }
  const root = settings?.root
  if (root === undefined) return path.join(repositoryRoot, DEFAULT_CATALOG_ROOT)
  const rootFromRepository =
    typeof root === "string" && root && !path.isAbsolute(root)
      ? toRepositoryPath(repositoryRoot, path.join(repositoryRoot, root))
      : ""
  if (!rootFromRepository || isOutsideRepository(rootFromRepository)) {
    throw new Error(
      `${settingsFile}: root must be a folder inside the repo, relative to its root, and not the repo itself.`,
    )
  }
  return path.join(repositoryRoot, rootFromRepository)
}

/**
 * Screenshots show real data: a catalog git doesn't ignore can be committed by accident.
 * @param {string} repositoryRoot
 * @param {string} catalogRoot absolute
 */
export function isCatalogIgnoredByGit(repositoryRoot, catalogRoot) {
  try {
    execFileSync("git", ["check-ignore", "-q", catalogRoot], {
      cwd: repositoryRoot,
      stdio: "ignore",
    })
    return true
  } catch {
    return false
  }
}

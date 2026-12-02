// @ts-check
// The size of a leaf: the lines its diff adds or modifies, the files the repo leaves out
// of the count aside. Deleted lines do not count, a binary file counts for nothing, a
// renamed file counts only for what changed in it, and tests count like code.

/**
 * A glob of "lineCap.excluded" as a pattern on a whole path from the repo's root.
 * "**\/" is any number of folders, "**" anything at any depth, "*" anything but a
 * slash, "?" one such character: "**\/*.css" matches "a.css" and "src/ui/a.css",
 * "generated/**" everything under that folder, "pnpm-lock.yaml" only the root's.
 * @param {string} glob
 */
function buildGlobPattern(glob) {
  const pattern = glob
    .replaceAll(/[.+^${}()|[\]\\]/g, "\\$&")
    .replaceAll("**/", "\0")
    .replaceAll("**", "\x01")
    .replaceAll("*", "[^/]*")
    .replaceAll("?", "[^/]")
    .replaceAll("\0", "(?:.*/)?")
    .replaceAll("\x01", ".*")
  return new RegExp(`^${pattern}$`)
}

/**
 * @param {import("./gitFacts.mjs").ChangedFile[]} changedFiles the leaf's diff
 * @param {string[]} excludedGlobs "lineCap.excluded" of the settings
 * @returns {{ count: number, excludedPaths: string[] }} `excludedPaths`: the changed
 *   files left out of the count
 */
export function countLeafLines(changedFiles, excludedGlobs) {
  const excludedPatterns = excludedGlobs.map(buildGlobPattern)
  const excludedPaths = changedFiles
    .map((changedFile) => changedFile.path)
    .filter((changedPath) =>
      excludedPatterns.some((pattern) => pattern.test(changedPath)),
    )
  return {
    count: changedFiles
      .filter((changedFile) => !excludedPaths.includes(changedFile.path))
      .reduce((sum, changedFile) => sum + (changedFile.addedLines ?? 0), 0),
    excludedPaths,
  }
}

/**
 * @typedef {"within-target" | "over-target" | "over-limit"} SizeZone
 * `within-target`: nothing to say. `over-target`: accepted only when no cut is evident,
 * and the agent says why in its report. `over-limit`: the leaf must be cut.
 */

/**
 * @param {number} lineCount
 * @param {{ lineTarget: number, lineLimit: number }} planSettings
 * @returns {SizeZone}
 */
export function findSizeZone(lineCount, { lineTarget, lineLimit }) {
  if (lineCount > lineLimit) return "over-limit"
  return lineCount > lineTarget ? "over-target" : "within-target"
}

/**
 * @typedef {object} LeafSize
 * @property {number} lines the lines the leaf's diff adds or modifies
 * @property {number} movedLines those of them the agent declared as only moved
 *   (movedLines.mjs). Attested, not observed.
 * @property {SizeZone} zone where the size stands once the moved lines are taken off
 * @property {"branch" | "pr"} countedOn `branch`: the diff of the leaf's branch, with
 *   the excluded files left out. `pr`: the lines GitHub says its PR adds, excluded files
 *   included, when the branch has no commit of its own here (gone from this clone, or
 *   merged into its base).
 */

/**
 * @param {Pick<import("./leafFacts.mjs").LeafFacts, "git" | "pr" | "declaredMovedLines">} leafFacts
 * @param {string[]} excludedGlobs
 * @param {{ lineTarget: number, lineLimit: number }} planSettings
 * @returns {LeafSize | null} null when neither a branch nor a PR gives it
 */
export function measureLeaf(
  { git, pr, declaredMovedLines },
  excludedGlobs,
  planSettings,
) {
  const isPrCounted = pr !== null && !git?.commits.length
  if (!git && !isPrCounted) return null
  const lines = isPrCounted
    ? pr.addedLines
    : countLeafLines(
        /** @type {import("./gitFacts.mjs").LeafGitFacts} */ (git).changedFiles,
        excludedGlobs,
      ).count
  return {
    lines,
    movedLines: declaredMovedLines,
    zone: findSizeZone(lines - declaredMovedLines, planSettings),
    countedOn: isPrCounted ? "pr" : "branch",
  }
}

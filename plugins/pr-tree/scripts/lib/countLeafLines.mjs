// @ts-check
// The size of a leaf: the lines its diff adds or modifies, the files the repo leaves out
// of the count aside, each file's lines multiplied by its weight ("lineCap.weights": a
// test file counts half by default). Deleted lines do not count, a binary file counts
// for nothing, and a renamed file counts only for what changed in it.

/**
 * A glob of "lineCap.excluded" or "lineCap.weights" as a pattern on a whole path from the repo's root.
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
 * @typedef {object} WeightedShare the lines of the files that weigh the same, when that
 *   weight is not 1
 * @property {number} weight
 * @property {number} rawLines their added or modified lines, before the weight
 */

/**
 * @typedef {object} LineCount
 * @property {number} count the weighted size, rounded to a whole number: what the target,
 *   the limit and the gate are compared with
 * @property {number} rawCount the same lines, each counted 1
 * @property {WeightedShare[]} weightedShares heaviest first; [] when every counted file
 *   weighs 1
 * @property {string[]} excludedPaths the changed files left out of the count
 */

/**
 * @param {import("./gitFacts.mjs").ChangedFile[]} changedFiles the leaf's diff
 * @param {Pick<import("./settings.mjs").LineCap, "excluded" | "weights">} lineCap
 * @returns {LineCount}
 */
export function countLeafLines(changedFiles, { excluded, weights }) {
  const excludedPatterns = excluded.map(buildGlobPattern)
  const weightPatterns = weights.map(({ glob, weight }) => ({
    pattern: buildGlobPattern(glob),
    weight,
  }))
  const excludedPaths = changedFiles
    .map((changedFile) => changedFile.path)
    .filter((changedPath) =>
      excludedPatterns.some((pattern) => pattern.test(changedPath)),
    )
  let weightedCount = 0
  let rawCount = 0
  /** @type {Map<number, number>} */
  const rawLinesOfWeight = new Map()
  for (const changedFile of changedFiles) {
    if (excludedPaths.includes(changedFile.path)) continue
    const rawLines = changedFile.addedLines ?? 0
    // The first glob that matches decides.
    const weight =
      weightPatterns.find(({ pattern }) => pattern.test(changedFile.path))
        ?.weight ?? 1
    weightedCount += rawLines * weight
    rawCount += rawLines
    if (weight !== 1 && rawLines > 0)
      rawLinesOfWeight.set(
        weight,
        (rawLinesOfWeight.get(weight) ?? 0) + rawLines,
      )
  }
  return {
    count: Math.round(weightedCount),
    rawCount,
    weightedShares: [...rawLinesOfWeight]
      .map(([weight, rawLines]) => ({ weight, rawLines }))
      .sort((share, otherShare) => otherShare.weight - share.weight),
    excludedPaths,
  }
}

/**
 * How the count weighs files, for an agent's brief, in the order the globs are tried:
 * "**\/*.test.* at 0.5, **\/tests/** at 0.5". A glob at 1 stays listed: placed first, it
 * keeps its files out of the globs after it.
 * @param {import("./settings.mjs").LineCap["weights"]} weights
 * @returns {string} "" when the repo weighs no file
 */
export const describeLineWeights = (weights) =>
  weights.map(({ glob, weight }) => `${glob} at ${weight}`).join(", ")

/**
 * A size as the CLI's texts say it.
 * @param {{ count: number | null, rawCount: number | null, weightedShares: WeightedShare[] }} lineCount
 *   a measured size: `count` and `rawCount` are null only for a leaf not measured yet,
 *   which its callers describe otherwise
 * @param {string} [linesWord] what is counted: "added or modified lines"
 * @returns {string} "335 weighted added or modified lines (445 raw, of which 223 at
 *   weight 0.5)"; "445 added or modified lines" when every counted file weighs 1
 */
export const describeWeightedLines = (
  { count, rawCount, weightedShares },
  linesWord = "lines",
) =>
  weightedShares.length
    ? `${count} weighted ${linesWord} (${rawCount} raw, of which ${weightedShares
        .map(({ rawLines, weight }) => `${rawLines} at weight ${weight}`)
        .join(", ")})`
    : `${count} ${linesWord}`

/**
 * @param {number} acceptedLines
 * @param {import("./sizeAcceptance.mjs").SizeAcceptance["lineKind"] | undefined} lineKind
 * @returns {string} "430 lines"; "430 raw lines" for an acceptance that counted raw lines
 */
export const describeAcceptedSize = (acceptedLines, lineKind) =>
  `${acceptedLines} ${lineKind === "raw" ? "raw lines" : "lines"}`

/**
 * @typedef {"within-target" | "over-target" | "over-limit"} SizeZone
 * `within-target`: nothing to say. `over-target`: accepted only when no cut is evident,
 * and the agent says why in its report. `over-limit`: the leaf must be cut, unless the
 * developer accepted its size (sizeAcceptance.mjs).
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
 * @property {number} lines the weighted size of the leaf's diff (countLeafLines)
 * @property {number} rawLines the same lines, each counted 1
 * @property {WeightedShare[]} weightedShares the lines counted with a weight other than 1
 * @property {number} movedLines the weighted lines the agent declared as only moved
 *   (movedLines.mjs). Attested, not observed.
 * @property {SizeZone} zone where the weighted size stands once the moved lines are
 *   taken off
 * @property {number} [acceptedLines] the size, moved lines taken off, the developer
 *   accepted over the limit (sizeAcceptance.mjs); this and the four below are absent
 *   when they accepted none
 * @property {import("./sizeAcceptance.mjs").SizeAcceptance["lineKind"]} [acceptedLineKind]
 *   whether `acceptedLines` counts weighted or raw lines
 * @property {number} [linesComparedWithAcceptance] the size now, moved lines taken off,
 *   counted the way `acceptedLines` is
 * @property {string} [acceptedWords] what the developer said, verbatim
 * @property {string} [acceptedAt] when their acceptance was recorded
 * @property {boolean} [isWithinAcceptedSize] whether `linesComparedWithAcceptance` is at
 *   most `acceptedLines`: being over the limit then fails nothing. False once the leaf
 *   grew past it.
 * @property {"branch" | "pr"} countedOn `branch`: the diff of the leaf's branch, with
 *   the excluded files left out and the weights applied. `pr`: the lines GitHub says its
 *   PR adds, excluded files included and each counted 1, when the branch has no commit
 *   of its own here (gone from this clone, or merged into its base).
 */

/**
 * @param {Pick<import("./leafFacts.mjs").LeafFacts, "git" | "pr" | "declaredMovedLines" | "sizeAcceptance">} leafFacts
 * @param {Pick<import("./settings.mjs").LineCap, "excluded" | "weights">} lineCap
 * @param {{ lineTarget: number, lineLimit: number }} planSettings
 * @returns {LeafSize | null} null when neither a branch nor a PR gives it
 */
export function measureLeaf(
  { git, pr, declaredMovedLines, sizeAcceptance },
  lineCap,
  planSettings,
) {
  const isPrCounted = pr !== null && !git?.commits.length
  const lineCount = isPrCounted
    ? { count: pr.addedLines, rawCount: pr.addedLines, weightedShares: [] }
    : git
      ? countLeafLines(git.changedFiles, lineCap)
      : null
  if (lineCount === null) return null
  const comparedLines = lineCount.count - declaredMovedLines
  const linesComparedWithAcceptance =
    sizeAcceptance?.lineKind === "raw"
      ? lineCount.rawCount - declaredMovedLines
      : comparedLines
  return {
    lines: lineCount.count,
    rawLines: lineCount.rawCount,
    weightedShares: lineCount.weightedShares,
    movedLines: declaredMovedLines,
    zone: findSizeZone(comparedLines, planSettings),
    ...(sizeAcceptance && {
      acceptedLines: sizeAcceptance.acceptedLines,
      acceptedLineKind: sizeAcceptance.lineKind,
      linesComparedWithAcceptance,
      acceptedWords: sizeAcceptance.words,
      acceptedAt: sizeAcceptance.acceptedAt,
      isWithinAcceptedSize:
        linesComparedWithAcceptance <= sizeAcceptance.acceptedLines,
    }),
    countedOn: isPrCounted ? "pr" : "branch",
  }
}

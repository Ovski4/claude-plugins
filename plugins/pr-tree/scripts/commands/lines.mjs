// @ts-check
// pr-tree lines: the size of the current leaf against the plan's target and limit.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import {
  countLeafLines,
  describeAcceptedSize,
  describeLineWeights,
  describeWeightedLines,
  findSizeZone,
} from "../lib/countLeafLines.mjs"
import {
  declareMovedLines,
  readDeclaredMovedLines,
} from "../lib/movedLines.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"
import {
  readSizeAcceptance,
  recordSizeAcceptance,
} from "../lib/sizeAcceptance.mjs"

/** @type {Record<import("../lib/countLeafLines.mjs").SizeZone, string>} */
const ADVICE_OF_SIZE_ZONE = {
  "within-target": "within the target.",
  "over-target":
    "over the target, under the limit. Cut the leaf yourself if the cut is evident; otherwise go on and say why in the report (overTarget).",
  "over-limit":
    "over the limit. Stop and report, unless lines were only moved: declare them with pr-tree lines --moved <n>.",
}

/**
 * What to do over the limit once the developer accepted a size.
 * @param {import("../lib/sizeAcceptance.mjs").SizeAcceptance} acceptance
 * @param {{ weighted: number, raw: number }} comparedLines the size compared with the
 *   limit now, moved lines taken off, counted both ways
 * @returns {string}
 */
function adviseOverAcceptedLimit(
  { acceptedLines, lineKind, words, acceptedAt },
  comparedLines,
) {
  const acceptedSize = describeAcceptedSize(acceptedLines, lineKind)
  return comparedLines[lineKind] <= acceptedLines
    ? `over the limit, accepted by the developer up to ${acceptedSize} on ${acceptedAt}: "${words}". The gate passes on size while the leaf stays at ${acceptedSize} or fewer. Give the same words as "overLimitAcceptance" in your report.`
    : `over the limit, and over the ${acceptedSize} the developer accepted. Stop and report, or ask the developer again and record their words with pr-tree lines --accepted "<their words>".`
}

/** @type {import("../cli.mjs").Command} */
export const linesCommand = {
  usage:
    'pr-tree lines [--moved <lines only moved>] [--accepted "<the developer\'s own words>"]',
  argumentCount: 0,
  options: ["moved", "accepted"],
  run(_, { currentFolder, print, options }) {
    const { settings, plan, leaf, launch, leafFolder, worktree, git } =
      openCurrentLeaf(currentFolder)
    const { excluded, weights } = settings.lineCap
    const lineCount = countLeafLines(git.changedFiles, settings.lineCap)
    const { count, rawCount, excludedPaths } = lineCount
    const declaredMovedLines =
      options.moved === undefined
        ? undefined
        : /^\d+$/.test(options.moved)
          ? Number(options.moved)
          : NaN
    if (declaredMovedLines !== undefined && !(declaredMovedLines <= count))
      throw new CommandFailure(
        `"${options.moved}" cannot be the leaf's moved lines: give a whole number, at most the ${count} weighted lines the leaf adds or modifies.`,
        EXIT_CODE_NOT_USABLE,
      )
    const movedLines = declaredMovedLines ?? readDeclaredMovedLines(leafFolder)
    const comparedLines = count - movedLines
    const sizeZone = findSizeZone(comparedLines, plan.settings)
    if (options.accepted !== undefined && !options.accepted.trim())
      throw new CommandFailure(
        "Give the developer's own words accepting the leaf's size: --accepted \"<their words>\".",
        EXIT_CODE_NOT_USABLE,
      )
    if (options.accepted !== undefined && sizeZone !== "over-limit")
      throw new CommandFailure(
        `The leaf's ${comparedLines} lines are not over the limit of ${plan.settings.lineLimit}: there is no size to accept.`,
        EXIT_CODE_NOT_USABLE,
      )
    // Recorded only once both options are known to be usable: a refused command changes
    // nothing.
    if (declaredMovedLines !== undefined)
      declareMovedLines(leafFolder, {
        movedLines: declaredMovedLines,
        head: worktree.head,
      })
    if (options.accepted !== undefined)
      recordSizeAcceptance(leafFolder, {
        acceptedLines: comparedLines,
        lineKind: "weighted",
        words: options.accepted,
        acceptedAt: new Date().toISOString(),
        head: worktree.head,
      })
    const sizeAcceptance = readSizeAcceptance(leafFolder)
    print(
      [
        `Leaf ${leaf.id} (${launch.branch}): ${describeWeightedLines(lineCount, "added or modified lines")} since ${launch.base}, in ${git.commits.length} commit(s).`,
        ...(movedLines
          ? [
              `You declared ${movedLines} of them as only moved: ${comparedLines} are compared with the target and the limit. Give the same number as "movedLines" in your report.`,
            ]
          : []),
        `Target ${plan.settings.lineTarget}, limit ${plan.settings.lineLimit}: ${
          sizeAcceptance && sizeZone === "over-limit"
            ? adviseOverAcceptedLimit(sizeAcceptance, {
                weighted: comparedLines,
                raw: rawCount - movedLines,
              })
            : ADVICE_OF_SIZE_ZONE[sizeZone]
        }`,
        `${
          excluded.length
            ? `Left out of the count: ${excluded.join(", ")} (${excludedPaths.join(", ") || "no changed file matches"}).`
            : "No file is left out of the count."
        } ${
          describeLineWeights(weights)
            ? `Lines weighed: ${describeLineWeights(weights)}; every other file counts 1.`
            : "Every line counts 1."
        } Deleted lines and binary files do not count; uncommitted changes are not counted yet. Lines you only moved count as added: declare them with pr-tree lines --moved <n>, each weighed like its file.`,
      ].join("\n"),
    )
  },
}

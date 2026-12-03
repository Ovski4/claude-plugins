// @ts-check
// pr-tree lines: the size of the current leaf against the plan's target and limit.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { countLeafLines, findSizeZone } from "../lib/countLeafLines.mjs"
import {
  declareMovedLines,
  readDeclaredMovedLines,
} from "../lib/movedLines.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"

/** @type {Record<import("../lib/countLeafLines.mjs").SizeZone, string>} */
const ADVICE_OF_SIZE_ZONE = {
  "within-target": "within the target.",
  "over-target":
    "over the target, under the limit. Cut the leaf yourself if the cut is evident; otherwise go on and say why in the report (overTarget).",
  "over-limit":
    "over the limit. Stop and report, unless lines were only moved: declare them with pr-tree lines --moved <n>.",
}

/** @type {import("../cli.mjs").Command} */
export const linesCommand = {
  usage: "pr-tree lines [--moved <lines only moved>]",
  argumentCount: 0,
  options: ["moved"],
  run(_, { currentFolder, print, options }) {
    const { settings, plan, leaf, launch, leafFolder, worktree, git } =
      openCurrentLeaf(currentFolder)
    const { excluded } = settings.lineCap
    const { count, excludedPaths } = countLeafLines(git.changedFiles, excluded)
    if (options.moved !== undefined) {
      const movedLines = /^\d+$/.test(options.moved)
        ? Number(options.moved)
        : NaN
      if (!(movedLines <= count))
        throw new CommandFailure(
          `"${options.moved}" cannot be the leaf's moved lines: give a whole number, at most the ${count} lines the leaf adds or modifies.`,
          EXIT_CODE_NOT_USABLE,
        )
      declareMovedLines(leafFolder, { movedLines, head: worktree.head })
    }
    const movedLines = readDeclaredMovedLines(leafFolder)
    print(
      [
        `Leaf ${leaf.id} (${launch.branch}): ${count} added or modified lines since ${launch.base}, in ${git.commits.length} commit(s).`,
        ...(movedLines
          ? [
              `You declared ${movedLines} of them as only moved: ${count - movedLines} are compared with the target and the limit. Give the same number as "movedLines" in your report.`,
            ]
          : []),
        `Target ${plan.settings.lineTarget}, limit ${plan.settings.lineLimit}: ${ADVICE_OF_SIZE_ZONE[findSizeZone(count - movedLines, plan.settings)]}`,
        `${
          excluded.length
            ? `Left out of the count: ${excluded.join(", ")} (${excludedPaths.join(", ") || "no changed file matches"}).`
            : "No file is left out of the count."
        } Deleted lines and binary files do not count; uncommitted changes are not counted yet. Lines you only moved count as added: declare them with pr-tree lines --moved <n>.`,
      ].join("\n"),
    )
  },
}

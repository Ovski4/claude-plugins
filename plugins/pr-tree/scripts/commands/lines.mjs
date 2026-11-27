// @ts-check
// pr-tree lines: the size of the current leaf against the plan's target and limit.
import { countLeafLines, findSizeZone } from "../lib/countLeafLines.mjs"
import { openLeafOfCurrentBranch } from "./agentCommand.mjs"

/** @type {Record<import("../lib/countLeafLines.mjs").SizeZone, string>} */
const ADVICE_OF_SIZE_ZONE = {
  "within-target": "within the target.",
  "over-target":
    "over the target, under the limit. Cut the leaf yourself if the cut is evident; otherwise go on and say why in the report (overTarget).",
  "over-limit": "over the limit. Stop and report.",
}

/** @type {import("../cli.mjs").Command} */
export const linesCommand = {
  usage: "pr-tree lines",
  argumentCount: 0,
  run(_, { currentFolder, print }) {
    const { settings, plan, leaf, launch, git } =
      openLeafOfCurrentBranch(currentFolder)
    const { excluded } = settings.lineCap
    const { count, excludedPaths } = countLeafLines(git.changedFiles, excluded)
    print(
      [
        `Leaf ${leaf.id} (${launch.branch}): ${count} added or modified lines since ${launch.base}, in ${git.commits.length} commit(s).`,
        `Target ${plan.settings.lineTarget}, limit ${plan.settings.lineLimit}: ${ADVICE_OF_SIZE_ZONE[findSizeZone(count, plan.settings)]}`,
        excluded.length
          ? `Left out of the count: ${excluded.join(", ")} (${excludedPaths.join(", ") || "no changed file matches"}). Deleted lines and binary files do not count; uncommitted changes are not counted yet.`
          : "No file is left out of the count. Deleted lines and binary files do not count; uncommitted changes are not counted yet.",
      ].join("\n"),
    )
  },
}

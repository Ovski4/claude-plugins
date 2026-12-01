// @ts-check
// pr-tree settings check: lists every problem of the repo's settings, of the developer's
// preferences and of the fixed text of the agent brief, or says what a new plan would
// start from.
import {
  BRIEF_FIXED_PATH,
  listBriefFixedProblems,
  readBriefFixed,
} from "../lib/briefFixed.mjs"
import { EXIT_CODE_NOT_USABLE, failOnProblems } from "../lib/commandFailure.mjs"
import { findMainCheckout } from "../lib/mainCheckout.mjs"
import {
  readPreferences,
  readSettings,
  SETTINGS_PATH,
} from "../lib/settings.mjs"

/** @type {import("../cli.mjs").Command} */
export const settingsCheckCommand = {
  usage: "pr-tree settings check",
  argumentCount: 0,
  run(_, { currentFolder, homeFolder, print }) {
    const mainCheckout = findMainCheckout(currentFolder)
    const settings = readSettings(mainCheckout)
    const preferences = readPreferences(mainCheckout, homeFolder, settings)
    failOnProblems(
      `${BRIEF_FIXED_PATH} is refused`,
      listBriefFixedProblems(readBriefFixed(mainCheckout)),
      EXIT_CODE_NOT_USABLE,
    )
    const packageNames = Object.keys(settings.packages)
    print(
      [
        `${SETTINGS_PATH} of ${mainCheckout} has no problem.`,
        `Packages: ${packageNames.join(", ") || "none yet: a leaf needs one, with its setup and check commands"}`,
        `A new plan would start with: line target ${preferences.lineTarget}, line limit ${preferences.lineLimit}, ${preferences.agentsPerWave} agents per wave, tool ${preferences.tool ?? "not chosen"}, pages in ${preferences.language}, a review called quick under ${preferences.quickReviewUnder} lines, a leaf left to the orchestrator under ${preferences.orchestratorLeafUnder} estimated lines.`,
      ].join("\n"),
    )
  },
}

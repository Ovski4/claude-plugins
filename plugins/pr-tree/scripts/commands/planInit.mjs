// @ts-check
// pr-tree plan init <story> [--title <title>] [--specs <file>]… [--reset]: reads the
// sources of a story's plan and writes what the orchestrator starts from: plan-brief.md
// to read, and a plan.json with no leaf to fill.
// TODO: a Jira ticket as a source (--jira) is missing: it comes with the reading of
// Jira, which the command `jira sync` brings. Until then a plan needs a specs file.
import fs from "node:fs"
import path from "node:path"
import { writeBriefs } from "../lib/briefFiles.mjs"
import { readBriefFixed } from "../lib/briefFixed.mjs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { findMainCheckout } from "../lib/mainCheckout.mjs"
import {
  buildEmptyPlan,
  listStoriesWithPlan,
  locatePlanFile,
  locatePlanFolder,
  readPlan,
  STORY_KEY,
  writePlan,
} from "../lib/plan.mjs"
import { buildPlanBrief } from "../lib/planBrief.mjs"
import { writePlanIndex } from "../lib/planIndex.mjs"
import { forgetPlanRender } from "../lib/planRender.mjs"
import { PLAN_SUMMARY_FILE } from "../lib/planSummary.mjs"
import {
  copySpecsSources,
  listSpecsFilesProblems,
  readSpecsSources,
} from "../lib/planSources.mjs"
import { readPreferences, readSettings } from "../lib/settings.mjs"

/** @type {import("../cli.mjs").Command} */
export const planInitCommand = {
  usage:
    "pr-tree plan init <story> [--title <title>] [--specs <approved specs file>]… [--reset]",
  argumentCount: 1,
  flags: ["reset"],
  options: ["title"],
  listOptions: ["specs"],
  run(
    [story],
    { currentFolder, homeFolder, print, flags, options, listOptions },
  ) {
    const mainCheckout = findMainCheckout(currentFolder)
    const settings = readSettings(mainCheckout)
    const preferences = readPreferences(mainCheckout, homeFolder, settings)
    // The story names a folder: only a key or a slug is taken.
    if (!STORY_KEY.test(story))
      throw new CommandFailure(
        `"${story}" cannot name a plan: a story is a ticket key or a slug, made of letters and digits joined by hyphens (NC-1499, week-view).`,
        EXIT_CODE_NOT_USABLE,
      )
    const planFolder = locatePlanFolder(mainCheckout, story)
    const specsFiles = (listOptions.specs ?? []).map((specsFile) =>
      path.resolve(currentFolder, specsFile),
    )
    failOnProblems(
      "The specs files cannot be sources of the plan",
      listSpecsFilesProblems(specsFiles),
      EXIT_CODE_NOT_USABLE,
    )
    if (specsFiles.length) copySpecsSources(planFolder, specsFiles)
    const specsSources = readSpecsSources(planFolder)
    if (specsSources.length === 0)
      throw new CommandFailure(
        `The plan of ${story} has no source: give at least one approved specs file with --specs <file>.`,
        EXIT_CODE_NOT_USABLE,
      )

    const isPlanKept =
      fs.existsSync(locatePlanFile(planFolder)) && !flags.includes("reset")
    const { tool } = preferences
    if (!isPlanKept && tool === null)
      throw new CommandFailure(
        'No AI tool is chosen for the plan: set "defaultTool" in .pr-tree/settings.json, or "tool" in the preferences.',
        EXIT_CODE_NOT_USABLE,
      )
    const plan = isPlanKept
      ? readPlan(planFolder)
      : buildEmptyPlan(
          { key: story, title: options.title ?? story },
          { ...preferences, tool: /** @type {string} */ (tool) },
        )
    if (!isPlanKept) {
      writePlan(planFolder, plan)
      // What was said of the earlier plan no longer holds: its render, its summary, and
      // the briefs of the leaves no agent was started on.
      forgetPlanRender(planFolder)
      fs.rmSync(path.join(planFolder, PLAN_SUMMARY_FILE), { force: true })
      writeBriefs({
        mainCheckout,
        planFolder,
        settings,
        plan,
        briefFixed: readBriefFixed(mainCheckout),
        standingRules: preferences.standingRules,
      })
    }
    fs.writeFileSync(
      path.join(planFolder, "plan-brief.md"),
      buildPlanBrief({
        story: plan.story,
        specsSources,
        settings,
        planSettings: plan.settings,
        otherStories: listStoriesWithPlan(mainCheckout).filter(
          (otherStory) => otherStory !== story,
        ),
      }),
    )
    writePlanIndex(mainCheckout)
    print(
      [
        `The plan of ${story} has ${specsSources.length} source(s): ${specsSources.map((source) => source.file).join(", ")}.`,
        isPlanKept
          ? `plan.json is kept as it is, with its ${plan.leaves.length} leaf or leaves (--reset empties it).`
          : "plan.json is written with no leaf.",
        `Next: read ${path.join(planFolder, "plan-brief.md")} and the code the leaves will touch, fill ${locatePlanFile(planFolder)}, then run pr-tree plan render ${story}.`,
      ].join("\n"),
    )
  },
}

// @ts-check
// pr-tree snapshot <story>: writes the story's plan as a page the developer opens in a
// browser, without a server: one HTML file that holds what it draws. It shows the plan
// as it was last rendered.
import fs from "node:fs"
import path from "node:path"
import { hashPlan } from "../lib/approval.mjs"
import { readBrief } from "../lib/briefFiles.mjs"
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { buildPlanPageData } from "../lib/planPageData.mjs"
import { readPlanRender } from "../lib/planRender.mjs"
import { readSpecsSources } from "../lib/planSources.mjs"
import { buildStandalonePage } from "../lib/standalonePage.mjs"

/** @type {import("../cli.mjs").Command} */
export const snapshotCommand = {
  usage: "pr-tree snapshot <story>",
  argumentCount: 1,
  run([story], { currentFolder, print }) {
    const { settings, planFolder, plan } = openStoryPlan(currentFolder, story)
    const render = readPlanRender(planFolder)
    // The page shows the broken rules of the render: they must be those of the plan as
    // it is.
    if (render?.planHash !== hashPlan(plan))
      throw new CommandFailure(
        `plan.json ${render ? "changed since it was last rendered" : "was never rendered"}: run pr-tree plan render ${story} first, so that the page shows the plan as it is.`,
        EXIT_CODE_NOT_USABLE,
      )
    const pageFile = path.join(planFolder, "snapshot.html")
    fs.writeFileSync(
      pageFile,
      buildStandalonePage({
        projectLanguage: settings.language,
        pageData: buildPlanPageData({
          plan,
          settings,
          render,
          briefOfLeaf: Object.fromEntries(
            plan.leaves.map((leaf) => [
              leaf.id,
              readBrief(planFolder, leaf.id),
            ]),
          ),
          specsSources: readSpecsSources(planFolder),
        }),
      }),
    )
    print(
      `The plan of ${story} is drawn in ${pageFile}: open it in a browser. The page is not live: after a change of the plan, render it and run pr-tree snapshot ${story} again.`,
    )
  },
}

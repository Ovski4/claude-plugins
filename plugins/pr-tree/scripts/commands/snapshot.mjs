// @ts-check
// pr-tree snapshot <story>: writes the story's plan as a page the developer opens in a
// browser, without a server: one HTML file that holds what it draws. It shows the plan
// as it was last rendered.
import fs from "node:fs"
import path from "node:path"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { readPlanPageData } from "../lib/planPage.mjs"
import { buildStandalonePage } from "../lib/standalonePage.mjs"

/** @type {import("../cli.mjs").Command} */
export const snapshotCommand = {
  usage: "pr-tree snapshot <story>",
  argumentCount: 1,
  run([story], { currentFolder, print }) {
    const { settings, planFolder, plan } = openStoryPlan(currentFolder, story)
    const pageFile = path.join(planFolder, "snapshot.html")
    fs.writeFileSync(
      pageFile,
      buildStandalonePage({
        projectLanguage: settings.language,
        pageData: readPlanPageData({ story, planFolder, plan, settings }),
      }),
    )
    print(
      `The plan of ${story} is drawn in ${pageFile}: open it in a browser. The page is not live: after a change of the plan, render it and run pr-tree snapshot ${story} again.`,
    )
  },
}

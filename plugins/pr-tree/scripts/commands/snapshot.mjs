// @ts-check
// pr-tree snapshot <story>: writes the story's plan and its state as a page the developer
// opens in a browser, without a server: one HTML file that holds what it draws. It shows
// the plan as it was last rendered, and the state as it is when the command runs.
import fs from "node:fs"
import path from "node:path"
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { addFollowToPageData, readPlanPageData } from "../lib/planPage.mjs"
import { buildStandalonePage } from "../lib/standalonePage.mjs"

/** @type {import("../cli.mjs").Command} */
export const snapshotCommand = {
  usage: "pr-tree snapshot <story>",
  argumentCount: 1,
  run([story], { currentFolder, homeFolder, print }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    const planPageData = readPlanPageData({ story, planFolder, plan, settings })
    const pageFile = path.join(planFolder, "snapshot.html")
    fs.writeFileSync(
      pageFile,
      buildStandalonePage({
        projectLanguage: settings.language,
        pageData: addFollowToPageData({
          planPageData,
          settings,
          state: readStateOfPlan({
            mainCheckout,
            planFolder,
            plan,
            settings,
            homeFolder,
          }),
          token: null,
        }),
      }),
    )
    print(
      `The plan of ${story} is drawn in ${pageFile}: open it in a browser. The page is not live: after a change of the plan, render it and run pr-tree snapshot ${story} again.`,
    )
  },
}

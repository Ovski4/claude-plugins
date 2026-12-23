// @ts-check
// pr-tree pr-context: prints, for the leaf of the current worktree, the "where we are"
// block its agent pastes at the top of the pull request's description.
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"
import { locateLeafFolder } from "../lib/plan.mjs"
import { describePrContext } from "../lib/prContext.mjs"
import { readAcceptedReport } from "../lib/report.mjs"

/** @type {import("../cli.mjs").Command} */
export const prContextCommand = {
  usage: "pr-tree pr-context",
  argumentCount: 0,
  run(_, { currentFolder, homeFolder, print }) {
    const { mainCheckout, settings, planFolder, plan, leaf } =
      openCurrentLeaf(currentFolder)
    print(
      describePrContext({
        plan,
        leafId: leaf.id,
        state: readStateOfPlan({
          mainCheckout,
          planFolder,
          plan,
          settings,
          homeFolder,
        }),
        exportsOfLeaves: Object.fromEntries(
          leaf.needs.flatMap((neededId) => {
            const accepted = readAcceptedReport(
              locateLeafFolder(planFolder, neededId),
            )
            return accepted ? [[neededId, accepted.report.exports]] : []
          }),
        ),
        jiraBaseUrl: settings.jira?.baseUrl ?? null,
        language: settings.language,
      }),
    )
  },
}

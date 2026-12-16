// @ts-check
// pr-tree status <story> [--json]: prints what waits for the developer, then each target
// branch of the story's plan with its leaves, each leaf with its status, its checklist
// and where it departs from the plan; --json prints the computed state itself, the
// leaves under `groups`.
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { describeState } from "../lib/statusText.mjs"
import { listEnglishStepLabels } from "../lib/stepCatalog.mjs"

/** @type {import("../cli.mjs").Command} */
export const statusCommand = {
  usage: "pr-tree status <story> [--json]",
  argumentCount: 1,
  flags: ["json"],
  run([story], { currentFolder, homeFolder, print, flags }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    const state = readStateOfPlan({
      mainCheckout,
      planFolder,
      plan,
      settings,
      homeFolder,
    })
    print(
      flags.includes("json")
        ? JSON.stringify(state, null, 2)
        : describeState(state, listEnglishStepLabels(settings.steps)),
    )
  },
}

// @ts-check
// pr-tree status <story> [--json]: prints what waits for the developer, then each target
// branch of the story's plan with its leaves, each leaf with its status, its checklist
// and where it departs from the plan; --json prints the computed state itself, the
// leaves under `groups`.
import { computeState } from "../lib/computeState.mjs"
import { readFactsOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { describeState } from "../lib/statusText.mjs"
import { listEnglishStepLabels } from "../lib/stepCatalog.mjs"

/** @type {import("../cli.mjs").Command} */
export const statusCommand = {
  usage: "pr-tree status <story> [--json]",
  argumentCount: 1,
  flags: ["json"],
  run([story], { currentFolder, print, flags }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    const now = new Date().toISOString()
    const state = computeState({
      plan,
      settings,
      ...readFactsOfPlan({ mainCheckout, planFolder, plan, settings, now }),
      now,
    })
    print(
      flags.includes("json")
        ? JSON.stringify(state, null, 2)
        : describeState(state, listEnglishStepLabels(settings.steps)),
    )
  },
}

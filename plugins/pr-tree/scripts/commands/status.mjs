// @ts-check
// pr-tree status <story> [--json]: prints each leaf of the story's plan with its
// checklist; --json prints the computed state itself.
import { computeState } from "../lib/computeState.mjs"
import { readLaunches } from "../lib/launches.mjs"
import { readLeafFacts } from "../lib/leafFacts.mjs"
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
    const launches = readLaunches(planFolder)
    const state = computeState({
      plan,
      settings,
      factsOfLeaves: Object.fromEntries(
        plan.leaves.map((leaf) => [
          leaf.id,
          readLeafFacts(mainCheckout, planFolder, leaf.id, launches),
        ]),
      ),
      now: new Date().toISOString(),
    })
    print(
      flags.includes("json")
        ? JSON.stringify(state, null, 2)
        : describeState(state, listEnglishStepLabels(settings.steps)),
    )
  },
}

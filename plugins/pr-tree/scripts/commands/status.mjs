// @ts-check
// pr-tree status <story> [--json]: prints each leaf of the story's plan with its
// checklist; --json prints the computed state itself.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { computeState } from "../lib/computeState.mjs"
import { readLaunches } from "../lib/launches.mjs"
import { readLeafFacts } from "../lib/leafFacts.mjs"
import { findMainCheckout } from "../lib/mainCheckout.mjs"
import {
  listStoriesWithPlan,
  locatePlanFolder,
  readPlan,
} from "../lib/plan.mjs"
import { readSettings } from "../lib/settings.mjs"
import { describeState } from "../lib/statusText.mjs"
import { listEnglishStepLabels } from "../lib/stepCatalog.mjs"

/** @type {import("../cli.mjs").Command} */
export const statusCommand = {
  usage: "pr-tree status <story> [--json]",
  argumentCount: 1,
  flags: ["json"],
  run([story], { currentFolder, print, flags }) {
    const mainCheckout = findMainCheckout(currentFolder)
    const settings = readSettings(mainCheckout)
    const stories = listStoriesWithPlan(mainCheckout)
    // The story names a folder: only one that exists is taken.
    if (!stories.includes(story))
      throw new CommandFailure(
        `No plan for the story "${story}". Stories with a plan: ${stories.join(", ") || "none"}.`,
        EXIT_CODE_NOT_USABLE,
      )
    const planFolder = locatePlanFolder(mainCheckout, story)
    const plan = readPlan(planFolder)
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

// @ts-check
// pr-tree next <story>: prints what waits for the orchestrator on the story's plan, in
// the order to do it, each item with what to run. What it printed is what the
// orchestrator was shown: `pr-tree wait` ends on the items that come after it.
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { describeOrchestratorQueue } from "../lib/orchestratorQueue.mjs"
import { recordItemsShown } from "../lib/queueShown.mjs"

/** @type {import("../cli.mjs").Command} */
export const nextCommand = {
  usage: "pr-tree next <story>",
  argumentCount: 1,
  run([story], { currentFolder, homeFolder, print }) {
    const storyPlan = openStoryPlan(currentFolder, story)
    const { orchestratorQueue } = readStateOfPlan({ ...storyPlan, homeFolder })
    print(describeOrchestratorQueue(story, orchestratorQueue))
    recordItemsShown(storyPlan.planFolder, orchestratorQueue)
  },
}

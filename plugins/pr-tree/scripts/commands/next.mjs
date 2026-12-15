// @ts-check
// pr-tree next <story>: prints what waits for the orchestrator on the story's plan, in
// the order to do it, each item with what to run.
import { readStateOfPlan } from "../lib/factsOfPlan.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { describeOrchestratorQueue } from "../lib/orchestratorQueue.mjs"

/** @type {import("../cli.mjs").Command} */
export const nextCommand = {
  usage: "pr-tree next <story>",
  argumentCount: 1,
  run([story], { currentFolder, homeFolder, print }) {
    const { orchestratorQueue } = readStateOfPlan({
      ...openStoryPlan(currentFolder, story),
      homeFolder,
    })
    print(describeOrchestratorQueue(story, orchestratorQueue))
  },
}

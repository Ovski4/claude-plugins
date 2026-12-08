// @ts-check
// pr-tree decide <story> <leaf> "<the decision>": records what the developer decided for
// a leaf no agent was started on yet, without changing the plan: the leaf's brief
// carries it from then on.
import {
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import { readBriefFixed } from "../lib/briefFixed.mjs"
import { readPreferences } from "../lib/settings.mjs"
import { writeBriefs } from "../lib/briefFiles.mjs"
import { appendLaterDecision } from "../lib/laterDecisions.mjs"
import { readLaunches } from "../lib/launches.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"

/** @type {import("../cli.mjs").Command} */
export const decideCommand = {
  usage: 'pr-tree decide <story> <leaf> "<what the developer decided>"',
  argumentCount: 3,
  run([story, leafId, text], { currentFolder, homeFolder, print }) {
    const { mainCheckout, planFolder, plan, settings } = openStoryPlan(
      currentFolder,
      story,
    )
    failOnProblems(
      `Nothing is recorded for the leaf ${leafId} of ${story}`,
      keepProblems([
        !plan.leaves.some((leaf) => leaf.id === leafId) &&
          "the plan has no such leaf",
        text.trim() === "" && "the decision is empty",
        readLaunches(planFolder).some((launch) => launch.leaf === leafId) &&
          'the leaf is launched already, and its agent has its brief: give the decision to a follow-up (pr-tree launch <leaf> --story <story> --follow-up "<what to do>")',
      ]),
      EXIT_CODE_NOT_USABLE,
    )
    // Read first: a fixed text that is refused must not leave a decision no brief holds.
    const briefFixed = readBriefFixed(mainCheckout)
    appendLaterDecision(planFolder, {
      leaf: leafId,
      text: text.trim(),
      at: new Date().toISOString(),
    })
    writeBriefs({
      mainCheckout,
      planFolder,
      settings,
      plan,
      briefFixed,
      standingRules: readPreferences(mainCheckout, homeFolder, settings)
        .standingRules,
    })
    print(
      `Recorded for the leaf ${leafId}: its brief carries the decision, and the plan is unchanged.`,
    )
  },
}

// @ts-check
// pr-tree decide <story> <leaf> "<the decision>": records what the developer decided for
// a leaf, without changing the plan. The brief of a leaf no agent was started on carries
// it from then on; for a launched leaf, the brief of each follow-up launched after it.
import {
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import { readBriefFixed } from "../lib/briefFixed.mjs"
import { readStandingRules } from "../lib/settings.mjs"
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
      standingRules: readStandingRules(mainCheckout, homeFolder),
    })
    print(
      readLaunches(planFolder).some((launch) => launch.leaf === leafId)
        ? `Recorded for the leaf ${leafId}, which is launched already: the brief of each follow-up launched from now on carries the decision, and the plan is unchanged. An agent at work on the leaf does not have it.`
        : `Recorded for the leaf ${leafId}: its brief carries the decision, and the plan is unchanged.`,
    )
  },
}

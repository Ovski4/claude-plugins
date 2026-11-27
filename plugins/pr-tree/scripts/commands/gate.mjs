// @ts-check
// pr-tree gate: exits with 0 only when every step before the PR is done for the commit
// the worktree is on; otherwise lists what is missing. No PR without a passing gate.
import {
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { computeLeafState } from "../lib/computeState.mjs"
import { listStepsGateWaitsFor } from "../lib/gate.mjs"
import { hasModifiedTrackedFiles } from "../lib/gitFacts.mjs"
import { readLaunches } from "../lib/launches.mjs"
import { readLeafFacts } from "../lib/leafFacts.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"
import { listEnglishStepLabels } from "../lib/stepCatalog.mjs"

/** @type {import("../cli.mjs").Command} */
export const gateCommand = {
  usage: "pr-tree gate",
  argumentCount: 0,
  run(_, { currentFolder, print }) {
    const { settings, plan, leaf, planFolder, worktree } =
      openCurrentLeaf(currentFolder)
    const leafState = computeLeafState(
      leaf,
      readLeafFacts(
        worktree.root,
        planFolder,
        leaf.id,
        readLaunches(planFolder),
      ),
      plan.settings,
      settings,
    )
    failOnProblems(
      `The gate is closed for the leaf ${leaf.id}: do not open the PR`,
      [
        ...listStepsGateWaitsFor(
          leafState,
          listEnglishStepLabels(settings.steps),
        ),
        ...(hasModifiedTrackedFiles(worktree.root)
          ? [
              "A tracked file holds an edit that is not committed: the PR would not hold it. Commit it or discard it, then run pr-tree run checks again.",
            ]
          : []),
      ],
      EXIT_CODE_RULE_BROKEN,
    )
    print(
      `The gate is open for the leaf ${leaf.id} on ${worktree.head.slice(0, 9)}: every step before the PR is done. Open the draft PR.`,
    )
  },
}

// @ts-check
// pr-tree gate: exits with 0 only when every step before the PR is done for the commit
// the worktree is on; otherwise lists what is missing. No PR without a passing gate.
import {
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { computeLeafChecklist } from "../lib/computeState.mjs"
import { listCommitsNoReviewSaw } from "../lib/findings.mjs"
import { listWhatGateWaitsFor } from "../lib/gate.mjs"
import {
  hasModifiedTrackedFiles,
  listUntrackedFiles,
} from "../lib/gitFacts.mjs"
import { readLeafFolderFacts } from "../lib/leafFacts.mjs"
import { findLeafPlace } from "../lib/leafPlace.mjs"
import { openCurrentLeaf } from "../lib/mainCheckout.mjs"
import { listEnglishStepLabels } from "../lib/stepCatalog.mjs"
import {
  findTargetBranchOfEachLeaf,
  findTargetBranches,
} from "../lib/targetBranches.mjs"

/** @type {import("../cli.mjs").Command} */
export const gateCommand = {
  usage: "pr-tree gate",
  argumentCount: 0,
  run(_, { currentFolder, print }) {
    const { settings, plan, leaf, planFolder, launchesOfPlan, worktree, git } =
      openCurrentLeaf(currentFolder)
    // The gate comes before the pull request: GitHub is not asked.
    const leafFacts = {
      // The questions come with the report, after the gate.
      ...readLeafFolderFacts(planFolder, leaf.id, launchesOfPlan, []),
      git,
      pr: null,
    }
    const leafState = computeLeafChecklist(
      leaf,
      leafFacts,
      plan.settings,
      settings,
      findLeafPlace({
        leaf,
        plan,
        settings,
        targetOfLeaf: findTargetBranchOfEachLeaf(
          findTargetBranches(plan, settings),
        ),
        launchesOfPlan,
        mergedLeafIds: [],
        cancelledLeafIds: [],
      }),
    )
    failOnProblems(
      `The gate is closed for the leaf ${leaf.id}: do not open the PR`,
      listWhatGateWaitsFor(leafState, listEnglishStepLabels(settings.steps), {
        hasUncommittedEdit: hasModifiedTrackedFiles(worktree.root),
        commitsNoReviewSaw: listCommitsNoReviewSaw(
          git.commits,
          Object.values(leafFacts.findings).flatMap((accepted) =>
            accepted ? [accepted.findingsFile] : [],
          ),
        ),
      }),
      EXIT_CODE_RULE_BROKEN,
    )
    const untrackedFiles = listUntrackedFiles(worktree.root)
    print(
      `The gate is open for the leaf ${leaf.id} on ${worktree.head.slice(0, 9)}: every step before the PR is done. Open the draft PR.${
        untrackedFiles.length
          ? `\nGit does not track these files, so the PR will not hold them: ${untrackedFiles.join(", ")}. Commit those the leaf needs, then run pr-tree run checks and pr-tree gate again.`
          : ""
      }`,
    )
  },
}

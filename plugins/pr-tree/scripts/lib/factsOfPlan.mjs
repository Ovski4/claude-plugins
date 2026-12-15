// @ts-check
// Everything the scripts know of one plan, gathered once: what each leaf's folder holds,
// what Git says of its branch, what GitHub says of its pull request and of the feature
// branches', the developer's review comments waiting for the orchestrator, and the plan
// as it was approved.
import { readLeafCancellations } from "./cancelledLeaves.mjs"
import { readAgentsAtATime } from "./settings.mjs"
import { computeState } from "./computeState.mjs"
import fs from "node:fs"
import {
  fetchRemoteIfReachable,
  hasLocalBranch,
  hasRemoteBranch,
} from "./gitFacts.mjs"
import { readGithubFacts, readReviewThreads } from "./githubCache.mjs"
import { readInboxItems } from "./inbox.mjs"
import { readQuestions } from "./questions.mjs"
import {
  findBranchOfLaunchedLeaf,
  findLastLaunchOfLeaf,
  readLaunches,
} from "./launches.mjs"
import { readLeafFacts } from "./leafFacts.mjs"
import { readApprovedPlan, readPlanRender } from "./planRender.mjs"
import {
  findReviewCommentsToHandle,
  readReviewCommentWatch,
} from "./reviewComments.mjs"
import { findTargetBranches } from "./targetBranches.mjs"

/**
 * @typedef {object} FactsOfPlan
 * @property {import("./planRender.mjs").PlanRender | null} render the last render of the
 *   plan; null when it never was
 * @property {import("./plan.mjs").Plan | null} approvedPlan the plan as the developer
 *   last approved it; null when no approval kept it
 * @property {Record<string, import("./leafFacts.mjs").LeafFacts>} factsOfLeaves per leaf id
 * @property {Record<string, import("./integrationSteps.mjs").FeatureBranchFacts>} factsOfFeatureBranches
 *   per feature branch of the plan
 * @property {import("./githubCache.mjs").SourceHealth} githubHealth how far what the
 *   facts say of GitHub can be trusted
 * @property {import("./inbox.mjs").InboxItem[]} inboxItems the items of the plan's
 *   inbox the orchestrator has not acted on yet
 * @property {Record<string, import("./orchestratorQueueOfBranches.mjs").LeftInClone>} leftInCloneOfLeaves
 *   per leaf id
 * @property {import("./cancelledLeaves.mjs").LeafCancellation[]} leafCancellations the
 *   leaves the developer gave up, oldest first
 * @property {import("./reviewComments.mjs").ReviewCommentToHandle[]} reviewCommentsToHandle
 *   the developer's comments in the review threads of the leaves' open pull requests
 *   that the orchestrator has not handled
 */

/**
 * @param {object} input
 * @param {string} input.mainCheckout
 * @param {string} input.planFolder
 * @param {Record<string, import("./leafFacts.mjs").LeafFacts>} input.factsOfLeaves per
 *   leaf id
 * @param {number} input.pollSeconds the settings' `github.reviewCommentPollSeconds`
 * @param {string} input.now ISO 8601 in UTC
 * @returns {import("./reviewComments.mjs").ReviewCommentToHandle[]}
 */
function readReviewCommentsToHandle({
  mainCheckout,
  planFolder,
  factsOfLeaves,
  pollSeconds,
  now,
}) {
  const openPullRequests = Object.entries(factsOfLeaves).flatMap(
    ([leaf, { pr }]) =>
      pr?.state === "open" ? [{ leaf, number: pr.number }] : [],
  )
  // A plan without an open pull request starts no watch: its first one is watched from
  // when it is read.
  if (openPullRequests.length === 0) return []
  const watch = readReviewCommentWatch(planFolder, now)
  const threadsOfPr = readReviewThreads({
    mainCheckout,
    planFolder,
    numbers: openPullRequests.map(({ number }) => number),
    pollSeconds,
    now,
  })
  return findReviewCommentsToHandle({
    pullRequests: openPullRequests
      .filter(({ number }) => String(number) in threadsOfPr)
      .map(({ leaf, number }) => ({
        leaf,
        number,
        ...threadsOfPr[String(number)],
      })),
    watch,
  })
}

/**
 * @param {string} mainCheckout
 * @param {{ worktree: string, branch: string }} launch the last launch of a leaf
 * @returns {import("./orchestratorQueueOfBranches.mjs").LeftInClone}
 */
export const readLeftInClone = (mainCheckout, { worktree, branch }) => ({
  hasWorktree: fs.existsSync(worktree),
  hasLocalBranch: hasLocalBranch(mainCheckout, branch),
})

/**
 * @param {object} input
 * @param {string} input.mainCheckout
 * @param {string} input.planFolder
 * @param {import("./plan.mjs").Plan} input.plan
 * @param {import("./settings.mjs").Settings} input.settings
 * @param {string} input.now ISO 8601 in UTC
 * @returns {FactsOfPlan}
 */
export function readFactsOfPlan({
  mainCheckout,
  planFolder,
  plan,
  settings,
  now,
}) {
  const launches = readLaunches(planFolder)
  const questions = readQuestions(planFolder)
  /** @param {string} leafId */
  const findBranchOfLeaf = (leafId) =>
    findBranchOfLaunchedLeaf(launches, leafId)
  const featureBranches = findTargetBranches(plan, settings).filter(
    (targetBranch) => targetBranch.reason !== "main",
  )
  // GitHub is asked about the branch each launched leaf is on, its last launch's, and
  // about the feature branches that have a launched leaf: the others have nothing yet.
  const branchesToAskAbout = [
    ...plan.leaves.flatMap((leaf) => findBranchOfLeaf(leaf.id) ?? []),
    ...featureBranches
      .filter(({ leafIds }) => leafIds.some(findBranchOfLeaf))
      .map(({ branch }) => branch),
  ]
  const { prOfBranch, health } = readGithubFacts({
    mainCheckout,
    planFolder,
    branches: branchesToAskAbout,
    pollSeconds: settings.github.pollSeconds,
    now,
  })
  // The remote's branches are read again with each poll of GitHub, before Git is read.
  if (health.readAt === now) fetchRemoteIfReachable(mainCheckout)
  const factsOfLeaves = Object.fromEntries(
    plan.leaves.map((leaf) => [
      leaf.id,
      readLeafFacts(
        mainCheckout,
        planFolder,
        leaf.id,
        launches,
        questions,
        prOfBranch,
      ),
    ]),
  )
  return {
    approvedPlan: readApprovedPlan(planFolder),
    render: readPlanRender(planFolder),
    factsOfLeaves,
    factsOfFeatureBranches: Object.fromEntries(
      featureBranches.map(({ branch }) => [
        branch,
        {
          isPushed: hasRemoteBranch(mainCheckout, branch),
          pr: prOfBranch[branch] ?? null,
        },
      ]),
    ),
    githubHealth: health,
    inboxItems: readInboxItems(planFolder).filter(
      (item) => item.consumedAt === undefined,
    ),
    leftInCloneOfLeaves: Object.fromEntries(
      plan.leaves.map((leaf) => {
        const lastLaunch = findLastLaunchOfLeaf(launches, leaf.id)
        // Only a merged leaf is to clean up: the others are not looked at.
        return [
          leaf.id,
          lastLaunch && prOfBranch[lastLaunch.branch]?.state === "merged"
            ? readLeftInClone(mainCheckout, lastLaunch)
            : { hasWorktree: false, hasLocalBranch: false },
        ]
      }),
    ),
    leafCancellations: readLeafCancellations(planFolder),
    reviewCommentsToHandle: readReviewCommentsToHandle({
      mainCheckout,
      planFolder,
      factsOfLeaves,
      pollSeconds: settings.github.reviewCommentPollSeconds,
      now,
    }),
  }
}

/**
 * The state of a plan as it is now: its facts read, then its state computed from them.
 * @param {object} input
 * @param {string} input.mainCheckout
 * @param {string} input.planFolder
 * @param {import("./plan.mjs").Plan} input.plan
 * @param {import("./settings.mjs").Settings} input.settings
 * @param {string} input.homeFolder the developer's home folder, where their own
 *   preferences are
 * @returns {import("./computeState.mjs").State}
 */
export function readStateOfPlan({
  mainCheckout,
  planFolder,
  plan,
  settings,
  homeFolder,
}) {
  const now = new Date().toISOString()
  return computeState({
    plan,
    settings,
    ...readFactsOfPlan({ mainCheckout, planFolder, plan, settings, now }),
    agentsAtATime: readAgentsAtATime(mainCheckout, homeFolder),
    now,
  })
}

/**
 * @param {Parameters<typeof readStateOfPlan>[0]} planToRead
 * @returns {() => import("./computeState.mjs").State} reads the state of the plan when
 *   called, for what needs it only in some cases
 */
export const buildStateReader = (planToRead) => () =>
  readStateOfPlan(planToRead)

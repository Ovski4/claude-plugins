// @ts-check
// Rendering a plan: checking it against the rules with what the repo and the plan folder
// say, and keeping the result for what reads it next: the page, the approval, the next
// render. The plan as it was approved is kept here too: it is what tells what a launched
// leaf promised.
import fs from "node:fs"
import path from "node:path"
import { hashPlan } from "./approval.mjs"
import {
  listPathsAtCommit,
  readCommitPlansAreBuiltOn,
  tryGit,
} from "./gitFacts.mjs"
import { readKeptPullRequests } from "./githubCache.mjs"
import { readJsonFileIfThere, writeJsonFile } from "./jsonFiles.mjs"
import { readLeafCancellations } from "./cancelledLeaves.mjs"
import { readLaunches } from "./launches.mjs"
import { listPlanProblems, listPlanWarnings } from "./planRules.mjs"
import { readSpecsSources } from "./planSources.mjs"
import { listStepsWithPrompt } from "./settings.mjs"
import { findTargetBranches } from "./targetBranches.mjs"

const RENDER_FILE = "render.json"
const APPROVED_PLAN_FILE = "plan-approved.json"

/**
 * @typedef {object} PlanRender what the last render of a plan found
 * @property {string} at ISO 8601 in UTC
 * @property {string} planHash the hash of the plan that was rendered: tells whether the
 *   plan changed since
 * @property {import("./planRules.mjs").PlanProblem[]} problems the rules the plan breaks
 * @property {import("./planRules.mjs").PlanProblem[]} warnings
 * @property {import("./plan.mjs").Leaf[]} leavesDecidedByDeveloper the leaves the
 *   developer corrected, as they decided them: what a model may not change afterwards
 */

/**
 * @param {string} planFolder
 * @returns {PlanRender | null} null for a plan that was never rendered
 */
export const readPlanRender = (planFolder) =>
  readJsonFileIfThere(path.join(planFolder, RENDER_FILE))

/**
 * @param {string} planFolder
 * @returns {import("./plan.mjs").Plan | null} the plan as the developer last approved
 *   it; null for a plan that was never approved by `plan approve`
 */
export const readApprovedPlan = (planFolder) =>
  readJsonFileIfThere(path.join(planFolder, APPROVED_PLAN_FILE))

/**
 * Keeps the plan as it is approved: what tells, later, what a launched leaf promised
 * and what changed since.
 * @param {string} planFolder
 * @param {import("./plan.mjs").Plan} plan
 */
export const keepApprovedPlan = (planFolder, plan) =>
  writeJsonFile(path.join(planFolder, APPROVED_PLAN_FILE), plan)

/**
 * Checks the plan and keeps what was found.
 * @param {object} facts
 * @param {string} facts.mainCheckout
 * @param {string} facts.planFolder
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {import("./plan.mjs").Plan} facts.plan
 * @param {string[]} facts.correctedLeafIds the leaves the developer corrected again
 *   since the last render: what they decided before no longer holds them
 * @param {string} facts.now ISO 8601 in UTC
 * @returns {PlanRender}
 */
export function renderPlan({
  mainCheckout,
  planFolder,
  settings,
  plan,
  correctedLeafIds,
  now,
}) {
  const pathsInRepo = listPathsAtCommit(
    mainCheckout,
    readCommitPlansAreBuiltOn(mainCheckout, settings.mainBranch),
  )
  // A leaf added once others are merged modifies what they created: those files are on
  // the branch the pull requests target, not yet on the main branch.
  const pathsOnTargetBranches = findTargetBranches(plan, settings).map(
    ({ branch }) =>
      listPathsAtCommit(
        mainCheckout,
        tryGit(
          mainCheckout,
          "rev-parse",
          "--verify",
          "--quiet",
          `origin/${branch}^{commit}`,
        ),
      ),
  )
  const launches = readLaunches(planFolder)
  const launchedLeafIds = launches.map((launch) => launch.leaf)
  const keptPullRequests = readKeptPullRequests(planFolder)
  const decidedBefore = (
    readPlanRender(planFolder)?.leavesDecidedByDeveloper ?? []
  ).filter((leaf) => !correctedLeafIds.includes(leaf.id))
  /** @type {import("./planRules.mjs").PlanFacts} */
  const planFacts = {
    settings,
    stepsWithPrompt: listStepsWithPrompt(mainCheckout),
    specsSources: readSpecsSources(planFolder).map((source) => ({
      file: source.file,
      sections: source.components.map((component) => component.name),
    })),
    // TODO: the tickets of the story are not read from Jira yet: any ticket is taken.
    knownTickets: null,
    isPathInRepo: (pathFromRoot) =>
      pathsInRepo.has(pathFromRoot) ||
      pathsOnTargetBranches.some((paths) => paths.has(pathFromRoot)),
    mergedLeafIds: launches
      .filter((launch) => keptPullRequests[launch.branch]?.state === "merged")
      .map((launch) => launch.leaf),
    cancelledLeafIds: readLeafCancellations(planFolder).map(
      (cancellation) => cancellation.leaf,
    ),
    leavesDecidedByDeveloper: decidedBefore,
    launchedLeaves: (readApprovedPlan(planFolder)?.leaves ?? []).filter(
      (leaf) => launchedLeafIds.includes(leaf.id),
    ),
  }
  const problems = listPlanProblems(plan, planFacts)
  // What the developer decided is kept as they decided it: a leaf a model changed since
  // (rule K1) keeps its earlier entry, so that the next render still sees the change.
  const idsOfLeavesChangedByModel = problems
    .filter((problem) => problem.rule === "K1")
    .flatMap((problem) => problem.leafIds)
  /** @type {PlanRender} */
  const render = {
    at: now,
    planHash: hashPlan(plan),
    problems,
    warnings: listPlanWarnings(plan, planFacts),
    leavesDecidedByDeveloper: [
      ...decidedBefore.filter((leaf) =>
        idsOfLeavesChangedByModel.includes(leaf.id),
      ),
      ...plan.leaves.filter(
        (leaf) =>
          leaf.decidedBy === "developer" &&
          !idsOfLeavesChangedByModel.includes(leaf.id),
      ),
    ],
  }
  writeJsonFile(path.join(planFolder, RENDER_FILE), render)
  return render
}

/**
 * Forgets what the last render found: for a plan that starts again from no leaf.
 * @param {string} planFolder
 */
export const forgetPlanRender = (planFolder) =>
  fs.rmSync(path.join(planFolder, RENDER_FILE), { force: true })

// @ts-check
// Rendering a plan: checking it against the rules with what the repo and the plan folder
// say, keeping the result for what reads it next (the page, the approval), and writing
// the brief of each leaf, so that the developer reads them before approving.
import fs from "node:fs"
import path from "node:path"
import { hashPlan } from "./approval.mjs"
import { buildBrief } from "./brief.mjs"
import { readBriefFixed } from "./briefFixed.mjs"
import { readRepoAtHead } from "./gitFacts.mjs"
import { readLaunches } from "./launches.mjs"
import { listPlanProblems, listPlanWarnings } from "./planRules.mjs"
import { readSpecsSources } from "./planSources.mjs"

const RENDER_FILE = "render.json"
const APPROVED_PLAN_FILE = "plan-approved.json"
const BRIEFS_FOLDER = "briefs"
const PROMPTS_FOLDER = ".pr-tree/prompts"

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
 * @param {string} file
 * @returns {any} what the JSON file holds; null when there is no such file
 */
const readJsonFileIfThere = (file) =>
  fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null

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
  fs.writeFileSync(
    path.join(planFolder, APPROVED_PLAN_FILE),
    `${JSON.stringify(plan, null, 2)}\n`,
  )

/**
 * @param {string} planFolder
 * @param {string} leafId
 * @returns {string} where the brief of a leaf is written
 */
export const locateBrief = (planFolder, leafId) =>
  path.join(planFolder, BRIEFS_FOLDER, `${leafId}.md`)

/**
 * Writes the brief of each leaf no agent was started on. The brief of a launched leaf is
 * what its agent received: it is left as it is.
 * @param {object} facts
 * @param {string} facts.mainCheckout
 * @param {string} facts.planFolder
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {import("./plan.mjs").Plan} facts.plan
 * @returns {string[]} the ids of the leaves whose brief was written
 */
export function writeBriefs({ mainCheckout, planFolder, settings, plan }) {
  const launchedLeafIds = readLaunches(planFolder).map((launch) => launch.leaf)
  const briefFixed = readBriefFixed(mainCheckout)
  const leavesToBrief = plan.leaves.filter(
    (leaf) => !launchedLeafIds.includes(leaf.id),
  )
  fs.mkdirSync(path.join(planFolder, BRIEFS_FOLDER), { recursive: true })
  for (const leaf of leavesToBrief)
    fs.writeFileSync(
      locateBrief(planFolder, leaf.id),
      buildBrief({ plan, leaf, settings, mainCheckout, briefFixed }),
    )
  return leavesToBrief.map((leaf) => leaf.id)
}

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
  const promptsFolder = path.join(mainCheckout, PROMPTS_FOLDER)
  const pathsInRepo = readRepoAtHead(mainCheckout).paths
  const launchedLeafIds = readLaunches(planFolder).map((launch) => launch.leaf)
  const decidedBefore = (
    readPlanRender(planFolder)?.leavesDecidedByDeveloper ?? []
  ).filter((leaf) => !correctedLeafIds.includes(leaf.id))
  /** @type {import("./planRules.mjs").PlanFacts} */
  const planFacts = {
    settings,
    stepsWithPrompt: fs.existsSync(promptsFolder)
      ? fs
          .readdirSync(promptsFolder)
          .filter((file) => file.endsWith(".md"))
          .map((file) => path.basename(file, ".md"))
      : [],
    specsSources: readSpecsSources(planFolder).map((source) => ({
      file: source.file,
      sections: source.components.map((component) => component.name),
    })),
    // TODO: the tickets of the story are not read from Jira yet: any ticket is taken.
    knownTickets: null,
    isPathInRepo: (pathFromRoot) => pathsInRepo.has(pathFromRoot),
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
  fs.writeFileSync(
    path.join(planFolder, RENDER_FILE),
    `${JSON.stringify(render, null, 2)}\n`,
  )
  return render
}

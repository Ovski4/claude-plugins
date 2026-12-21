// @ts-check
// The briefs of a plan as files: one per leaf, in the plan folder, written from the plan
// so that the developer reads them before approving.
import fs from "node:fs"
import path from "node:path"
import { hashJsonValue } from "./approval.mjs"
import { buildBrief } from "./brief.mjs"
import { listLaterDecisionsOfLeaf } from "./laterDecisions.mjs"
import { readJsonFileIfThere, writeJsonFile } from "./jsonFiles.mjs"
import { readLaunches } from "./launches.mjs"
import { locateLeafFolder } from "./plan.mjs"
import { readApprovedPlan } from "./planRender.mjs"

const BRIEFS_FOLDER = "briefs"
// Per leaf id, the hash of its brief as pr-tree wrote it: what tells a brief edited by
// hand since, which no rule checked.
const BRIEF_HASHES_FILE = "brief-hashes.json"

/**
 * @param {string} planFolder
 * @param {Record<string, string>} briefOfLeaf per leaf id, its brief file as it is
 * @returns {string[]} of these leaves, those whose brief differs from the one pr-tree
 *   wrote. A leaf without a kept hash is never listed, nor is a launched leaf: its
 *   brief is what its agent received, which no render writes again.
 */
export function listLeavesWithEditedBrief(planFolder, briefOfLeaf) {
  /** @type {Record<string, string>} */
  const hashOfLeaf =
    readJsonFileIfThere(path.join(planFolder, BRIEF_HASHES_FILE)) ?? {}
  const launchedLeafIds = readLaunches(planFolder).map((launch) => launch.leaf)
  return Object.keys(briefOfLeaf).filter(
    (leafId) =>
      leafId in hashOfLeaf &&
      !launchedLeafIds.includes(leafId) &&
      hashOfLeaf[leafId] !== hashJsonValue(briefOfLeaf[leafId]),
  )
}

/**
 * @param {string} planFolder
 * @returns {string} the folder that holds the brief of each leaf
 */
export const locateBriefsFolder = (planFolder) =>
  path.join(planFolder, BRIEFS_FOLDER)

/**
 * @param {string} planFolder
 * @param {string} leafId
 * @returns {string} the file of the brief the leaf's first agent receives
 */
export const locateBriefFile = (planFolder, leafId) =>
  path.join(locateBriefsFolder(planFolder), `${leafId}.md`)

/**
 * @param {string} planFolder
 * @param {string} leafId
 * @param {number} launchIndex the place of the launch among the leaf's launches, from 0
 * @param {"follow-up" | "replacement"} briefKind `follow-up`: the brief of an agent
 *   that takes up a leaf whose agent finished. `replacement`: the brief of an agent
 *   that goes on with the work of an agent that stopped before it finished
 * @returns {string} the file of the brief written for that launch
 */
export const locateBriefOfLaterLaunch = (
  planFolder,
  leafId,
  launchIndex,
  briefKind,
) =>
  path.join(
    locateLeafFolder(planFolder, leafId),
    `${briefKind}-${launchIndex}.md`,
  )

/**
 * @param {string} planFolder
 * @param {string} leafId
 * @param {import("./launches.mjs").Launch[]} launchesOfLeaf the leaf's launches,
 *   oldest first, at least one
 * @returns {string} the file of the brief that holds the work of the leaf's last
 *   launch: the brief its agent received, or, when that agent replaced one that stopped
 *   before it finished, the brief the stopped agent's work came from
 */
export function locateBriefOfWorkOfLastLaunch(
  planFolder,
  leafId,
  launchesOfLeaf,
) {
  let launchIndex = launchesOfLeaf.length - 1
  while (launchesOfLeaf[launchIndex].replacesLaunchAt !== undefined)
    launchIndex -= 1
  return launchIndex === 0
    ? locateBriefFile(planFolder, leafId)
    : locateBriefOfLaterLaunch(planFolder, leafId, launchIndex, "follow-up")
}

/**
 * @param {string} planFolder
 * @param {string} leafId
 * @returns {string} the brief of a leaf as written; "" when it was never written
 */
export function readBrief(planFolder, leafId) {
  const briefFile = locateBriefFile(planFolder, leafId)
  return fs.existsSync(briefFile) ? fs.readFileSync(briefFile, "utf8") : ""
}

/**
 * Writes the brief of each leaf no agent was started on. The brief of a launched leaf is
 * what its agent received: it is left as it is.
 * @param {object} facts
 * @param {string} facts.mainCheckout
 * @param {string} facts.planFolder
 * @param {import("./settings.mjs").Settings} facts.settings
 * @param {import("./plan.mjs").Plan} facts.plan
 * @param {string} facts.briefFixed the fixed text of the briefs, with its slots
 * @param {string[]} facts.standingRules the developer's standing rules
 * @returns {string[]} the ids of the leaves whose brief was written
 */
export function writeBriefs({
  mainCheckout,
  planFolder,
  settings,
  plan,
  briefFixed,
  standingRules,
}) {
  const launchedLeafIds = readLaunches(planFolder).map((launch) => launch.leaf)
  const leavesToBrief = plan.leaves.filter(
    (leaf) => !launchedLeafIds.includes(leaf.id),
  )
  const briefsFolder = locateBriefsFolder(planFolder)
  fs.mkdirSync(briefsFolder, { recursive: true })
  // The brief of a leaf that left the plan would tell an agent to write it.
  const briefNamesToKeep = [
    ...plan.leaves.map((leaf) => leaf.id),
    ...launchedLeafIds,
  ]
  for (const briefFile of fs.readdirSync(briefsFolder))
    if (!briefNamesToKeep.includes(path.basename(briefFile, ".md")))
      fs.rmSync(path.join(briefsFolder, briefFile))
  const approvedPlan = readApprovedPlan(planFolder)
  const hashOfBriefedLeaf = Object.fromEntries(
    leavesToBrief.map((leaf) => {
      const brief = buildBrief({
        plan,
        leaf,
        settings,
        mainCheckout,
        briefFixed,
        approvedPlan,
        standingRules,
        laterDecisions: listLaterDecisionsOfLeaf(planFolder, leaf.id),
      })
      fs.writeFileSync(path.join(briefsFolder, `${leaf.id}.md`), brief)
      return [leaf.id, hashJsonValue(brief)]
    }),
  )
  writeJsonFile(path.join(planFolder, BRIEF_HASHES_FILE), hashOfBriefedLeaf)
  return leavesToBrief.map((leaf) => leaf.id)
}

// @ts-check
// The briefs of a plan as files: one per leaf, in the plan folder, written from the plan
// so that the developer reads them before approving.
import fs from "node:fs"
import path from "node:path"
import { hashJsonValue } from "./approval.mjs"
import { buildBrief } from "./brief.mjs"
import { readJsonFileIfThere, writeJsonFile } from "./jsonFiles.mjs"
import { readLaunches } from "./launches.mjs"

const BRIEFS_FOLDER = "briefs"
// Per leaf id, the hash of its brief as pr-tree wrote it: what tells a brief edited by
// hand since, which no rule checked.
const BRIEF_HASHES_FILE = "brief-hashes.json"

/**
 * @param {string} planFolder
 * @param {string[]} leafIds
 * @returns {string[]} of these leaves, those whose brief file differs from the brief
 *   pr-tree last wrote. A brief written before the hashes were kept is not told apart.
 */
export function listLeavesWithEditedBrief(planFolder, leafIds) {
  /** @type {Record<string, string>} */
  const hashOfLeaf =
    readJsonFileIfThere(path.join(planFolder, BRIEF_HASHES_FILE)) ?? {}
  return leafIds.filter(
    (leafId) =>
      leafId in hashOfLeaf &&
      hashOfLeaf[leafId] !== hashJsonValue(readBrief(planFolder, leafId)),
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
 * @returns {string} the brief of a leaf as written; "" when it was never written
 */
export function readBrief(planFolder, leafId) {
  const briefFile = path.join(locateBriefsFolder(planFolder), `${leafId}.md`)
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
 * @returns {string[]} the ids of the leaves whose brief was written
 */
export function writeBriefs({
  mainCheckout,
  planFolder,
  settings,
  plan,
  briefFixed,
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
  const hashesFile = path.join(planFolder, BRIEF_HASHES_FILE)
  /** @type {Record<string, string>} */
  const hashOfLaunchedLeaf = Object.fromEntries(
    Object.entries(readJsonFileIfThere(hashesFile) ?? {}).filter(([leafId]) =>
      launchedLeafIds.includes(leafId),
    ),
  )
  const hashOfBriefedLeaf = Object.fromEntries(
    leavesToBrief.map((leaf) => {
      const brief = buildBrief({
        plan,
        leaf,
        settings,
        mainCheckout,
        briefFixed,
      })
      fs.writeFileSync(path.join(briefsFolder, `${leaf.id}.md`), brief)
      return [leaf.id, hashJsonValue(brief)]
    }),
  )
  writeJsonFile(hashesFile, { ...hashOfLaunchedLeaf, ...hashOfBriefedLeaf })
  return leavesToBrief.map((leaf) => leaf.id)
}

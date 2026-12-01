// @ts-check
// The briefs of a plan as files: one per leaf, in the plan folder, written from the plan
// so that the developer reads them before approving.
import fs from "node:fs"
import path from "node:path"
import { buildBrief } from "./brief.mjs"
import { readLaunches } from "./launches.mjs"

const BRIEFS_FOLDER = "briefs"

/**
 * @param {string} planFolder
 * @returns {string} the folder that holds the brief of each leaf
 */
export const locateBriefsFolder = (planFolder) =>
  path.join(planFolder, BRIEFS_FOLDER)

/**
 * @param {string} planFolder
 * @param {string} leafId
 * @returns {string | null} the brief of a leaf as written; null when it was never written
 */
export function readBrief(planFolder, leafId) {
  const briefFile = path.join(locateBriefsFolder(planFolder), `${leafId}.md`)
  return fs.existsSync(briefFile) ? fs.readFileSync(briefFile, "utf8") : null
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
  for (const leaf of leavesToBrief)
    fs.writeFileSync(
      path.join(briefsFolder, `${leaf.id}.md`),
      buildBrief({ plan, leaf, settings, mainCheckout, briefFixed }),
    )
  return leavesToBrief.map((leaf) => leaf.id)
}

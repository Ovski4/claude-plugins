// @ts-check
// Everything the scripts know of one leaf, read once: what its folder holds and what Git
// says of its branch. The rules of the steps take these facts and read nothing themselves.
import { readBeforeCaptures } from "./captures.mjs"
import { readAcceptedFindings } from "./findings.mjs"
import { readLeafGitFacts } from "./gitFacts.mjs"
import { locateLeafFolder } from "./plan.mjs"
import { readAcceptedReport } from "./report.mjs"
import { readRuns } from "./runs.mjs"

/**
 * @typedef {object} LeafFacts
 * @property {import("./launches.mjs").Launch[]} launches the launches of this leaf,
 *   oldest first; [] for a leaf no agent was started on
 * @property {import("./runs.mjs").Run[]} runs
 * @property {import("./captures.mjs").BeforeCaptures | null} beforeCaptures
 * @property {Record<import("./findings.mjs").FindingsStep, import("./findings.mjs").AcceptedFindings | null>} findings
 * @property {ReturnType<typeof readAcceptedReport>} report
 * @property {import("./gitFacts.mjs").LeafGitFacts | null} git null for a leaf that was
 *   never launched, or whose branch or base is gone
 */

/**
 * @param {string} repoFolder the main checkout or a worktree
 * @param {string} planFolder
 * @param {string} leafId
 * @param {import("./launches.mjs").Launch[]} launchesOfPlan
 * @returns {LeafFacts}
 */
export function readLeafFacts(repoFolder, planFolder, leafId, launchesOfPlan) {
  const leafFolder = locateLeafFolder(planFolder, leafId)
  const launches = launchesOfPlan.filter((launch) => launch.leaf === leafId)
  const lastLaunch = launches.at(-1)
  return {
    launches,
    runs: readRuns(leafFolder),
    beforeCaptures: readBeforeCaptures(leafFolder),
    findings: {
      simplify: readAcceptedFindings(leafFolder, "simplify"),
      review: readAcceptedFindings(leafFolder, "review"),
    },
    report: readAcceptedReport(leafFolder),
    git: lastLaunch
      ? readLeafGitFacts(repoFolder, lastLaunch.branch, lastLaunch.base)
      : null,
  }
}

// @ts-check
// Everything the scripts know of one leaf, read once: what its folder holds and what Git
// says of its branch. The rules of the steps take these facts and read nothing themselves.
import { readBeforeCaptures } from "./captures.mjs"
import { readAcceptedFindings } from "./findings.mjs"
import { readLeafGitFacts } from "./gitFacts.mjs"
import { readDeclaredMovedLines } from "./movedLines.mjs"
import { locateLeafFolder } from "./plan.mjs"
import { readAcceptedCheck } from "./orchestratorCheck.mjs"
import { readAcceptedReport } from "./report.mjs"
import { readRuns } from "./runs.mjs"
import { readSizeAcceptance } from "./sizeAcceptance.mjs"

/**
 * @typedef {object} LeafFacts
 * @property {import("./launches.mjs").Launch[]} launches the launches of this leaf,
 *   oldest first; [] for a leaf no agent was started on
 * @property {import("./runs.mjs").Run[]} runs
 * @property {import("./captures.mjs").BeforeCaptures | null} beforeCaptures
 * @property {Record<import("./findings.mjs").FindingsStep, import("./findings.mjs").AcceptedFindings | null>} findings
 * @property {ReturnType<typeof readAcceptedReport>} report
 * @property {import("./questions.mjs").Question[]} questions what its reports asked the
 *   developer, oldest first
 * @property {ReturnType<typeof readAcceptedCheck>} check the orchestrator's check
 * @property {number} declaredMovedLines the lines the agent declared as only moved; 0
 *   when it declared none
 * @property {import("./sizeAcceptance.mjs").SizeAcceptance | null} sizeAcceptance the
 *   developer's acceptance of a size over the limit; null when they gave none
 * @property {import("./gitFacts.mjs").LeafGitFacts | null} git null for a leaf that was
 *   never launched, or whose branch or base is gone
 * @property {import("./githubFacts.mjs").PrFacts | null} pr the pull request of the
 *   branch of the leaf's last launch, as GitHub last said; null without one, and when
 *   GitHub was not asked
 */

/**
 * What the leaf's folder holds, and its launches.
 * @param {string} planFolder
 * @param {string} leafId
 * @param {import("./launches.mjs").Launch[]} launchesOfPlan
 * @param {import("./questions.mjs").Question[]} questionsOfPlan
 * @returns {Omit<LeafFacts, "git" | "pr">}
 */
export function readLeafFolderFacts(
  planFolder,
  leafId,
  launchesOfPlan,
  questionsOfPlan,
) {
  const leafFolder = locateLeafFolder(planFolder, leafId)
  return {
    launches: launchesOfPlan.filter((launch) => launch.leaf === leafId),
    runs: readRuns(leafFolder),
    beforeCaptures: readBeforeCaptures(leafFolder),
    findings: {
      simplify: readAcceptedFindings(leafFolder, "simplify"),
      review: readAcceptedFindings(leafFolder, "review"),
    },
    report: readAcceptedReport(leafFolder),
    questions: questionsOfPlan.filter((question) => question.leaf === leafId),
    check: readAcceptedCheck(leafFolder),
    declaredMovedLines: readDeclaredMovedLines(leafFolder),
    sizeAcceptance: readSizeAcceptance(leafFolder),
  }
}

/**
 * @param {string} repoFolder the main checkout or a worktree
 * @param {string} planFolder
 * @param {string} leafId
 * @param {import("./launches.mjs").Launch[]} launchesOfPlan
 * @param {import("./questions.mjs").Question[]} questionsOfPlan
 * @param {Record<string, import("./githubFacts.mjs").PrFacts | null>} prOfBranch the
 *   pull requests GitHub gave, per head branch; a branch missing there has none
 * @returns {LeafFacts} the folder's facts, and what Git and GitHub say of the branch of
 *   the leaf's last launch
 */
export function readLeafFacts(
  repoFolder,
  planFolder,
  leafId,
  launchesOfPlan,
  questionsOfPlan,
  prOfBranch,
) {
  const folderFacts = readLeafFolderFacts(
    planFolder,
    leafId,
    launchesOfPlan,
    questionsOfPlan,
  )
  const lastLaunch = folderFacts.launches.at(-1)
  return {
    ...folderFacts,
    // A branch pushed from another clone, or deleted here, is read from the remote.
    git: lastLaunch
      ? (readLeafGitFacts(repoFolder, lastLaunch.branch, lastLaunch.base) ??
        readLeafGitFacts(
          repoFolder,
          `origin/${lastLaunch.branch}`,
          lastLaunch.base,
        ))
      : null,
    pr: (lastLaunch && prOfBranch[lastLaunch.branch]) ?? null,
  }
}

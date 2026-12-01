// @ts-check
// Everything the scripts know of the leaves of one plan, gathered once: what each leaf's
// folder holds, what Git says of its branch, and what GitHub says of its pull request.
import { readGithubFacts } from "./githubCache.mjs"
import { readLaunches } from "./launches.mjs"
import { readLeafFacts } from "./leafFacts.mjs"

/**
 * @param {object} input
 * @param {string} input.mainCheckout
 * @param {string} input.planFolder
 * @param {import("./plan.mjs").Plan} input.plan
 * @param {import("./settings.mjs").Settings} input.settings
 * @param {string} input.now ISO 8601 in UTC
 * @returns {{ factsOfLeaves: Record<string, import("./leafFacts.mjs").LeafFacts>, githubHealth: import("./githubCache.mjs").SourceHealth }}
 *   the facts per leaf id, and how far what they say of GitHub can be trusted
 */
export function readFactsOfPlan({
  mainCheckout,
  planFolder,
  plan,
  settings,
  now,
}) {
  const launches = readLaunches(planFolder)
  // GitHub is asked about the branch each launched leaf is on: its last launch's.
  const branchesOfLaunchedLeaves = plan.leaves.flatMap((leaf) => {
    const lastLaunch = launches.findLast((launch) => launch.leaf === leaf.id)
    return lastLaunch ? [lastLaunch.branch] : []
  })
  const { prOfBranch, health } = readGithubFacts({
    mainCheckout,
    planFolder,
    branches: branchesOfLaunchedLeaves,
    pollSeconds: settings.github.pollSeconds,
    now,
  })
  return {
    factsOfLeaves: Object.fromEntries(
      plan.leaves.map((leaf) => [
        leaf.id,
        readLeafFacts(mainCheckout, planFolder, leaf.id, launches, prOfBranch),
      ]),
    ),
    githubHealth: health,
  }
}

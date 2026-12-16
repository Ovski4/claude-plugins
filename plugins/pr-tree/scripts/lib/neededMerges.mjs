// @ts-check
// A merge is younger than what the plan folder keeps of GitHub for up to the settings'
// `github.pollSeconds`. A command about to refuse leaves because the leaves they need
// are not merged asks GitHub for those pull requests first.
import { listLeavesOfState } from "./computeState.mjs"
import { refreshPullRequestOfBranch } from "./githubCache.mjs"
import { GithubFailure } from "./githubFacts.mjs"

/**
 * @param {import("./computeState.mjs").State} state
 * @param {string[]} leafIds leaves of the plan or not
 * @returns {string[]} the branch of each launched leaf that those leaves wait for the
 *   merge of
 */
function listBranchesOfMergesWaitedFor(state, leafIds) {
  const leavesOfState = listLeavesOfState(state)
  const neededLeafIds = leavesOfState
    .filter((leaf) => leafIds.includes(leaf.id) && leaf.status === "blocked")
    .flatMap((leaf) => leaf.needs)
    .filter((need) => !need.met)
    .map((need) => need.leaf)
  return leavesOfState
    .filter((leaf) => neededLeafIds.includes(leaf.id))
    .flatMap((leaf) => leaf.launch.branch ?? [])
}

/**
 * The state of a plan for a command that would refuse some leaves while a leaf they
 * need is not merged: GitHub is asked now for the pull request of each such needed
 * leaf, then the state is read again.
 * @param {object} input
 * @param {string} input.mainCheckout
 * @param {string} input.planFolder
 * @param {import("./computeState.mjs").State} input.state the state as just read
 * @param {string[]} input.leafIds the leaves the command is about to launch or to keep
 *   a pick of
 * @param {() => import("./computeState.mjs").State} input.readState
 * @param {typeof refreshPullRequestOfBranch} [input.refreshPullRequest] what asks GitHub
 * @returns {{ state: import("./computeState.mjs").State, githubFailure: string | null }}
 *   `state`: the one given when none of the leaves waits for the merge of a launched
 *   leaf, or when GitHub could not be read. `githubFailure`: why GitHub could not be
 *   read, in `gh`'s words; null when it answered or was not asked
 */
export function readStateOnceNeededMergesAreAsked({
  mainCheckout,
  planFolder,
  state,
  leafIds,
  readState,
  refreshPullRequest = refreshPullRequestOfBranch,
}) {
  const branches = listBranchesOfMergesWaitedFor(state, leafIds)
  if (branches.length === 0) return { state, githubFailure: null }
  try {
    for (const branch of branches)
      refreshPullRequest({ mainCheckout, planFolder, branch })
  } catch (error) {
    // A mistake of the code is not GitHub failing: it stops the command.
    if (!(error instanceof GithubFailure)) throw error
    return { state, githubFailure: error.message }
  }
  return { state: readState(), githubFailure: null }
}

/**
 * @param {string} githubFailure why GitHub could not be read, in `gh`'s words
 * @returns {string} what a refusal for a leaf not merged adds when GitHub could not
 *   confirm it
 */
export const describeMergesNotAskedAgain = (githubFailure) =>
  `GitHub could not be asked again whether the needed leaves are merged by now, so this is what it last said: ${githubFailure}. Run the command again.`

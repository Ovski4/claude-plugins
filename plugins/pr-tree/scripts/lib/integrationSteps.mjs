// @ts-check
// The checklist of a feature branch: the branch that gathers the pull requests of several
// leaves, then goes to the main branch through one pull request, the integration PR. It
// has no review step: its leaves were reviewed one by one. Pure.
import { evaluateChecksOfPullRequest } from "./steps/ci.mjs"

/**
 * @typedef {object} FeatureBranchFacts what Git and GitHub say of a feature branch
 * @property {boolean} isPushed whether the remote has the branch, as the repo last saw it
 * @property {import("./githubFacts.mjs").PrFacts | null} pr the pull request whose head
 *   is the feature branch; null without one, and when GitHub was not asked
 */

/**
 * In checklist order.
 * @type {readonly { id: string, label: { en: string, fr: string }, proof: import("./stepCatalog.mjs").ProofKind, level: import("./stepCatalog.mjs").ProofLevel }[]}
 */
export const INTEGRATION_STEPS = [
  {
    id: "branch",
    label: {
      en: "Feature branch pushed",
      fr: "Branche de fonctionnalité poussée",
    },
    proof: "git",
    level: "observed",
  },
  {
    id: "leaves-merged",
    label: { en: "Its leaves are merged", fr: "Ses feuilles sont mergées" },
    proof: "github",
    level: "observed",
  },
  {
    id: "pr",
    label: { en: "PR to the main branch", fr: "PR vers la branche principale" },
    proof: "github",
    level: "observed",
  },
  {
    id: "ci",
    label: { en: "PR checks", fr: "CI de la PR" },
    proof: "github",
    level: "observed",
  },
  {
    id: "merged",
    label: { en: "Merged", fr: "Mergée" },
    proof: "github",
    level: "observed",
  },
]

/**
 * @typedef {object} LeavesMergedFacts
 * @property {number} merged the leaves of the branch whose pull request is merged
 * @property {number} total the leaves whose pull request targets the branch
 */
/**
 * @typedef {object} IntegrationPrFacts
 * @property {number} number
 * @property {string} url
 * @property {"open" | "closed" | "merged"} prState `closed`: closed without being merged
 * @property {boolean} isDraft
 * @property {string} base the branch the pull request targets
 * @property {string} mainBranch the branch it must target
 */

/**
 * The five steps of a feature branch.
 * - `branch`: done when the remote has the branch, or had it: a pull request proves it.
 * - `leaves-merged`: done when every leaf that targets it is merged. Facts:
 *   LeavesMergedFacts.
 * - `pr`: done when a pull request takes the feature branch to the main branch; failed
 *   when it targets another branch, or was closed without being merged. Facts:
 *   IntegrationPrFacts.
 * - `ci`: as a leaf's (steps/ci.mjs).
 * - `merged`: done when that pull request is merged; the developer's move (`yours`)
 *   when it is open and every step before is done. Facts: `mergedAt` once merged.
 * @param {object} facts
 * @param {FeatureBranchFacts} facts.featureBranch
 * @param {string} facts.mainBranch
 * @param {LeavesMergedFacts} facts.leaves
 * @returns {import("./computeState.mjs").StepState[]}
 */
export function computeIntegrationSteps({
  featureBranch: { isPushed, pr },
  mainBranch,
  leaves,
}) {
  /** @type {Record<string, import("./steps/stepOutcome.mjs").StepOutcome>} */
  const outcomeOfStep = {
    branch: { state: isPushed || pr ? "done" : null, at: null, facts: {} },
    "leaves-merged": {
      state: leaves.merged === leaves.total ? "done" : null,
      at: null,
      facts: leaves,
    },
    pr: pr
      ? {
          state:
            pr.base !== mainBranch || pr.state === "closed" ? "failed" : "done",
          at: null,
          facts: {
            number: pr.number,
            url: pr.url,
            prState: pr.state,
            isDraft: pr.isDraft,
            base: pr.base,
            mainBranch,
          },
        }
      : { state: null, at: null, facts: {} },
    ci: evaluateChecksOfPullRequest(pr),
  }
  const isEveryEarlierStepDone = Object.values(outcomeOfStep).every(
    ({ state }) => state === "done",
  )
  outcomeOfStep.merged =
    pr?.state === "merged"
      ? {
          state: "done",
          at: pr.mergedAt,
          facts: { mergedAt: /** @type {string} */ (pr.mergedAt) },
        }
      : {
          state:
            pr?.state === "open" && isEveryEarlierStepDone ? "yours" : null,
          at: null,
          facts: {},
        }
  return INTEGRATION_STEPS.map(({ id, proof, level }) => ({
    id,
    state: outcomeOfStep[id].state ?? "waiting",
    proof,
    level,
    at: outcomeOfStep[id].at,
    facts: outcomeOfStep[id].facts,
  }))
}

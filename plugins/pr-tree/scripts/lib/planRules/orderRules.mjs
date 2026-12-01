// @ts-check
// The rules on the order of the work: what each leaf needs, the wave it is proposed in,
// the open PR it may be stacked on, and what the leaves of one wave share.
import { keepProblems } from "../commandFailure.mjs"
import { listRepeatedValues } from "../shape.mjs"

// A leaf that needs code from another feature branch waits for that branch's own PR to
// reach the main branch: one more wave after the last leaf of that branch.
const WAVES_FOR_AN_INTEGRATION_PR = 1

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
function listNeedsProblems({ plan, leafById, neededIdsOfLeaf, targetOfLeaf }) {
  const contractIds = plan.leaves
    .filter((leaf) => leaf.kind === "contract")
    .map((leaf) => leaf.id)
  /** @param {string} leafId */
  const waveOf = (leafId) =>
    /** @type {import("../plan.mjs").Leaf} */ (leafById.get(leafId)).wave
  return plan.leaves.flatMap((leaf) => {
    const neededIds = neededIdsOfLeaf[leaf.id]
    return keepProblems([
      ...leaf.needs.map(
        (neededId) =>
          !leafById.has(neededId) && {
            rule: "N1",
            leafIds: [leaf.id],
            subject: neededId,
            text: `the leaf ${leaf.id} needs the leaf "${neededId}", which the plan does not have`,
          },
      ),
      neededIds.has(leaf.id) && {
        rule: "N1",
        leafIds: [leaf.id],
        subject: leaf.id,
        text: `the leaf ${leaf.id} needs itself, directly or through the leaves it needs`,
      },
      contractIds.length > 0 &&
        leaf.kind !== "contract" &&
        !contractIds.some((contractId) => neededIds.has(contractId)) && {
          rule: "N2",
          leafIds: [leaf.id],
          subject: leaf.id,
          text: `the leaf ${leaf.id} needs no contract leaf (${contractIds.join(", ")}), directly or not: the contract goes first`,
        },
      ...leaf.needs
        .filter((neededId) => leafById.has(neededId))
        .map((neededId) => {
          const neededTarget = targetOfLeaf[neededId]
          const isOnAnotherFeatureBranch =
            neededTarget.branch !== targetOfLeaf[leaf.id].branch &&
            neededTarget.ticket !== null
          const firstWavePossible = isOnAnotherFeatureBranch
            ? Math.max(...neededTarget.leafIds.map(waveOf)) +
              WAVES_FOR_AN_INTEGRATION_PR +
              1
            : waveOf(neededId) + 1
          return (
            leaf.wave < firstWavePossible && {
              rule: "N3",
              leafIds: [leaf.id, neededId],
              subject: String(leaf.wave),
              text: `the leaf ${leaf.id} is in the wave ${leaf.wave} and needs the leaf ${neededId}${
                isOnAnotherFeatureBranch
                  ? `, whose branch ${neededTarget.branch} reaches the main branch after its last leaf`
                  : ` of the wave ${waveOf(neededId)}`
              }: its wave is ${firstWavePossible} at the earliest`,
            }
          )
        }),
    ])
  })
}

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
const listStackingProblems = ({ plan, leafById, targetOfLeaf }) =>
  plan.leaves.flatMap((leaf) => {
    const { stackedOn } = leaf
    if (stackedOn === undefined) return []
    const parentLeaf = leafById.get(stackedOn)
    /** @param {string} text what follows "is stacked on the leaf 4.1, " */
    const problem = (text) => ({
      rule: "S1",
      leafIds: [leaf.id],
      subject: stackedOn,
      text: `the leaf ${leaf.id} is stacked on the leaf ${stackedOn}, ${text}`,
    })
    if (!parentLeaf || !leaf.needs.includes(stackedOn))
      return [problem("which is not one of the leaves it needs")]
    const parentBranch = targetOfLeaf[parentLeaf.id].branch
    const branch = targetOfLeaf[leaf.id].branch
    return keepProblems([
      parentLeaf.stackedOn !== undefined &&
        problem(
          `itself stacked on the leaf ${parentLeaf.stackedOn}: one level only`,
        ),
      parentBranch !== branch &&
        problem(
          `whose PR targets another branch (${parentBranch}, not ${branch})`,
        ),
    ])
  })

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
function listWaveProblems({ plan }) {
  const waves = [...new Set(plan.leaves.map((leaf) => leaf.wave))].sort(
    (wave, otherWave) => wave - otherWave,
  )
  return waves.flatMap((wave) => {
    const leavesOfWave = plan.leaves.filter((leaf) => leaf.wave === wave)
    const idsOfLeavesWithAgent = leavesOfWave
      .filter((leaf) => leaf.writtenBy !== "orchestrator")
      .map((leaf) => leaf.id)
    const contractLeaf = leavesOfWave.find((leaf) => leaf.kind === "contract")
    return keepProblems([
      contractLeaf &&
        leavesOfWave.length > 1 && {
          rule: "N2",
          leafIds: leavesOfWave.map((leaf) => leaf.id),
          subject: String(wave),
          text: `the contract leaf ${contractLeaf.id} shares the wave ${wave} with other leaves: a contract goes alone`,
        },
      idsOfLeavesWithAgent.length > plan.settings.agentsPerWave && {
        rule: "W1",
        leafIds: idsOfLeavesWithAgent,
        subject: String(wave),
        text: `the wave ${wave} has ${idsOfLeavesWithAgent.length} leaves written by an agent, for ${plan.settings.agentsPerWave} agents at a time`,
      },
      ...listRepeatedValues(leavesOfWave.flatMap((leaf) => leaf.uses)).map(
        (resource) => ({
          rule: "X1",
          leafIds: leavesOfWave
            .filter((leaf) => leaf.uses.includes(resource))
            .map((leaf) => leaf.id),
          subject: resource,
          text: `several leaves of the wave ${wave} use "${resource}", which one agent at a time may use`,
        }),
      ),
    ])
  })
}

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
export const listOrderProblems = (context) => [
  ...listNeedsProblems(context),
  ...listStackingProblems(context),
  ...listWaveProblems(context),
]

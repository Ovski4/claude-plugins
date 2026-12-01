// @ts-check
// The rules on the order of the work: what each leaf needs, the wave it is proposed in,
// the open PR it may be stacked on, and what the leaves of one wave share.
import { listRepeatedValues } from "../shape.mjs"

// A leaf that needs code from another feature branch waits for that branch's own PR to
// reach the main branch: one more wave after the last leaf of that branch.
const WAVES_FOR_AN_INTEGRATION_PR = 1

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
function listNeedsProblems({ plan, leafById, neededIdsOfLeaf, targetOfLeaf }) {
  const contractLeaves = plan.leaves.filter((leaf) => leaf.kind === "contract")
  return plan.leaves.flatMap((leaf) => {
    const neededIds = /** @type {Set<string>} */ (neededIdsOfLeaf.get(leaf.id))
    const target = targetOfLeaf[leaf.id]
    return [
      ...leaf.needs
        .filter((neededId) => !leafById.has(neededId))
        .map((neededId) => ({
          rule: "N1",
          leafIds: [leaf.id],
          subject: neededId,
          text: `the leaf ${leaf.id} needs the leaf "${neededId}", which the plan does not have`,
        })),
      ...(neededIds.has(leaf.id)
        ? [
            {
              rule: "N1",
              leafIds: [leaf.id],
              subject: leaf.id,
              text: `the leaf ${leaf.id} needs itself, directly or through the leaves it needs`,
            },
          ]
        : []),
      ...(contractLeaves.length > 0 &&
      leaf.kind !== "contract" &&
      !contractLeaves.some((contractLeaf) => neededIds.has(contractLeaf.id))
        ? [
            {
              rule: "N2",
              leafIds: [leaf.id],
              subject: leaf.id,
              text: `the leaf ${leaf.id} needs no contract leaf (${contractLeaves.map((contractLeaf) => contractLeaf.id).join(", ")}), directly or not: the contract goes first`,
            },
          ]
        : []),
      ...leaf.needs.flatMap((neededId) => {
        const neededLeaf = leafById.get(neededId)
        if (!neededLeaf) return []
        const neededTarget = targetOfLeaf[neededId]
        const isOnAnotherFeatureBranch =
          neededTarget.branch !== target.branch && neededTarget.ticket !== null
        const firstWavePossible = isOnAnotherFeatureBranch
          ? Math.max(
              ...neededTarget.leafIds.map(
                (leafId) =>
                  /** @type {import("../plan.mjs").Leaf} */ (
                    leafById.get(leafId)
                  ).wave,
              ),
            ) +
            WAVES_FOR_AN_INTEGRATION_PR +
            1
          : neededLeaf.wave + 1
        return leaf.wave >= firstWavePossible
          ? []
          : [
              {
                rule: "N3",
                leafIds: [leaf.id, neededId],
                subject: String(leaf.wave),
                text: `the leaf ${leaf.id} is in the wave ${leaf.wave} and needs the leaf ${neededId}${
                  isOnAnotherFeatureBranch
                    ? `, whose branch ${neededTarget.branch} reaches the main branch after its last leaf`
                    : ` of the wave ${neededLeaf.wave}`
                }: its wave is ${firstWavePossible} at the earliest`,
              },
            ]
      }),
    ]
  })
}

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
const listStackingProblems = ({ plan, leafById, targetOfLeaf }) =>
  plan.leaves.flatMap((leaf) => {
    if (leaf.stackedOn === undefined) return []
    const parentLeaf = leafById.get(leaf.stackedOn)
    /** @param {string} text */
    const problem = (text) => ({
      rule: "S1",
      leafIds: [leaf.id],
      subject: /** @type {string} */ (leaf.stackedOn),
      text: `the leaf ${leaf.id} is stacked on the leaf ${leaf.stackedOn}, ${text}`,
    })
    if (!parentLeaf || !leaf.needs.includes(leaf.stackedOn))
      return [problem("which is not one of the leaves it needs")]
    return [
      ...(parentLeaf.stackedOn === undefined
        ? []
        : [
            problem(
              `itself stacked on the leaf ${parentLeaf.stackedOn}: one level only`,
            ),
          ]),
      ...(targetOfLeaf[parentLeaf.id].branch === targetOfLeaf[leaf.id].branch
        ? []
        : [
            problem(
              `whose PR targets another branch (${targetOfLeaf[parentLeaf.id].branch}, not ${targetOfLeaf[leaf.id].branch})`,
            ),
          ]),
    ]
  })

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
function listWaveProblems({ plan, facts }) {
  const waves = [...new Set(plan.leaves.map((leaf) => leaf.wave))].sort(
    (wave, otherWave) => wave - otherWave,
  )
  return [
    ...plan.leaves.flatMap((leaf) =>
      leaf.uses
        .filter(
          (resource) => !facts.settings.exclusiveResources.includes(resource),
        )
        .map((resource) => ({
          rule: "X1",
          leafIds: [leaf.id],
          subject: resource,
          text: `the leaf ${leaf.id} uses "${resource}", which is not an exclusive resource of the settings (${facts.settings.exclusiveResources.join(", ") || "none"})`,
        })),
    ),
    ...waves.flatMap((wave) => {
      const leavesOfWave = plan.leaves.filter((leaf) => leaf.wave === wave)
      const leafIdsOfWave = leavesOfWave.map((leaf) => leaf.id)
      const leavesWithAgent = leavesOfWave.filter(
        (leaf) => leaf.writtenBy !== "orchestrator",
      )
      const contractLeaf = leavesOfWave.find((leaf) => leaf.kind === "contract")
      return [
        ...(contractLeaf && leavesOfWave.length > 1
          ? [
              {
                rule: "N2",
                leafIds: leafIdsOfWave,
                subject: String(wave),
                text: `the contract leaf ${contractLeaf.id} shares the wave ${wave} with other leaves: a contract goes alone`,
              },
            ]
          : []),
        ...(leavesWithAgent.length > plan.settings.agentsPerWave
          ? [
              {
                rule: "W1",
                leafIds: leavesWithAgent.map((leaf) => leaf.id),
                subject: String(wave),
                text: `the wave ${wave} has ${leavesWithAgent.length} leaves written by an agent, for ${plan.settings.agentsPerWave} agents at a time`,
              },
            ]
          : []),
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
      ]
    }),
  ]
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

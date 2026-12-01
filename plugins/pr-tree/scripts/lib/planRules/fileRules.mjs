// @ts-check
// The rules on the files the leaves own: two agents never write the same file at the
// same time, a created file is new, a modified file exists by the time its leaf starts.

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
export function listFileProblems({ plan, facts, leafById, neededIdsOfLeaf }) {
  /** @type {Map<string, { leaf: import("../plan.mjs").Leaf, change: "create" | "modify" }[]>} */
  const ownersOfPath = new Map()
  for (const leaf of plan.leaves)
    for (const { path, change } of leaf.owns)
      ownersOfPath.set(path, [
        ...(ownersOfPath.get(path) ?? []),
        { leaf, change },
      ])

  /**
   * @param {string} leafId
   * @param {string} otherLeafId
   */
  const doesOneNeedTheOther = (leafId, otherLeafId) =>
    neededIdsOfLeaf.get(leafId)?.has(otherLeafId) ||
    neededIdsOfLeaf.get(otherLeafId)?.has(leafId)

  /** @type {import("../planRules.mjs").PlanProblem[]} */
  const problemsOfSharedPaths = [...ownersOfPath].flatMap(([path, owners]) => {
    const creators = owners.filter(({ change }) => change === "create")
    if (creators.length > 1)
      return [
        {
          rule: "F1",
          leafIds: creators.map(({ leaf }) => leaf.id),
          subject: path,
          text: `${path} is created by several leaves: ${creators.map(({ leaf }) => leaf.id).join(", ")}`,
        },
      ]
    return owners.flatMap(({ leaf }, ownerIndex) =>
      owners
        .slice(ownerIndex + 1)
        .filter(
          ({ leaf: otherLeaf }) =>
            leaf.wave === otherLeaf.wave ||
            !doesOneNeedTheOther(leaf.id, otherLeaf.id),
        )
        .map(({ leaf: otherLeaf }) => ({
          rule: "F2",
          leafIds: [leaf.id, otherLeaf.id],
          subject: path,
          text: `${path} is owned by the leaves ${leaf.id} and ${otherLeaf.id}, which ${
            leaf.wave === otherLeaf.wave
              ? `are both in the wave ${leaf.wave}`
              : "do not need one another"
          }: two agents would write it at the same time`,
        })),
    )
  })

  /** @type {import("../planRules.mjs").PlanProblem[]} */
  const problemsOfPathsInRepo = plan.leaves.flatMap((leaf) =>
    leaf.owns.flatMap(({ path, change }) => {
      const isInRepo = facts.isPathInRepo(path)
      if (change === "create")
        return isInRepo
          ? [
              {
                rule: "F3",
                leafIds: [leaf.id],
                subject: path,
                text: `the leaf ${leaf.id} creates ${path}, which exists already`,
              },
            ]
          : []
      const neededIds = /** @type {Set<string>} */ (
        neededIdsOfLeaf.get(leaf.id)
      )
      const isCreatedByNeededLeaf = [...neededIds]
        .flatMap((neededId) => leafById.get(neededId)?.owns ?? [])
        .some((owned) => owned.path === path && owned.change === "create")
      return isInRepo || isCreatedByNeededLeaf
        ? []
        : [
            {
              rule: "F3",
              leafIds: [leaf.id],
              subject: path,
              text: `the leaf ${leaf.id} modifies ${path}, which neither exists nor is created by a leaf it needs`,
            },
          ]
    }),
  )
  return [...problemsOfSharedPaths, ...problemsOfPathsInRepo]
}

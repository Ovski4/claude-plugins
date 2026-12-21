// @ts-check
// The rules on the files the leaves own: two agents never write the same file at the
// same time, a created file is new, a modified or deleted file exists by the time its
// leaf starts.
// A merged leaf is out of the three: what it wrote is on the target branch. So is a
// leaf the developer gave up: no agent will write its files. A launched leaf is out of
// the last two: they say what a leaf finds when it starts.
import { keepProblems } from "../commandFailure.mjs"
import { listRepeatedValues } from "../shape.mjs"

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
export function listFileProblems({ plan, facts, leafById, neededIdsOfLeaf }) {
  /** @type {Map<string, { leaf: import("../plan.mjs").Leaf, change: import("../plan.mjs").Leaf["owns"][number]["change"] }[]>} */
  const ownersOfPath = new Map()
  for (const leaf of plan.leaves)
    for (const { path, change } of leaf.owns) {
      const owners = ownersOfPath.get(path) ?? []
      // A path a leaf lists twice is one problem of that leaf, not two owners.
      if (!owners.some((owner) => owner.leaf === leaf))
        ownersOfPath.set(path, [...owners, { leaf, change }])
    }
  /** @type {import("../planRules.mjs").PlanProblem[]} */
  const problemsOfPathsListedTwice = plan.leaves.flatMap((leaf) =>
    listRepeatedValues(leaf.owns.map((owned) => owned.path)).map((path) => ({
      rule: "F1",
      leafIds: [leaf.id],
      subject: path,
      text: `the leaf ${leaf.id} lists ${path} several times among the files it owns`,
    })),
  )

  const launchedLeafIds = facts.launchedLeaves.map((leaf) => leaf.id)
  const isMergedOrCancelled = (
    /** @type {import("../plan.mjs").Leaf} */ leaf,
  ) =>
    facts.mergedLeafIds.includes(leaf.id) ||
    facts.cancelledLeafIds.includes(leaf.id)
  /** @type {import("../planRules.mjs").PlanProblem[]} */
  const problemsOfSharedPaths = [...ownersOfPath].flatMap(([path, owners]) => {
    const creatorIds = owners
      .filter(
        ({ leaf, change }) => change === "create" && !isMergedOrCancelled(leaf),
      )
      .map(({ leaf }) => leaf.id)
    if (creatorIds.length > 1)
      return [
        {
          rule: "F1",
          leafIds: creatorIds,
          subject: path,
          text: `${path} is created by several leaves: ${creatorIds.join(", ")}`,
        },
      ]
    return owners.flatMap(({ leaf }, ownerIndex) =>
      keepProblems(
        owners.slice(ownerIndex + 1).map(({ leaf: otherLeaf }) => {
          const areInSameWave = leaf.wave === otherLeaf.wave
          const doesOneNeedTheOther =
            neededIdsOfLeaf[leaf.id].has(otherLeaf.id) ||
            neededIdsOfLeaf[otherLeaf.id].has(leaf.id)
          return (
            !isMergedOrCancelled(leaf) &&
            !isMergedOrCancelled(otherLeaf) &&
            (areInSameWave || !doesOneNeedTheOther) && {
              rule: "F2",
              leafIds: [leaf.id, otherLeaf.id],
              subject: path,
              text: `${path} is owned by the leaves ${leaf.id} and ${otherLeaf.id}, which ${
                areInSameWave
                  ? `are both in the wave ${leaf.wave}`
                  : "do not need one another"
              }: two agents would write it at the same time`,
            }
          )
        }),
      ),
    )
  })

  /** @type {import("../planRules.mjs").PlanProblem[]} */
  const problemsOfPathsInRepo = plan.leaves
    .filter(
      (leaf) =>
        !isMergedOrCancelled(leaf) && !launchedLeafIds.includes(leaf.id),
    )
    .flatMap((leaf) =>
      keepProblems(
        leaf.owns.map(({ path, change }) => {
          const isInRepo = facts.isPathInRepo(path)
          if (change === "create")
            return (
              isInRepo && {
                rule: "F3",
                leafIds: [leaf.id],
                subject: path,
                text: `the leaf ${leaf.id} creates ${path}, which exists already`,
              }
            )
          const isCreatedByNeededLeaf = [...neededIdsOfLeaf[leaf.id]]
            .flatMap((neededId) => leafById.get(neededId)?.owns ?? [])
            .some((owned) => owned.path === path && owned.change === "create")
          return (
            !isInRepo &&
            !isCreatedByNeededLeaf && {
              rule: "F3",
              leafIds: [leaf.id],
              subject: path,
              text: `the leaf ${leaf.id} ${change === "delete" ? "deletes" : "modifies"} ${path}, which neither exists nor is created by a leaf it needs`,
            }
          )
        }),
      ),
    )
  return [
    ...problemsOfPathsListedTwice,
    ...problemsOfSharedPaths,
    ...problemsOfPathsInRepo,
  ]
}

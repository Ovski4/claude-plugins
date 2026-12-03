// @ts-check
// The items of the orchestrator's queue about the leaves' branches: the agents to start
// on them, those that seem dead, and what is left to do once pull requests are merged.
// Pure.

// How long an agent at work may leave no commit and no recorded run before the
// orchestrator is told to look at it.
const STALLED_AFTER_MINUTES = 20

/**
 * @typedef {{ hasWorktree: boolean, hasLocalBranch: boolean }} LeftInClone whether this
 * clone has the worktree and the local branch of a leaf's last launch; both false for a
 * leaf that was never launched
 */
/**
 * @typedef {object} FactsOfBranches
 * @property {string} story the story's key, as the commands take it
 * @property {import("./computeState.mjs").Group[]} groups
 * @property {import("./inbox.mjs").InboxItem[]} inboxItems every item of the plan's
 *   inbox, consumed or not
 * @property {Record<string, import("./leafFacts.mjs").LeafFacts>} factsOfLeaves per leaf id
 * @property {Record<string, LeftInClone>} leftInCloneOfLeaves per leaf id
 * @property {{ taken: number, total: number }} slots the agents at work, and how many
 *   the plan lets work together
 * @property {string} mainBranch the branch the feature branches go to
 * @property {string} now ISO 8601 in UTC
 */

/**
 * @param {import("./leafFacts.mjs").LeafFacts} leafFacts those of a launched leaf
 * @returns {number} when its agent last left a trace: its start, the last commit of its
 *   branch or its last recorded run, in milliseconds
 */
const findLastTraceOfAgent = ({ launches, git, runs }) =>
  Math.max(
    ...[
      /** @type {import("./launches.mjs").Launch} */ (launches.at(-1)).at,
      ...(git ? [git.headCommittedAt] : []),
      ...runs.map((run) => (run.kind === "command" ? run.endedAt : run.at)),
    ].map((time) => Date.parse(time)),
  )

/**
 * @param {FactsOfBranches} facts
 * @returns {import("./orchestratorQueue.mjs").OrchestratorItem[]} in no order of types;
 *   within a type, the inbox's order, then the plan's
 */
export function listItemsOfBranches({
  story,
  groups,
  inboxItems,
  factsOfLeaves,
  leftInCloneOfLeaves,
  slots,
  mainBranch,
  now,
}) {
  /** @type {import("./orchestratorQueue.mjs").OrchestratorItem[]} */
  const items = []
  const leaves = groups.flatMap((group) => group.leaves)
  /** @param {string} leafId */
  const findLeaf = (leafId) => leaves.find((leaf) => leaf.id === leafId)
  const itemsToActOn = inboxItems.filter(
    (item) => item.consumedAt === undefined,
  )
  // Each agent to start takes a slot: what does not fit waits for an agent to finish.
  let freeSlots = slots.total - slots.taken

  for (const item of itemsToActOn) {
    if (item.type !== "changes-requested") continue
    const leafId = /** @type {string} */ (item.leaf)
    if (freeSlots === 0 || findLeaf(leafId)?.launch.live !== false) continue
    freeSlots -= 1
    items.push({
      type: "launch-follow-up",
      leaf: leafId,
      reason: `the developer asks for changes on the leaf ${leafId}: « ${item.words} »`,
      action: `pr-tree launch ${leafId} --story ${story} --follow-up "<what to do, from the developer's words>"; start the agent on the brief the command prints; pr-tree inbox done ${story} ${item.id}`,
    })
  }

  const picks = itemsToActOn.filter((item) => item.type === "wave-picked")
  for (const pick of picks) {
    const pickedLeafIds = /** @type {string[]} */ (pick.leaves)
    const leafIdsToLaunch = pickedLeafIds.filter(
      (leafId) => findLeaf(leafId)?.status === "launchable",
    )
    const closePick = `pr-tree inbox done ${story} ${pick.id}`
    if (leafIdsToLaunch.length === 0)
      items.push({
        type: "launch",
        leaf: null,
        reason: `no leaf of the developer's pick (${pickedLeafIds.join(", ")}) is left to launch`,
        action: closePick,
      })
    for (const leafId of leafIdsToLaunch.slice(0, freeSlots))
      items.push({
        type: "launch",
        leaf: leafId,
        reason: `the developer picked the leaf ${leafId} to launch, and a slot is free`,
        action: `pr-tree launch ${leafId} --story ${story}; start the agent on the brief the command prints${leafId === leafIdsToLaunch.at(-1) ? `; ${closePick}` : ""}`,
      })
    freeSlots = Math.max(0, freeSlots - leafIdsToLaunch.length)
  }
  const launchableLeafIds = leaves
    .filter((leaf) => leaf.status === "launchable")
    .map((leaf) => leaf.id)
  if (picks.length === 0 && freeSlots > 0 && launchableLeafIds.length > 0)
    items.push({
      type: "offer-wave",
      leaf: null,
      reason: `free slots: ${freeSlots} of ${slots.total}, and nothing is picked; leaves that can be launched: ${launchableLeafIds.join(", ")}`,
      action: `ask the developer which to launch, ${freeSlots} at most, or wait for their pick in the page; for a pick given in the chat: pr-tree inbox add ${story} --type wave-picked --leaves <leaf>,<leaf>`,
    })

  for (const group of groups) {
    if (
      group.integration &&
      group.integration.pr === null &&
      group.leaves.length > 0 &&
      group.leaves.every((leaf) => leaf.status === "merged")
    )
      items.push({
        type: "open-integration-pr",
        leaf: null,
        reason: `every leaf of ${group.branch} is merged, and the branch has no pull request into ${mainBranch}`,
        action: `open the pull request of ${group.branch} into ${mainBranch}, through the repo's own procedure for pull requests`,
      })
    for (const leaf of group.leaves) {
      const { hasWorktree, hasLocalBranch } = leftInCloneOfLeaves[leaf.id]
      if (leaf.status === "merged" && (hasWorktree || hasLocalBranch))
        items.push({
          type: "cleanup",
          leaf: leaf.id,
          reason: `the leaf ${leaf.id} is merged, and this clone still has ${[hasWorktree && "its worktree", hasLocalBranch && "its branch"].filter(Boolean).join(" and ")}`,
          action: `pr-tree cleanup ${leaf.id} --story ${story}`,
        })
      const minutesWithoutTrace = leaf.launch.live
        ? Math.floor(
            (Date.parse(now) - findLastTraceOfAgent(factsOfLeaves[leaf.id])) /
              60_000,
          )
        : 0
      if (minutesWithoutTrace >= STALLED_AFTER_MINUTES)
        items.push({
          type: "stalled",
          leaf: leaf.id,
          reason: `the agent of the leaf ${leaf.id} left no commit and no recorded run for ${minutesWithoutTrace} minutes`,
          action: `look at the agent; if it died: pr-tree launch ${leaf.id} --story ${story} --end "<why>"`,
        })
      if (
        leaf.stackedOn !== null &&
        findLeaf(leaf.stackedOn)?.status === "merged" &&
        leaf.pr?.state === "open" &&
        leaf.pr.base !== group.branch
      )
        items.push({
          type: "retarget",
          leaf: leaf.id,
          reason: `the leaf ${leaf.stackedOn}, which the leaf ${leaf.id} is stacked on, is merged, and the pull request #${leaf.pr.number} still targets ${leaf.pr.base}`,
          action: `gh pr edit ${leaf.pr.number} --base ${group.branch}`,
        })
    }
  }
  return items
}

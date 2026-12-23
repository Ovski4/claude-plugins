// @ts-check
// The items of the orchestrator's queue about the agents to start and about the leaves'
// branches: the follow-ups and the picked leaves to launch, the wave to offer, the
// agents that seem dead, and what is left to do once pull requests are merged. Pure.

// How long an agent at work may leave no commit and no recorded run before the
// orchestrator is told to look at it.
const STALLED_AFTER_MINUTES = 20

/**
 * @typedef {{ hasWorktree: boolean, hasLocalBranch: boolean }} LeftInClone whether this
 * clone has the worktree and the local branch of a leaf's last launch; both false for a
 * leaf that was never launched, and for a leaf whose pull request is not merged, which
 * is not looked at
 */

/**
 * @param {import("./leafFacts.mjs").LeafFacts} leafFacts those of a launched leaf
 * @param {number} nowMs
 * @returns {number} how many whole minutes ago its agent last left a trace: its start,
 *   the last commit of its branch or its last recorded run. A date that cannot be read
 *   is left out, and one in the future counts as now.
 */
function countMinutesWithoutTrace({ launches, git, runs }, nowMs) {
  const lastLaunch = /** @type {import("./launches.mjs").Launch} */ (
    launches.at(-1)
  )
  const traceTimes = [
    lastLaunch.at,
    // The orchestrator noting the agent again says it saw it at work.
    ...(lastLaunch.agentNotedAt ? [lastLaunch.agentNotedAt] : []),
    ...(git ? [git.headCommittedAt] : []),
    ...runs.map((run) => (run.kind === "command" ? run.endedAt : run.at)),
  ]
    .map((time) => Date.parse(time))
    .filter(Number.isFinite)
  return Math.floor((nowMs - Math.min(nowMs, Math.max(...traceTimes))) / 60_000)
}

/**
 * @param {import("./orchestratorQueue.mjs").FactsOfOrchestratorQueue} facts
 * @returns {import("./orchestratorQueue.mjs").OrchestratorItem[]} in no order of types;
 *   within a type, the inbox's order, then the plan's
 */
export function listItemsOfBranches({
  story,
  groups,
  usesOfLeaves,
  inboxItems,
  factsOfLeaves,
  leftInCloneOfLeaves,
  slots,
  mainBranch,
  openPrProcedure,
  now,
}) {
  /** @type {import("./orchestratorQueue.mjs").OrchestratorItem[]} */
  const items = []
  const leaves = groups.flatMap((group) => group.leaves)
  /** @param {string} leafId */
  const findLeaf = (leafId) => leaves.find((leaf) => leaf.id === leafId)
  /** @param {import("./inbox.mjs").InboxItem} item */
  const closeItem = (item) => `pr-tree inbox done ${story} ${item.id}`
  // Each agent to start takes a slot: what does not fit waits for an agent to finish.
  // More agents may be at work than the plan lets: its setting was lowered since.
  let freeSlots = Math.max(0, slots.total - slots.taken)

  for (const item of inboxItems) {
    if (item.type !== "changes-requested") continue
    const leafId = /** @type {string} */ (item.leaf)
    const leaf = findLeaf(leafId)
    // A follow-up cannot be launched on it any more: the request can only be closed.
    if (!leaf || leaf.pr?.state !== "open") {
      items.push({
        type: "launch-follow-up",
        leaf: leafId,
        reason: `the developer asked for changes on the leaf ${leafId}, « ${item.words} », and ${leaf ? "its pull request is no longer open" : "the plan no longer has it"}`,
        action: `tell the developer, then: ${closeItem(item)}`,
      })
      continue
    }
    if (leaf.launch.live || freeSlots === 0) continue
    freeSlots -= 1
    items.push({
      type: "launch-follow-up",
      leaf: leafId,
      reason: `the developer asks for changes on the leaf ${leafId}: « ${item.words} »`,
      action: `pr-tree launch ${leafId} --story ${story} --follow-up "<what to do, from the developer's words>"; start the agent on the brief the command prints; ${closeItem(item)}`,
    })
  }

  const picks = inboxItems.filter((item) => item.type === "wave-picked")
  for (const pick of picks) {
    const pickedLeafIds = /** @type {string[]} */ (pick.leaves)
    const leafIdsToLaunch = pickedLeafIds.filter(
      (leafId) => findLeaf(leafId)?.status === "launchable",
    )
    if (leafIdsToLaunch.length === 0)
      items.push({
        type: "launch",
        leaf: null,
        reason: `no leaf of the developer's pick (${pickedLeafIds.join(", ")}) is left to launch`,
        action: closeItem(pick),
      })
    for (const leafId of leafIdsToLaunch.slice(0, freeSlots))
      items.push({
        type: "launch",
        leaf: leafId,
        reason: `the developer picked the leaf ${leafId} to launch, and a slot is free`,
        // The pick is closed with its last leaf, which may wait for a slot.
        action: `pr-tree launch ${leafId} --story ${story}; start the agent on the brief the command prints${leafId === leafIdsToLaunch.at(-1) ? `; ${closeItem(pick)}` : ""}`,
      })
    freeSlots = Math.max(0, freeSlots - leafIdsToLaunch.length)
  }
  const launchableLeafIds = leaves
    .filter((leaf) => leaf.status === "launchable")
    .map((leaf) => leaf.id)
  if (picks.length === 0 && freeSlots > 0 && launchableLeafIds.length > 0) {
    // One agent at a time uses an exclusive resource: `launch` refuses the second.
    const resourcesHeld = leaves
      .filter((leaf) => leaf.launch.live)
      .flatMap((leaf) => usesOfLeaves[leaf.id])
    /** @type {string[]} */
    const proposed = []
    for (const leafId of launchableLeafIds) {
      const uses = usesOfLeaves[leafId]
      if (proposed.length === freeSlots) break
      if (uses.some((resource) => resourcesHeld.includes(resource))) continue
      proposed.push(leafId)
      resourcesHeld.push(...uses)
    }
    items.push({
      type: "offer-wave",
      leaf: null,
      reason: `free slots: ${freeSlots} of ${slots.total}, and nothing is picked; leaves that can be launched: ${launchableLeafIds.join(", ")}`,
      action: `ask the developer which to launch, ${freeSlots} at most, or wait for their pick in the page; for a pick given in the chat: pr-tree inbox add ${story} --type wave-picked --leaves <leaf>,<leaf>`,
      wave: { leaves: launchableLeafIds, freeSlots, proposed },
    })
  }

  for (const group of groups) {
    const integrationPr = group.integration?.pr
    if (
      group.integration &&
      // A pull request closed without a merge took the branch nowhere.
      (!integrationPr || integrationPr.state === "closed") &&
      group.leaves.length > 0 &&
      group.leaves.every((leaf) => leaf.status === "merged")
    )
      items.push({
        type: "open-integration-pr",
        leaf: null,
        reason: `every leaf of ${group.branch} is merged, and the branch has no ${integrationPr ? "open " : ""}pull request into ${mainBranch}`,
        action: `open the pull request of ${group.branch} into ${mainBranch} as a draft, through ${openPrProcedure ? `${openPrProcedure} (never a bare gh pr create)` : "the repo's own procedure for pull requests"}`,
      })
    for (const leaf of group.leaves) {
      const { hasWorktree, hasLocalBranch } = leftInCloneOfLeaves[leaf.id]
      if (leaf.status === "merged" && (hasWorktree || hasLocalBranch))
        items.push({
          type: "cleanup",
          leaf: leaf.id,
          reason: `the leaf ${leaf.id} is merged, and this clone still has ${[hasWorktree && "its worktree", hasLocalBranch && "its branch"].filter(Boolean).join(" and ")}`,
          action: `pr-tree cleanup ${leaf.id} --story ${story}; it checks by itself that no process runs from the worktree, and refuses when one does: stopping them (--stop-processes) is the developer's call, ask them first`,
        })
      if (leaf.launch.live) {
        const minutesWithoutTrace = countMinutesWithoutTrace(
          factsOfLeaves[leaf.id],
          Date.parse(now),
        )
        if (minutesWithoutTrace >= STALLED_AFTER_MINUTES)
          items.push({
            type: "stalled",
            leaf: leaf.id,
            reason: `the agent of the leaf ${leaf.id} left no commit and no recorded run for ${minutesWithoutTrace} minutes`,
            action: `look at the agent; at work: pr-tree launch ${leaf.id} --story ${story} --agent <its reference>, which counts its silence from now on; stopped or dead, and it cannot be sent back to work: pr-tree launch ${leaf.id} --story ${story} --replace-agent "<why it stopped>", then start a fresh agent with the brief printed`,
          })
      }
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

// @ts-check
// The "where we are" block an agent pastes at the top of its pull request's description:
// what a reviewer needs before reading the diff, taken from the plan and its state. Pure.

/**
 * The block's texts, in the two languages of the settings.
 * @type {Record<"en" | "fr", {
 *   title: string,
 *   ticket: string,
 *   place: (leaf: string, rank: number, count: number, story: string, lane: string) => string,
 *   buildsOn: string,
 *   buildsOnNothing: string,
 *   exports: string,
 *   pullRequestOf: Record<"merged" | "open" | "closed" | "none", (number: number | null) => string>,
 *   next: string,
 *   nextNothing: string,
 *   stacked: (parent: string, target: string) => string,
 * }>}
 */
const TEXTS = {
  en: {
    title: "Where we are",
    ticket: "Ticket",
    place: (leaf, rank, count, story, lane) =>
      `${leaf}: leaf ${rank} of ${count} of ${story}, lane « ${lane} »`,
    buildsOn: "Builds on:",
    buildsOnNothing: "Builds on no other leaf.",
    exports: "It exports",
    pullRequestOf: {
      merged: (number) => `#${number}, merged`,
      open: (number) => `#${number}, open`,
      closed: (number) => `#${number}, closed`,
      none: () => "no pull request yet",
    },
    next: "Then come, built on this one:",
    nextNothing: "No leaf of the plan builds on this one.",
    stacked: (parent, target) =>
      `Stacked on ${parent}: this diff shows only this leaf; the pull request will be retargeted to \`${target}\` once ${parent} is merged.`,
  },
  fr: {
    title: "Où on en est",
    ticket: "Ticket",
    place: (leaf, rank, count, story, lane) =>
      `${leaf} : feuille ${rank} sur ${count} de ${story}, voie « ${lane} »`,
    buildsOn: "S'appuie sur :",
    buildsOnNothing: "Ne s'appuie sur aucune autre feuille.",
    exports: "Elle exporte",
    pullRequestOf: {
      merged: (number) => `#${number}, fusionnée`,
      open: (number) => `#${number}, ouverte`,
      closed: (number) => `#${number}, fermée`,
      none: () => "pas encore de pull request",
    },
    next: "Viennent ensuite, appuyées sur celle-ci :",
    nextNothing: "Aucune feuille du plan ne s'appuie sur celle-ci.",
    stacked: (parent, target) =>
      `Empilée sur ${parent} : ce diff ne montre que cette feuille ; la pull request visera \`${target}\` une fois ${parent} fusionnée.`,
  },
}

/**
 * @typedef {object} PrContextFacts
 * @property {import("./plan.mjs").Plan} plan
 * @property {string} leafId the leaf the pull request is of
 * @property {import("./computeState.mjs").State} state the plan's state
 * @property {Record<string, { name: string }[]>} exportsOfLeaves per leaf id, what its
 *   accepted report says it exports; no entry for a leaf that has not reported
 * @property {string | null} jiraBaseUrl the address tickets are browsed at, without the
 *   ticket; null in a repo that names no Jira
 * @property {"en" | "fr"} language
 */

/**
 * @param {PrContextFacts} facts
 * @returns {string} the block, in Markdown
 */
export function describePrContext({
  plan,
  leafId,
  state,
  exportsOfLeaves,
  jiraBaseUrl,
  language,
}) {
  const texts = TEXTS[language]
  /** @param {string} id */
  const findLeaf = (id) =>
    /** @type {import("./plan.mjs").Leaf} */ (
      plan.leaves.find((leaf) => leaf.id === id)
    )
  const leaf = findLeaf(leafId)
  const group = /** @type {import("./computeState.mjs").Group} */ (
    state.groups.find((each) => each.leaves.some(({ id }) => id === leafId))
  )
  /** @param {string} id */
  const findPr = (id) =>
    state.groups.flatMap((each) => each.leaves).find((each) => each.id === id)
      ?.pr ?? null
  /** @param {import("./plan.mjs").Leaf} each */
  const nameLeaf = (each) => `${each.id} « ${each.title} »`
  /** @param {string} id */
  const describePrOfLeaf = (id) => {
    const pr = findPr(id)
    return texts.pullRequestOf[pr?.state ?? "none"](pr?.number ?? null)
  }
  const leavesBuiltOnThisOne = plan.leaves.filter((each) =>
    each.needs.includes(leafId),
  )
  const parentPr = leaf.stackedOn === undefined ? null : findPr(leaf.stackedOn)
  return [
    `## ${texts.title}`,
    "",
    `- ${texts.ticket}: ${jiraBaseUrl === null ? leaf.ticket : `[${leaf.ticket}](${jiraBaseUrl.replace(/\/+$/, "")}/browse/${leaf.ticket})`}`,
    `- ${texts.place(nameLeaf(leaf), plan.leaves.indexOf(leaf) + 1, plan.leaves.length, plan.story.key, leaf.lane)}`,
    ...(leaf.needs.length === 0
      ? [`- ${texts.buildsOnNothing}`]
      : [
          `- ${texts.buildsOn}`,
          ...leaf.needs.map((neededId) => {
            const needed = findLeaf(neededId)
            const exportedNames = (exportsOfLeaves[neededId] ?? []).map(
              ({ name }) => `\`${name}\``,
            )
            return `  - ${nameLeaf(needed)} (${describePrOfLeaf(neededId)}): ${needed.purpose}${exportedNames.length ? ` ${texts.exports} ${exportedNames.join(", ")}.` : ""}`
          }),
        ]),
    ...(leavesBuiltOnThisOne.length === 0
      ? [`- ${texts.nextNothing}`]
      : [`- ${texts.next} ${leavesBuiltOnThisOne.map(nameLeaf).join(", ")}`]),
    ...(leaf.stackedOn === undefined
      ? []
      : [
          `- ${texts.stacked(parentPr ? `#${parentPr.number}` : nameLeaf(findLeaf(leaf.stackedOn)), group.branch)}`,
        ]),
  ].join("\n")
}

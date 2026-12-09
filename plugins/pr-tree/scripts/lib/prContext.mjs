// @ts-check
// The "where we are" block an agent pastes at the top of its pull request's description:
// what a reviewer needs before reading the diff, taken from the plan and its state. Pure.

import { findLeafState, listLeavesOfState } from "./computeState.mjs"

/**
 * The block's texts, in the two languages of the settings.
 * @type {Record<"en" | "fr", {
 *   title: string,
 *   ticket: string,
 *   place: (leaf: string, rank: number, count: number, story: string, lane: string) => string,
 *   buildsOn: string,
 *   buildsOnNothing: string,
 *   exports: string,
 *   prState: Record<"merged" | "open" | "closed", string>,
 *   noPullRequest: string,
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
    prState: { merged: "merged", open: "open", closed: "closed" },
    noPullRequest: "no pull request yet",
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
    prState: { merged: "fusionnée", open: "ouverte", closed: "fermée" },
    noPullRequest: "pas encore de pull request",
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
  const leaf = /** @type {import("./plan.mjs").Leaf} */ (
    plan.leaves.find((each) => each.id === leafId)
  )
  const leafState = findLeafState(state, leafId)
  const group = /** @type {import("./computeState.mjs").Group} */ (
    state.groups.find((each) => each.leaves.includes(leafState))
  )
  /**
   * @param {string} id
   * @returns {string} the leaf by its id and title; its id alone when a correction
   *   took it out of the plan and left its id in another leaf
   */
  const nameLeaf = (id) => {
    const named = plan.leaves.find((each) => each.id === id)
    return named ? `${id} « ${named.title} »` : id
  }
  /** @param {string} id */
  const findPr = (id) =>
    listLeavesOfState(state).find((each) => each.id === id)?.pr ?? null
  const leavesBuiltOnThisOne = plan.leaves.filter((each) =>
    each.needs.includes(leafId),
  )
  // A leaf planned as stacked is launched from its target branch when the leaf it was
  // to be stacked on is merged by then: its pull request is not stacked.
  const stackedOn =
    leaf.stackedOn !== undefined && leafState.launch.base !== group.branch
      ? leaf.stackedOn
      : null
  const parentPr = stackedOn === null ? null : findPr(stackedOn)
  return [
    `## ${texts.title}`,
    "",
    `- ${texts.ticket}: ${jiraBaseUrl === null ? leaf.ticket : `[${leaf.ticket}](${jiraBaseUrl.replace(/\/+$/, "")}/browse/${leaf.ticket})`}`,
    `- ${texts.place(nameLeaf(leafId), plan.leaves.indexOf(leaf) + 1, plan.leaves.length, plan.story.key, leaf.lane)}`,
    ...(leaf.needs.length === 0
      ? [`- ${texts.buildsOnNothing}`]
      : [
          `- ${texts.buildsOn}`,
          ...leaf.needs.map((neededId) => {
            const pr = findPr(neededId)
            const purpose = plan.leaves.find(
              (each) => each.id === neededId,
            )?.purpose
            const exportedNames = (exportsOfLeaves[neededId] ?? []).map(
              ({ name }) => `\`${name}\``,
            )
            return `  - ${nameLeaf(neededId)} (${pr ? `#${pr.number}, ${texts.prState[pr.state]}` : texts.noPullRequest})${purpose === undefined ? "" : `: ${purpose}`}${exportedNames.length ? ` ${texts.exports} ${exportedNames.join(", ")}.` : ""}`
          }),
        ]),
    ...(leavesBuiltOnThisOne.length === 0
      ? [`- ${texts.nextNothing}`]
      : [
          `- ${texts.next} ${leavesBuiltOnThisOne.map((each) => nameLeaf(each.id)).join(", ")}`,
        ]),
    ...(stackedOn === null
      ? []
      : [
          `- ${texts.stacked(parentPr ? `#${parentPr.number}` : nameLeaf(stackedOn), group.branch)}`,
        ]),
  ].join("\n")
}

// @ts-check
// pr-tree plan render <story> [--corrected <leaf>]…: checks the story's plan against the
// rules, lists every broken one, and writes the brief of each leaf and the index of the
// plans. The orchestrator runs it after each change of plan.json.
import path from "node:path"
import {
  BRIEF_FIXED_PATH,
  listBriefFixedProblems,
  readBriefFixed,
} from "../lib/briefFixed.mjs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { writePlanIndex } from "../lib/planIndex.mjs"
import { renderPlan, writeBriefs } from "../lib/planRender.mjs"

/**
 * @param {import("../lib/planRules.mjs").PlanProblem[]} problems
 * @returns {string[]} "F1 (4.2, 4.3): the sentence"
 */
export const describePlanProblems = (problems) =>
  problems.map(
    ({ rule, leafIds, text }) =>
      `${rule}${leafIds.length ? ` (${leafIds.join(", ")})` : ""}: ${text}`,
  )

/** @type {import("../cli.mjs").Command} */
export const planRenderCommand = {
  usage: "pr-tree plan render <story> [--corrected <leaf id>]…",
  argumentCount: 1,
  listOptions: ["corrected"],
  run([story], { currentFolder, print, listOptions }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    failOnProblems(
      `${BRIEF_FIXED_PATH} is refused`,
      listBriefFixedProblems(readBriefFixed(mainCheckout)),
      EXIT_CODE_NOT_USABLE,
    )
    const correctedLeafIds = listOptions.corrected ?? []
    const unknownLeafId = correctedLeafIds.find(
      (leafId) => !plan.leaves.some((leaf) => leaf.id === leafId),
    )
    if (unknownLeafId !== undefined)
      throw new CommandFailure(
        `--corrected names the leaf "${unknownLeafId}", which the plan of ${story} does not have.`,
        EXIT_CODE_NOT_USABLE,
      )
    const { problems, warnings } = renderPlan({
      mainCheckout,
      planFolder,
      settings,
      plan,
      correctedLeafIds,
      now: new Date().toISOString(),
    })
    const briefedLeafIds = writeBriefs({
      mainCheckout,
      planFolder,
      settings,
      plan,
    })
    writePlanIndex(mainCheckout)
    const warningLines = warnings.length
      ? [
          "Worth a second look, without holding the approval back:",
          ...describePlanProblems(warnings).map((warning) => `- ${warning}`),
        ]
      : []
    failOnProblems(
      [
        `The plan of ${story} breaks ${problems.length} rule(s) and cannot be approved. Correct plan.json, then run pr-tree plan render ${story} again`,
        ...warningLines,
        "Broken rules",
      ].join("\n"),
      describePlanProblems(problems),
      EXIT_CODE_RULE_BROKEN,
    )
    print(
      [
        `The plan of ${story} holds every rule: ${plan.leaves.length} leaf or leaves, ${briefedLeafIds.length} brief(s) written in ${path.join(planFolder, "briefs")}.`,
        ...warningLines,
        `Next: show the plan to the developer and apply their corrections. Once they approve it and give their authorization in their own words: pr-tree plan approve ${story} --authorization "<their words>".`,
      ].join("\n"),
    )
  },
}

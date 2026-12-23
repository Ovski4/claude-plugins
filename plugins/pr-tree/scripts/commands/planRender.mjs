// @ts-check
// pr-tree plan render <story> [--corrected <leaf>]…: checks the story's plan against the
// rules, lists every broken one, and writes the brief of each leaf and the index of the
// plans. The orchestrator runs it after each change of plan.json. --corrected names a
// leaf the developer corrected again: it is taken only while that correction waits in
// the inbox, so that no leaf they decided changes without words of theirs on record.
import { locateBriefsFolder, writeBriefs } from "../lib/briefFiles.mjs"
import { readBriefFixed } from "../lib/briefFixed.mjs"
import { readStandingRules } from "../lib/settings.mjs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { findApprovalState } from "../lib/approval.mjs"
import { readInboxItems } from "../lib/inbox.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { describePlanChange, findPlanChange } from "../lib/planChange.mjs"
import { writePlanIndex } from "../lib/planIndex.mjs"
import {
  readApprovedPlan,
  readPlanRender,
  renderPlan,
} from "../lib/planRender.mjs"
import { describePlanProblems } from "../lib/planRules.mjs"

/** @type {import("../cli.mjs").Command} */
export const planRenderCommand = {
  usage: "pr-tree plan render <story> [--corrected <leaf id>]…",
  argumentCount: 1,
  listOptions: ["corrected"],
  run([story], { currentFolder, homeFolder, print, listOptions }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    const briefFixed = readBriefFixed(mainCheckout)
    const correctedLeafIds = listOptions.corrected ?? []
    // A leaf the developer decided may be one they now drop: it is no longer in the plan.
    const idsOfLeavesToCorrect = [
      ...plan.leaves,
      ...(readPlanRender(planFolder)?.leavesDecidedByDeveloper ?? []),
    ].map((leaf) => leaf.id)
    const unknownLeafId = correctedLeafIds.find(
      (leafId) => !idsOfLeavesToCorrect.includes(leafId),
    )
    if (unknownLeafId !== undefined)
      throw new CommandFailure(
        `--corrected names the leaf "${unknownLeafId}", which the plan of ${story} neither has nor had among those the developer decided.`,
        EXIT_CODE_NOT_USABLE,
      )
    const correctionsToApply = readInboxItems(planFolder).filter(
      (item) =>
        item.type === "plan-correction" && item.consumedAt === undefined,
    )
    const idsOfLeavesNotCorrected = correctedLeafIds.filter(
      (leafId) => !correctionsToApply.some((item) => item.leaf === leafId),
    )
    failOnProblems(
      `--corrected is refused: a leaf the developer decided changes only on a new correction of theirs, and none waits in the inbox of ${story}`,
      idsOfLeavesNotCorrected.map(
        (leafId) =>
          `for the leaf ${leafId}: when they corrected it in the chat, record their words first with pr-tree inbox add ${story} --type plan-correction --leaf ${leafId} --words "<their words, unchanged>"; when they did not, undo your change of it, or ask them to correct the leaf in the page`,
      ),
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
      briefFixed,
      standingRules: readStandingRules(mainCheckout, homeFolder),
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
    const approvedPlan = readApprovedPlan(planFolder)
    const changeLines =
      approvedPlan && findApprovalState(plan) === "changed-since-approval"
        ? [
            `Since the plan the developer approved on ${approvedPlan.approval?.at}:`,
            ...describePlanChange(findPlanChange(approvedPlan, plan)).map(
              (line) => `- ${line}`,
            ),
          ]
        : []
    print(
      [
        `The plan of ${story} holds every rule: ${plan.leaves.length} leaf or leaves, ${briefedLeafIds.length} brief(s) written in ${locateBriefsFolder(planFolder)}.`,
        ...warningLines,
        ...changeLines,
        changeLines.length
          ? `Next: show the developer what changed. The leaves it does not touch can still be launched. Once they approve the change in their own words: pr-tree plan approve ${story} --change "<their words>", which keeps their authorization.`
          : `Next: show the plan to the developer and apply their corrections. Once they approve it and give their authorization in their own words: pr-tree plan approve ${story} --authorization "<their words>".`,
      ].join("\n"),
    )
  },
}

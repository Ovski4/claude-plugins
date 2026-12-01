// @ts-check
// pr-tree plan approve <story> --authorization "<the developer's words>": stamps the
// plan as approved and writes plan.md. The orchestrator runs it only when the developer
// said, in their own message, that they approve the plan and what they authorize the
// agents to do.
// TODO: approving from the page (--inbox <item>) is missing: it comes with the inbox.
import fs from "node:fs"
import path from "node:path"
import { buildApproval, hashPlan } from "../lib/approval.mjs"
import { writeBriefs } from "../lib/briefFiles.mjs"
import { readBriefFixed } from "../lib/briefFixed.mjs"
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  EXIT_CODE_RULE_BROKEN,
  failOnProblems,
} from "../lib/commandFailure.mjs"
import { readCommitPlansAreBuiltOn } from "../lib/gitFacts.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { writePlan } from "../lib/plan.mjs"
import { writePlanIndex } from "../lib/planIndex.mjs"
import {
  keepApprovedPlan,
  readPlanRender,
  renderPlan,
} from "../lib/planRender.mjs"
import { describePlanProblems } from "../lib/planRules.mjs"
import { readSpecsSources } from "../lib/planSources.mjs"
import { buildPlanSummary, PLAN_SUMMARY_FILE } from "../lib/planSummary.mjs"

/**
 * @param {Date} date
 * @returns {string} the day it is for the developer, "2026-11-26": the day they approve
 *   is the one of their clock, not the one in UTC
 */
const formatLocalDay = (date) =>
  [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part) => String(part).padStart(2, "0"))
    .join("-")

/** @type {import("../cli.mjs").Command} */
export const planApproveCommand = {
  usage:
    'pr-tree plan approve <story> --authorization "<the developer\'s own words>"',
  argumentCount: 1,
  options: ["authorization"],
  run([story], { currentFolder, print, options }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    const authorization = options.authorization?.trim()
    if (!authorization)
      throw new CommandFailure(
        `The developer's authorization is missing: give their own words with --authorization. Usage: ${planApproveCommand.usage}`,
        EXIT_CODE_NOT_USABLE,
      )
    // A fixed text that lost a slot is refused before anything is stamped.
    const briefFixed = readBriefFixed(mainCheckout)
    const render = readPlanRender(planFolder)
    if (render?.planHash !== hashPlan(plan))
      throw new CommandFailure(
        `plan.json ${render ? "changed since it was last rendered" : "was never rendered"}: run pr-tree plan render ${story} first, so that what is approved is what was checked.`,
        EXIT_CODE_NOT_USABLE,
      )
    // The rules also read the settings, the sources and the repo, which may have
    // changed since the render: they are checked again on what is there now.
    const { problems } = renderPlan({
      mainCheckout,
      planFolder,
      settings,
      plan,
      correctedLeafIds: [],
      now: new Date().toISOString(),
    })
    failOnProblems(
      `The plan of ${story} breaks ${problems.length} rule(s) and cannot be approved`,
      describePlanProblems(problems),
      EXIT_CODE_RULE_BROKEN,
    )
    const commit = readCommitPlansAreBuiltOn(mainCheckout, settings.mainBranch)
    if (commit === null)
      throw new CommandFailure(
        "The repo has no commit yet: a plan is approved for the code of a commit.",
        EXIT_CODE_NOT_USABLE,
      )
    const approvedPlan = {
      ...plan,
      approval: buildApproval({
        plan,
        via: "chat",
        authorization,
        today: formatLocalDay(new Date()),
        gitCommit: commit,
        specsSources: readSpecsSources(planFolder),
      }),
    }
    writePlan(planFolder, approvedPlan)
    keepApprovedPlan(planFolder, approvedPlan)
    fs.writeFileSync(
      path.join(planFolder, PLAN_SUMMARY_FILE),
      buildPlanSummary(approvedPlan, settings),
    )
    // The briefs quote the authorization: they are written again with it.
    writeBriefs({
      mainCheckout,
      planFolder,
      settings,
      plan: approvedPlan,
      briefFixed,
    })
    writePlanIndex(mainCheckout)
    print(
      [
        `The plan of ${story} is approved, with the developer's authorization: « ${authorization} »`,
        `Written: ${path.join(planFolder, PLAN_SUMMARY_FILE)}, and the brief of each leaf with the authorization.`,
        "Any change of plan.json from now on makes the plan a draft again, to render and approve again.",
      ].join("\n"),
    )
  },
}

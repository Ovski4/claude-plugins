// @ts-check
// pr-tree plan approve <story> --authorization "<the developer's words>", or --inbox
// <id> for an approval they gave in the page, kept in the inbox: stamps the
// plan as approved and writes plan.md. The orchestrator runs it only when the developer
// said, in their own message, that they approve the plan and what they authorize the
// agents to do.
import fs from "node:fs"
import path from "node:path"
import { buildApproval, hashPlan } from "../lib/approval.mjs"
import { writeBriefs } from "../lib/briefFiles.mjs"
import { readBriefFixed } from "../lib/briefFixed.mjs"
import { readPreferences } from "../lib/settings.mjs"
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
import { consumeInboxItem, findItemToActOn } from "../lib/inbox.mjs"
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
    'pr-tree plan approve <story> (--authorization "<the developer\'s own words>" | --inbox <the id of their approval in the inbox>)',
  argumentCount: 1,
  options: ["authorization", "inbox"],
  run([story], { currentFolder, homeFolder, print, options }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    // An approval given in the page waits in the inbox, with the hash of the plan the
    // page showed: it stands for that plan only.
    if (options.inbox !== undefined && options.authorization !== undefined)
      throw new CommandFailure(
        "An approval comes from the inbox or from the chat, not both: give --inbox or --authorization.",
        EXIT_CODE_NOT_USABLE,
      )
    const approvalInInbox =
      options.inbox === undefined
        ? undefined
        : findItemToActOn(planFolder, options.inbox, "plan-approved")
    if (options.inbox !== undefined && !approvalInInbox)
      throw new CommandFailure(
        `The inbox of ${story} has no approval "${options.inbox}" to act on: see pr-tree inbox list ${story}.`,
        EXIT_CODE_NOT_USABLE,
      )
    if (approvalInInbox && approvalInInbox.planHash !== hashPlan(plan))
      throw new CommandFailure(
        `plan.json changed since the developer approved it: their approval ${approvalInInbox.id} is of another plan. Render the plan, and ask them to read and approve it again.`,
        EXIT_CODE_NOT_USABLE,
      )
    const authorization = (
      approvalInInbox?.authorization ?? options.authorization
    )?.trim()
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
        via: approvalInInbox?.via ?? "chat",
        authorization,
        today: formatLocalDay(new Date()),
        gitCommit: commit,
        specsSources: readSpecsSources(planFolder),
      }),
    }
    writePlan(planFolder, approvedPlan)
    // Consumed as soon as the plan is stamped: whatever fails afterwards, the approval
    // is no longer something to act on.
    if (approvalInInbox)
      consumeInboxItem(planFolder, approvalInInbox.id, new Date().toISOString())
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
      standingRules: readPreferences(mainCheckout, homeFolder, settings)
        .standingRules,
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

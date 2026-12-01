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
import { readHeadCommit } from "../lib/gitFacts.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { writePlan } from "../lib/plan.mjs"
import { writePlanIndex } from "../lib/planIndex.mjs"
import { keepApprovedPlan, readPlanRender } from "../lib/planRender.mjs"
import { describePlanProblems } from "../lib/planRules.mjs"
import { readSpecsSources } from "../lib/planSources.mjs"
import { buildPlanSummary } from "../lib/planSummary.mjs"

const ISO_DAY_LENGTH = "2026-11-26".length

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
    failOnProblems(
      `The plan of ${story} breaks ${render.problems.length} rule(s) and cannot be approved`,
      describePlanProblems(render.problems),
      EXIT_CODE_RULE_BROKEN,
    )
    const commit = readHeadCommit(mainCheckout)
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
        today: new Date().toISOString().slice(0, ISO_DAY_LENGTH),
        gitCommit: commit,
        specsSources: readSpecsSources(planFolder),
      }),
    }
    writePlan(planFolder, approvedPlan)
    keepApprovedPlan(planFolder, approvedPlan)
    fs.writeFileSync(
      path.join(planFolder, "plan.md"),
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
        `Written: ${path.join(planFolder, "plan.md")}, and the brief of each leaf with the authorization.`,
        "Any change of plan.json from now on makes the plan a draft again, to render and approve again.",
      ].join("\n"),
    )
  },
}

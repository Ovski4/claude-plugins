// @ts-check
// A temporary repo whose story NC-1499 has its sources and the fixtures' plan, not
// approved: where the orchestrator stands once it filled plan.json.
import fs from "node:fs"
import path from "node:path"
import { buildPlan } from "./planFixtures.mjs"
import { createRepoToPlan } from "./repoToPlan.mjs"

/** @param {import("node:test").TestContext} testContext */
export function createRepoWithFilledPlan(testContext) {
  const { repo, approvedSpecs, planFolder } = createRepoToPlan(testContext)
  repo.runPrTree("", "plan", "init", "NC-1499", "--specs", approvedSpecs)
  const plan = buildPlan({ approval: undefined })
  /** @param {import("../../scripts/lib/plan.mjs").Plan} changedPlan */
  const writePlan = (changedPlan) =>
    repo.write(path.join(planFolder, "plan.json"), changedPlan)
  writePlan(plan)
  return {
    repo,
    planFolder,
    plan,
    writePlan,
    /** @param {string[]} words what follows "pr-tree plan" */
    runPlan: (...words) => repo.runPrTree("", "plan", ...words),
    /** @param {string} file from the plan folder */
    readJson: (file) =>
      JSON.parse(fs.readFileSync(path.join(planFolder, file), "utf8")),
    /** @param {string} file from the plan folder */
    readText: (file) => fs.readFileSync(path.join(planFolder, file), "utf8"),
  }
}

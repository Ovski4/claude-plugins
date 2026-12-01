// @ts-check
// A temporary repo ready for the plan of tests/fixtures/week-planning: the breakdown of
// a real story, with the repo's settings, the files its leaves modify and its approved
// specs.
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { createTemporaryRepo } from "./temporaryRepo.mjs"

const FIXTURE_FOLDER = fileURLToPath(
  new URL("../fixtures/week-planning", import.meta.url),
)

/** @returns {import("../../scripts/lib/plan.mjs").Plan} the plan as the orchestrator wrote it */
export const readWeekPlanningPlan = () =>
  JSON.parse(fs.readFileSync(path.join(FIXTURE_FOLDER, "plan.json"), "utf8"))

/**
 * A repo where `plan init` ran for the story, and plan.json holds its breakdown, not
 * rendered yet.
 * @param {import("node:test").TestContext} testContext
 */
export function createRepoWithWeekPlanningStory(testContext) {
  const repo = createTemporaryRepo(testContext)
  const plan = readWeekPlanningPlan()
  repo.write(
    ".pr-tree/settings.json",
    fs.readFileSync(path.join(FIXTURE_FOLDER, "settings.json"), "utf8"),
  )
  // The files the story modifies without creating them are in the repo before it.
  const createdPaths = plan.leaves.flatMap((leaf) =>
    leaf.owns.filter((owned) => owned.change === "create"),
  )
  for (const leaf of plan.leaves)
    for (const owned of leaf.owns)
      if (!createdPaths.some((created) => created.path === owned.path))
        repo.write(owned.path, "export {}\n")
  repo.commitAll("", "chore: the repo before the story")
  const story = plan.story.key
  const planFolder = path.join(repo.root, ".pr-tree/local/plans", story)
  /** @param {string[]} words what follows "pr-tree" */
  const run = (...words) => repo.runPrTree("", ...words)
  run(
    "plan",
    "init",
    story,
    "--title",
    plan.story.title,
    "--specs",
    path.join(FIXTURE_FOLDER, "specs/week-planning/specs.md"),
  )
  /** @param {import("../../scripts/lib/plan.mjs").Plan} changedPlan */
  const writePlan = (changedPlan) =>
    repo.write(path.join(planFolder, "plan.json"), changedPlan)
  writePlan(plan)
  return {
    repo,
    story,
    planFolder,
    plan,
    writePlan,
    run,
    /** @returns {import("../../scripts/lib/plan.mjs").Plan} plan.json as it is */
    readPlan: () =>
      JSON.parse(fs.readFileSync(path.join(planFolder, "plan.json"), "utf8")),
    /** @param {string} file from the plan folder */
    readText: (file) => fs.readFileSync(path.join(planFolder, file), "utf8"),
  }
}

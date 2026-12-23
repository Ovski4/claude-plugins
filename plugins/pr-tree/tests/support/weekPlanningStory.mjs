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

/** @typedef {import("../../scripts/lib/plan.mjs").Plan} Plan */
/** @typedef {import("../../scripts/lib/plan.mjs").Leaf} Leaf */

/**
 * @param {Plan} plan
 * @param {string} leafId
 * @param {Partial<Leaf> | ((leaf: Leaf) => Partial<Leaf>)} changes the fields of the leaf
 *   that change, or what works them out from the leaf
 * @returns {Plan} the plan with that leaf changed
 */
export const changeLeaf = (plan, leafId, changes) => ({
  ...plan,
  leaves: plan.leaves.map((leaf) =>
    leaf.id === leafId
      ? {
          ...leaf,
          ...(typeof changes === "function" ? changes(leaf) : changes),
        }
      : leaf,
  ),
})

/** @returns {Plan} the plan as the orchestrator wrote it */
const readWeekPlanningPlan = () =>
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
  const ownedFiles = plan.leaves.flatMap((leaf) => leaf.owns)
  const createdPaths = new Set(
    ownedFiles
      .filter((owned) => owned.change === "create")
      .map((owned) => owned.path),
  )
  for (const owned of ownedFiles)
    if (!createdPaths.has(owned.path)) repo.write(owned.path, "export {}\n")
  repo.commitAll("", "chore: the repo before the story")
  const storyKey = plan.story.key
  const planFolder = path.join(repo.root, ".pr-tree/local/plans", storyKey)
  /** @param {string[]} words what follows "pr-tree" */
  const run = (...words) => repo.runPrTree("", ...words)
  run(
    "plan",
    "init",
    storyKey,
    "--title",
    plan.story.title,
    "--specs",
    path.join(FIXTURE_FOLDER, "specs/week-planning/specs.md"),
  )
  /** @param {Plan} changedPlan */
  const writePlan = (changedPlan) =>
    repo.write(path.join(planFolder, "plan.json"), changedPlan)
  writePlan(plan)
  return {
    repo,
    storyKey,
    planFolder,
    plan,
    writePlan,
    run,
    /** @returns {Plan} plan.json as it is */
    readPlan: () =>
      JSON.parse(fs.readFileSync(path.join(planFolder, "plan.json"), "utf8")),
    /** @param {string} file from the plan folder */
    readText: (file) => fs.readFileSync(path.join(planFolder, file), "utf8"),
  }
}

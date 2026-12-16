// @ts-check
// A temporary repo ready for a plan: settings with a package and a tool, the file the
// fixtures' plan modifies, and specs files beside the repo.
import path from "node:path"
import { APPROVED_SPECS_TEXT, DRAFT_SPECS_TEXT } from "./specsFixtures.mjs"
import { createTemporaryRepo } from "./temporaryRepo.mjs"

/**
 * A repo whose settings declare a package and a tool, with one approved specs file and
 * one draft beside it.
 * @param {import("node:test").TestContext} testContext
 */
export function createRepoToPlan(testContext) {
  const repo = createTemporaryRepo(testContext)
  repo.write(
    "services/frontend/src/dayTimeline.tsx",
    "export const hours = 24\n",
  )
  repo.write(".pr-tree/settings.json", {
    packages: { frontend: { path: "services/frontend" } },
    exclusiveResources: ["e2e-stack"],
    tools: {
      "claude-code": {
        steps: { simplify: "/simplify", review: "/code-review medium" },
      },
    },
    defaultTool: "claude-code",
  })
  repo.commitAll("", "chore: the repo before the story")
  const specsFolder = path.join(path.dirname(repo.root), "specs")
  repo.write(
    path.join(specsFolder, "editor-modes/specs.md"),
    APPROVED_SPECS_TEXT,
  )
  repo.write(path.join(specsFolder, "week-view/specs.md"), DRAFT_SPECS_TEXT)
  return {
    repo,
    approvedSpecs: path.join(specsFolder, "editor-modes/specs.md"),
    draftSpecs: path.join(specsFolder, "week-view/specs.md"),
    planFolder: path.join(repo.root, ".pr-tree/local/plans/NC-1499"),
  }
}

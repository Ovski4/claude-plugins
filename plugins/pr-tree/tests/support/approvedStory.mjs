// @ts-check
// A story planned and approved with the real commands, no leaf launched yet: where the
// orchestrator stands when the loop starts. The clone has a folder beside it as its
// remote, which holds the story's feature branch, so that `pr-tree launch` can start a
// leaf. GitHub is asked again at every reading of the state.
import assert from "node:assert/strict"
import path from "node:path"
import { createRepoWithFilledPlan } from "./repoWithPlan.mjs"

/**
 * @param {import("node:test").TestContext} testContext
 */
export function createRepoWithApprovedStory(testContext) {
  const repoWithPlan = createRepoWithFilledPlan(testContext)
  const { repo, runPlan } = repoWithPlan
  /** @param {ReturnType<typeof repo.runPrTree>} outcome */
  const mustPass = ({ exitCode, errorOutput }) =>
    assert.equal(exitCode, 0, errorOutput)
  repo.write(".pr-tree/settings.json", {
    packages: {
      frontend: {
        path: "services/frontend",
        setup: ["echo installed > setup.log"],
        checks: ["test -f services/frontend/src/planning.ts"],
      },
    },
    tools: {
      "claude-code": {
        steps: { simplify: "/simplify", review: "/code-review medium" },
      },
    },
    defaultTool: "claude-code",
    github: { pollSeconds: 0 },
  })
  repo.commitAll("", "chore: what sets a worktree up and checks it")
  const remote = path.join(path.dirname(repo.root), "remote.git")
  repo.git("", "init", "--quiet", "--bare", remote)
  repo.git("", "remote", "add", "origin", remote)
  repo.git("", "push", "--quiet", "origin", "main")
  mustPass(runPlan("render", "NC-1499"))
  mustPass(
    runPlan(
      "approve",
      "NC-1499",
      "--authorization",
      "For this plan only, I authorize the agents to commit, push and open draft PRs.",
    ),
  )
  mustPass(repo.runPrTree("", "branch", "NC-1499"))
  return { ...repoWithPlan, remote, mustPass }
}

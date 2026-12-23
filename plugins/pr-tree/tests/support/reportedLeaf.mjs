// @ts-check
// A story taken with the real commands from its plan to the agent's last acts: the plan
// of two leaves is rendered and approved, the leaf 4.2 is launched, and its agent
// records every step before the pull request (tests/agentJourney.test.mjs checks the
// answer of each). The test decides when the pull request opens and the report comes.
import assert from "node:assert/strict"
import path from "node:path"
import {
  launchLeafInItsWorktree,
  openPullRequestOfLaunchedLeaf,
  LEAF_BRANCH,
} from "./launchedLeaf.mjs"
import {
  EVIDENCE_OF_SCREEN_QUESTION,
  registerImageOfScreenQuestion,
} from "./questionFixtures.mjs"
import { createRepoWithFilledPlan } from "./repoWithPlan.mjs"
import { buildReportOfNc1435 } from "./sessionFixtures.mjs"

// The leaf changes the interface: its pull request shows a capture of it.
export const PULL_REQUEST_BODY =
  "## What\n\nThe compact day timeline.\n\n![week](https://example.com/week.png)\n"

/**
 * @param {import("node:test").TestContext} testContext
 * @returns {{ repo: import("./temporaryRepo.mjs").TemporaryRepo, openPullRequestAndReport: (reportChanges?: Partial<import("../../scripts/lib/report.mjs").Report>, options?: { isChecked?: boolean }) => void }}
 *   the repo with the gate of the leaf 4.2 open; `openPullRequestAndReport` plays the
 *   agent's last acts (its draft pull request, then its report, which asks no question
 *   unless the test gives some, each then showing what a question of a leaf with a
 *   screen must), then the orchestrator's check of them, unless
 *   `isChecked` is false. GitHub is asked again
 *   at every reading of the state
 */
export function createRepoWithLeafReadyForItsPullRequest(testContext) {
  const { repo, planFolder, runPlan } = createRepoWithFilledPlan(testContext)
  /** @param {ReturnType<typeof repo.runPrTree>} outcome */
  const mustPass = ({ exitCode, errorOutput }) =>
    assert.equal(exitCode, 0, errorOutput)
  repo.write(".pr-tree/settings.json", {
    packages: {
      frontend: {
        path: "services/frontend",
        setup: ["echo installed > setup.log"],
        checks: ["test -f services/frontend/src/dayTimeline.test.tsx"],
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
  mustPass(runPlan("render", "NC-1499"))
  mustPass(
    runPlan(
      "approve",
      "NC-1499",
      "--authorization",
      "For this plan only, I authorize the agents to commit, push and open draft PRs.",
    ),
  )
  const worktree = launchLeafInItsWorktree(repo, planFolder)
  const source = path.join(worktree, "services/frontend/src")
  /** @param {string[]} words what follows "pr-tree", run from the leaf's worktree */
  const runAsAgent = (...words) => mustPass(repo.runPrTree(worktree, ...words))

  runAsAgent("run", "setup")
  const capturesFolder = path.join(path.dirname(repo.root), "captures")
  repo.write(path.join(capturesFolder, "week.png"), "week before")
  runAsAgent("capture", "before", capturesFolder)
  repo.write(path.join(source, "dayTimeline.tsx"), "export const hours = 12\n")
  repo.write(path.join(source, "dayTimeline.test.tsx"), "one\ntwo\n")
  const leafCommit = repo.commitAll(
    worktree,
    "feat(frontend): compact day timeline | NC-1520",
  )
  runAsAgent("run", "checks")
  runAsAgent("run", "smoke")
  const findingsFile = path.join(path.dirname(repo.root), "findings.json")
  for (const step of ["simplify", "review"]) {
    repo.write(findingsFile, {
      step,
      target: {
        base: repo.git("", "rev-parse", "feature/NC-1520"),
        head: leafCommit,
      },
      findings: [],
    })
    runAsAgent("findings", step, findingsFile)
  }
  runAsAgent("gate")

  return {
    repo,
    openPullRequestAndReport(reportChanges = {}, { isChecked = true } = {}) {
      openPullRequestOfLaunchedLeaf(repo, { body: PULL_REQUEST_BODY })
      const reportFile = path.join(path.dirname(repo.root), "report.json")
      repo.write(reportFile, {
        ...buildReportOfNc1435(),
        // 3 lines, 2 of them in a test file counted half.
        diffLines: 2,
        findings: {
          simplify: { kept: 0, skipped: 0 },
          review: { kept: 0, skipped: 0 },
        },
        filesTouched: [
          "services/frontend/src/dayTimeline.test.tsx",
          "services/frontend/src/dayTimeline.tsx",
        ],
        ...reportChanges,
        questions: (reportChanges.questions ?? []).map((question) => ({
          ...EVIDENCE_OF_SCREEN_QUESTION,
          ...question,
        })),
      })
      registerImageOfScreenQuestion(repo, worktree)
      runAsAgent("report", reportFile)
      if (!isChecked) return
      // The orchestrator reads what the report cannot prove, and says so.
      const checkFile = path.join(path.dirname(repo.root), "check.json")
      repo.write(checkFile, {
        head: repo.git("", "rev-parse", LEAF_BRANCH),
        riskyDiffsRead: ["services/frontend/src/dayTimeline.tsx"],
        drawingDepartures: "none",
      })
      mustPass(repo.runPrTree("", "check", "4.2", "--file", checkFile))
    },
  }
}

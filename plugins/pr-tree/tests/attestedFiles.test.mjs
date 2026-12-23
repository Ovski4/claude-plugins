// @ts-check
// The commands that accept what an agent wrote, run as processes from the leaf's
// worktree: findings and report.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { readAcceptedFindings } from "../scripts/lib/findings.mjs"
import { readAcceptedReport } from "../scripts/lib/report.mjs"
import { buildCheckRun, writeGithubAnswers } from "./support/githubFixtures.mjs"
import {
  createRepoWithLaunchedLeaf,
  openPullRequestOfLaunchedLeaf,
} from "./support/launchedLeaf.mjs"
import { ISO_TIME } from "./support/temporaryRepo.mjs"
import {
  EVIDENCE_OF_SCREEN_QUESTION,
  registerImageOfScreenQuestion,
} from "./support/questionFixtures.mjs"
import { buildReportOfNc1435 } from "./support/sessionFixtures.mjs"

const FEATURE_SUBJECT = "feat(frontend): compact day timeline | NC-1520"
const SIMPLIFY_SUBJECT =
  "refactor(frontend): name the number of hours | NC-1520"

/**
 * A leaf whose agent wrote its code in one commit, then kept one finding of its
 * simplify step in a second one.
 * @param {import("node:test").TestContext} testContext
 */
function createLeafWithTwoCommits(testContext) {
  const leaf = createRepoWithLaunchedLeaf(testContext)
  const { repo, worktree } = leaf
  const source = path.join(worktree, "services/frontend/src")
  repo.write(path.join(source, "dayTimeline.tsx"), "export const hours = 12\n")
  repo.write(path.join(source, "dayTimeline.test.tsx"), "one\ntwo\n")
  const featureCommit = repo.commitAll(worktree, FEATURE_SUBJECT)
  repo.write(path.join(source, "dayTimeline.tsx"), "export const HOURS = 12\n")
  const simplifyCommit = repo.commitAll(worktree, SIMPLIFY_SUBJECT)
  const simplifyFindings = {
    step: "simplify",
    target: {
      base: repo.git("", "rev-parse", "feature/NC-1520"),
      head: featureCommit,
    },
    findings: [
      {
        title: "The number of hours has no name.",
        decision: "kept",
        commit: { sha: simplifyCommit.slice(0, 9), subject: SIMPLIFY_SUBJECT },
      },
      {
        title: "The test could use a table.",
        decision: "skipped",
        reason: "Two cases only.",
      },
    ],
  }
  return { ...leaf, featureCommit, simplifyCommit, simplifyFindings }
}

test("findings accepts a file whose commits are on the branch and keeps it as the step's proof", (testContext) => {
  const { repo, worktree, leafFolder, simplifyCommit, simplifyFindings } =
    createLeafWithTwoCommits(testContext)
  assert.equal(readAcceptedFindings(leafFolder, "simplify"), null)
  repo.write(path.join(worktree, "simplify.json"), simplifyFindings)
  assert.deepEqual(
    repo.runPrTree(worktree, "findings", "simplify", "simplify.json"),
    {
      exitCode: 0,
      output:
        "Findings of simplify accepted for the leaf 4.2: 1 kept, one commit each; 1 skipped; 0 left as a question. If a commit came after the last pr-tree run checks, run it again before pr-tree gate.\n",
      errorOutput: "",
    },
  )
  const accepted = readAcceptedFindings(leafFolder, "simplify")
  assert.match(accepted?.acceptedAt ?? "", ISO_TIME)
  assert.deepEqual(accepted?.findingsFile, simplifyFindings)

  // A review that found nothing.
  repo.write(path.join(worktree, "review.json"), {
    step: "review",
    target: { ...simplifyFindings.target, head: simplifyCommit },
    findings: [],
  })
  assert.equal(
    repo.runPrTree(
      path.join(worktree, "services"),
      "findings",
      "review",
      "../review.json",
    ).output,
    "Findings of review accepted for the leaf 4.2: 0 kept; 0 skipped; 0 left as a question.\n",
  )
})

test("findings is refused with code 3 and every broken rule, and with code 2 when it cannot run", (testContext) => {
  const { repo, worktree, leafFolder, simplifyFindings } =
    createLeafWithTwoCommits(testContext)
  repo.write(path.join(worktree, "simplify.json"), {
    ...simplifyFindings,
    // The review was run from the main checkout: it saw nothing of the leaf.
    target: { base: repo.git("", "rev-parse", "main"), head: "0123456789" },
    findings: [{ title: "Nothing to keep.", decision: "skipped" }],
  })
  const refused = repo.runPrTree(
    worktree,
    "findings",
    "simplify",
    "simplify.json",
  )
  assert.equal(refused.exitCode, 3)
  assert.equal(
    refused.errorOutput,
    'simplify.json is refused:\n- "target.head" must be a commit of the leaf\'s branch\n- "findings[0]": "reason" is required when the decision is skipped, unless "decidedInBrief" is true\n',
  )
  assert.equal(readAcceptedFindings(leafFolder, "simplify"), null)

  assert.deepEqual(
    repo.runPrTree(worktree, "findings", "simplify", "missing.json"),
    {
      exitCode: 2,
      output: "",
      errorOutput: `${worktree}/missing.json does not exist.\n`,
    },
  )
  assert.deepEqual(
    repo.runPrTree(worktree, "findings", "lint", "simplify.json"),
    {
      exitCode: 2,
      output: "",
      errorOutput: "Usage: pr-tree findings <simplify|review> <file>\n",
    },
  )
  repo.write(".pr-tree/settings.json", {
    steps: { simplify: { enabled: false } },
  })
  assert.deepEqual(
    repo.runPrTree(worktree, "findings", "simplify", "simplify.json"),
    {
      exitCode: 2,
      output: "",
      errorOutput:
        "The repo turned the step simplify off: the leaf 4.2 has no findings to register for it.\n",
    },
  )
})

test("report compares the agent's report with the diff and the findings, then keeps it", (testContext) => {
  const { repo, worktree, leafFolder, simplifyFindings } =
    createLeafWithTwoCommits(testContext)
  registerImageOfScreenQuestion(repo, worktree)
  const report = {
    ...buildReportOfNc1435(),
    // The leaf has a screen: each question shows it, and the design it is about.
    questions: buildReportOfNc1435().questions.map((question) => ({
      ...question,
      ...EVIDENCE_OF_SCREEN_QUESTION,
    })),
    // 3 lines, 2 of them in a test file counted half.
    diffLines: 2,
    findings: {
      simplify: { kept: 1, skipped: 1 },
      review: { kept: 0, skipped: 0 },
    },
    filesTouched: [
      "services/frontend/src/dayTimeline.test.tsx",
      "services/frontend/src/dayTimeline.tsx",
    ],
  }
  repo.write(path.join(worktree, "report.json"), { ...report, diffLines: 300 })
  assert.deepEqual(repo.runPrTree(worktree, "report", "report.json"), {
    exitCode: 3,
    output: "",
    errorOutput:
      'report.json is refused:\n- the leaf\'s branch has no pull request on GitHub: open the draft PR before the report, or, when you cannot open it, say why in "stoppedBeforePr" and ask the developer what to do in "questions"\n- "diffLines" is 300, and the leaf\'s diff counts 2 weighted added or modified lines (pr-tree lines)\n- no findings file was accepted for simplify: register it first (pr-tree findings simplify <file>)\n- no findings file was accepted for review: register it first (pr-tree findings review <file>)\n',
  })
  assert.equal(readAcceptedReport(leafFolder), null)
  assert.deepEqual(repo.runPrTree(worktree, "report", "missing.json"), {
    exitCode: 2,
    output: "",
    errorOutput: `${worktree}/missing.json does not exist.\n`,
  })

  repo.write(path.join(worktree, "simplify.json"), simplifyFindings)
  repo.runPrTree(worktree, "findings", "simplify", "simplify.json")
  // The repo turned the review off: the report is not compared with a review's findings.
  repo.write(".pr-tree/settings.json", {
    steps: { review: { enabled: false } },
  })
  repo.write(path.join(worktree, "report.json"), report)
  // GitHub cannot be read: the report is neither refused nor kept.
  writeGithubAnswers(repo, { failure: "gh: HTTP 502: Bad Gateway" })
  assert.deepEqual(repo.runPrTree(worktree, "report", "report.json"), {
    exitCode: 2,
    output: "",
    errorOutput:
      "GitHub could not be read, so the report cannot be compared with the leaf's pull request: gh: HTTP 502: Bad Gateway. Run pr-tree report report.json again.\n",
  })
  assert.equal(readAcceptedReport(leafFolder), null)

  // An answer of GitHub the code cannot read is a mistake of the code: the agent is not
  // told to try again.
  writeGithubAnswers(repo, { pullRequests: { "NC-1520-day-timeline": [{}] } })
  const unreadableAnswer = repo.runPrTree(worktree, "report", "report.json")
  assert.equal(unreadableAnswer.exitCode, 1)
  assert.doesNotMatch(unreadableAnswer.errorOutput, /again/)

  // The agent opened its draft: the report is accepted, and answered with the leaf in
  // five lines the script composed itself.
  openPullRequestOfLaunchedLeaf(repo, {
    checks: [
      buildCheckRun("lint", "SUCCESS"),
      buildCheckRun("storybook", "FAILURE"),
    ],
  })
  assert.deepEqual(repo.runPrTree(worktree, "report", "report.json"), {
    exitCode: 0,
    output: `Report accepted for the leaf 4.2. It was your last act: stop here.
PR: https://github.com/example-org/navixis/pull/2105 (draft, into feature/NC-1520); its step is done
Size: 2 weighted added or modified lines (3 raw, of which 2 at weight 0.5) (target 300, limit 400)
Checks: waiting on the last commit; CI of the PR: failed (storybook)
Smoke run: waiting on the last commit
Decisions for the developer: ${report.questions.map((question) => `${question.id}: ${question.text}`).join(" · ")}
`,
    errorOutput: "",
  })
  const accepted = readAcceptedReport(leafFolder)
  assert.match(accepted?.acceptedAt ?? "", ISO_TIME)
  assert.deepEqual(accepted?.report, report)
  assert.equal(fs.existsSync(path.join(leafFolder, "report.json")), true)
})

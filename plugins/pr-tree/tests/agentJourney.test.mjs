// @ts-check
// The acceptance of the core: from its worktree, an agent records every step it does
// before and after the PR, the gate refuses a missing step, and status prints the
// leaf's checklist. Every command runs as a real process.
import { listLeavesOfState } from "../scripts/lib/computeState.mjs"
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { listStateOfEachStep } from "./support/leafFactsFixtures.mjs"
import {
  createRepoWithLaunchedLeaf,
  openPullRequestOfLaunchedLeaf,
} from "./support/launchedLeaf.mjs"
import {
  EVIDENCE_OF_SCREEN_QUESTION,
  registerImageOfScreenQuestion,
} from "./support/questionFixtures.mjs"
import { buildReportOfNc1435 } from "./support/sessionFixtures.mjs"

/**
 * The state of each step of the leaf 4.2, as `status --json` gives it.
 * @param {import("./support/temporaryRepo.mjs").TemporaryRepo} repo
 * @param {string} folder where the command runs
 */
function readStepStates(repo, folder) {
  const { exitCode, output } = repo.runPrTree(
    folder,
    "status",
    "NC-1499",
    "--json",
  )
  assert.equal(exitCode, 0)
  /** @type {import("../scripts/lib/computeState.mjs").State} */
  const state = JSON.parse(output)
  const leafState = listLeavesOfState(state).find((leaf) => leaf.id === "4.2")
  assert.ok(leafState)
  return listStateOfEachStep(leafState)
}

test("an agent records its steps one by one; the gate opens only when all those before the PR are done", (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext)
  const source = path.join(worktree, "services/frontend/src")

  const closedGate = repo.runPrTree(worktree, "gate")
  assert.equal(closedGate.exitCode, 3)
  assert.equal(
    closedGate.errorOutput,
    `The gate is closed for the leaf 4.2: do not open the PR:
- [>] 1. Worktree setup (setup): running, observed by command. To do: run pr-tree run setup.
- [ ] 2. "Before" captures (captures-before): waiting, observed by file. To do: register them with pr-tree capture before <folder>, which is only possible before the leaf changes a file.
- [ ] 3. Code and tests (code): waiting, observed by git; 0 commit(s), 0 added or modified lines (target 300, limit 400, without **/*.css). To do: commit the leaf's code under the line limit, then run pr-tree run checks.
- [ ] 4. Checks (checks): waiting, observed by command. To do: run pr-tree run checks on the last commit, and fix what fails.
- [ ] 5. Smoke run (smoke): waiting, observed by command. To do: run pr-tree run smoke on the last commit, and fix what fails.
- [ ] 6. Simplification (simplify): waiting, attested by file. To do: register its findings with pr-tree findings simplify <file>.
- [ ] 7. Code review (review): waiting, attested by file. To do: register its findings with pr-tree findings review <file>.
`,
  )

  // Steps 1 and 2: the setup, then the captures, before any edit.
  assert.equal(repo.runPrTree(worktree, "run", "setup").exitCode, 0)
  repo.write(
    path.join(path.dirname(repo.root), "captures/week.png"),
    "week before",
  )
  assert.equal(
    repo.runPrTree(worktree, "capture", "before", "../captures").exitCode,
    0,
  )
  assert.deepEqual(
    [
      readStepStates(repo, "").setup,
      readStepStates(repo, "")["captures-before"],
      readStepStates(repo, "").code,
    ],
    ["done", "done", "running"],
  )

  // Steps 3 to 5: the code in a commit, then the checks and the smoke run on it.
  repo.write(path.join(source, "dayTimeline.tsx"), "export const hours = 12\n")
  repo.write(path.join(source, "dayTimeline.test.tsx"), "one\ntwo\n")
  const featureCommit = repo.commitAll(
    worktree,
    "feat(frontend): compact day timeline | NC-1520",
  )
  assert.equal(repo.runPrTree(worktree, "run", "checks").exitCode, 0)
  assert.equal(repo.runPrTree(worktree, "run", "smoke").exitCode, 0)

  // Steps 6 and 7: one finding kept in its own commit, a review that finds nothing.
  assert.equal(
    repo.runPrTree(worktree, "step", "simplify", "start").exitCode,
    0,
  )
  assert.equal(readStepStates(repo, worktree).simplify, "running")
  repo.write(path.join(source, "dayTimeline.tsx"), "export const HOURS = 12\n")
  const simplifySubject =
    "refactor(frontend): name the number of hours | NC-1520"
  const simplifyCommit = repo.commitAll(worktree, simplifySubject)
  const target = {
    base: repo.git("", "rev-parse", "feature/NC-1520"),
    head: featureCommit,
  }
  repo.write(path.join(worktree, "simplify.json"), {
    step: "simplify",
    target,
    findings: [
      {
        title: "The number of hours has no name.",
        decision: "kept",
        commit: { sha: simplifyCommit, subject: simplifySubject },
      },
    ],
  })
  repo.write(path.join(worktree, "review.json"), {
    step: "review",
    target: { ...target, head: simplifyCommit },
    findings: [],
  })
  assert.equal(
    repo.runPrTree(worktree, "findings", "simplify", "simplify.json").exitCode,
    0,
  )
  assert.equal(
    repo.runPrTree(worktree, "findings", "review", "review.json").exitCode,
    0,
  )

  // The finding's commit came after the checks and the smoke run: the gate asks for
  // both again.
  assert.deepEqual(repo.runPrTree(worktree, "gate"), {
    exitCode: 3,
    output: "",
    errorOutput:
      "The gate is closed for the leaf 4.2: do not open the PR:\n- [ ] 4. Checks (checks): waiting, observed by command; to run again: 1 commit(s) since the last run. To do: run pr-tree run checks on the last commit, and fix what fails.\n- [ ] 5. Smoke run (smoke): waiting, observed by command; to run again: 1 commit(s) since the last run. To do: run pr-tree run smoke on the last commit, and fix what fails.\n",
  })
  assert.equal(repo.runPrTree(worktree, "run", "checks").exitCode, 0)
  assert.equal(repo.runPrTree(worktree, "run", "smoke").exitCode, 0)

  // An edit left uncommitted would not be in the PR.
  repo.write(path.join(source, "dayTimeline.tsx"), "export const HOURS = 24\n")
  assert.deepEqual(repo.runPrTree(worktree, "gate"), {
    exitCode: 3,
    output: "",
    errorOutput:
      "The gate is closed for the leaf 4.2: do not open the PR:\n- A tracked file holds an edit that is not committed: the PR would not hold it. Commit it or discard it, then run again what is recorded for a commit: pr-tree run checks, and pr-tree run smoke when the leaf has a smoke step.\n",
  })
  repo.git(worktree, "checkout", "--quiet", ".")
  // The files the agent wrote for pr-tree are not tracked: the gate names them, since a
  // file the leaf needs could be among them.
  assert.deepEqual(repo.runPrTree(worktree, "gate"), {
    exitCode: 0,
    output: `The gate is open for the leaf 4.2 on ${simplifyCommit.slice(0, 9)}: every step before the PR is done. Open the draft PR.\nGit does not track these files, so the PR will not hold them: review.json, simplify.json. Commit those the leaf needs, then run pr-tree run checks and pr-tree gate again.\n`,
    errorOutput: "",
  })
  fs.rmSync(path.join(worktree, "review.json"))
  fs.rmSync(path.join(worktree, "simplify.json"))
  assert.equal(
    repo.runPrTree(worktree, "gate").output,
    `The gate is open for the leaf 4.2 on ${simplifyCommit.slice(0, 9)}: every step before the PR is done. Open the draft PR.\n`,
  )

  // Step 10: the report, the agent's last act.
  registerImageOfScreenQuestion(repo, worktree)
  repo.write(path.join(worktree, "report.json"), {
    ...buildReportOfNc1435(),
    // The leaf has a screen: each question shows it, and the design it is about.
    questions: buildReportOfNc1435().questions.map((question) => ({
      ...question,
      ...EVIDENCE_OF_SCREEN_QUESTION,
    })),
    // 3 lines, 2 of them in a test file counted half.
    diffLines: 2,
    findings: {
      simplify: { kept: 1, skipped: 0 },
      review: { kept: 0, skipped: 0 },
    },
    filesTouched: [
      "services/frontend/src/dayTimeline.test.tsx",
      "services/frontend/src/dayTimeline.tsx",
    ],
  })
  openPullRequestOfLaunchedLeaf(repo)
  assert.equal(repo.runPrTree(worktree, "report", "report.json").exitCode, 0)

  assert.deepEqual(readStepStates(repo, ""), {
    setup: "done",
    "captures-before": "done",
    code: "done",
    checks: "done",
    smoke: "done",
    simplify: "done",
    review: "done",
    pr: "done",
    "captures-pr": "waiting",
    report: "done",
    ci: "done",
    "orchestrator-check": "waiting",
    // The report asked a question: the review waits for its answer.
    "developer-review": "waiting",
    merged: "waiting",
  })
  const status = repo.runPrTree("", "status", "NC-1499")
  assert.equal(status.exitCode, 0)
  assert.match(
    status.output,
    /^NC-1499: FLOW regulation editor: planning mode; plan approved on 2026-11-26; tool claude-code\n2 leaves: 0 merged, 0 with an agent at work, 1 waiting for you; 0 of 2 slot\(s\) taken; 1 drift\(s\) from the plan\n\nYour move, in this order:\n {2}1\. answer the question 4\.2\/1 of the leaf 4\.2: Should DeviceLastStatus stay in the list of history tables to erase\? \(0: Keep it as a fallback; 1: Drop it from the list; 2: First check whether rows are really left behind in the local stack\)\n {2}2\. answer the question 4\.2\/2 of the leaf 4\.2: .*\n {2}3\. pick the leaves to launch, 2 at most: 4\.1\n\nFeature branch feature\/NC-1520 \(NC-1520\): 2 leaves\n/,
  )
  assert.match(
    status.output,
    /\nLeaf 4\.1: Planning types \(contract, NC-1520, lane Week view\); about 60 lines expected, target 300, limit 400; not launched; status launchable\n/,
  )
  assert.match(
    status.output,
    /\nLeaf 4\.2: Compact day timeline \(ui, NC-1520, lane Week view\); 2 weighted lines \(3 raw, of which 2 at weight 0\.5\), target 300, limit 400; agent started 2026-11-26T09:12:00\.000Z, reported; status question\n {2}\[x\] 1\. Worktree setup \(setup\): done, observed by command; 1 command\(s\) passed in \d+ s\n {2}\[x\] 2\. "Before" captures \(captures-before\): done, observed by file; 1 capture\(s\), taken before the first changed file\n {2}\[x\] 3\. Code and tests \(code\): done, observed by git; 2 commit\(s\), 2 weighted added or modified lines \(3 raw, of which 2 at weight 0\.5\) \(target 300, limit 400, without \*\*\/\*\.css\)\n {2}\[x\] 4\. Checks \(checks\): done, observed by command; 1 command\(s\) passed in \d+ s\n {2}\[x\] 5\. Smoke run \(smoke\): done, observed by command; 1 command\(s\) passed in \d+ s\n {2}\[x\] 6\. Simplification \(simplify\): done, attested by file; 1 kept, one commit each; 0 skipped; 0 left as a question; commits cross-checked on the branch\n/,
  )
})

test("status is refused for a story without a plan, and when it is called without a story", (testContext) => {
  const { repo } = createRepoWithLaunchedLeaf(testContext)
  assert.deepEqual(repo.runPrTree("", "status", "../NC-1499"), {
    exitCode: 2,
    output: "",
    errorOutput:
      'No plan for the story "../NC-1499". Stories with a plan: NC-1499.\n',
  })
  assert.deepEqual(repo.runPrTree("", "status"), {
    exitCode: 2,
    output: "",
    errorOutput: "Usage: pr-tree status <story> [--json]\n",
  })
})

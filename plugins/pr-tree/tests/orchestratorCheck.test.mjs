// @ts-check
// The orchestrator's check: pr-tree check run as a process on a story taken to its
// agent's report, and the rules of check.json on leaves built by hand.
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import {
  checkCheckText,
  describeWhatToCheck,
  readAcceptedCheck,
} from "../scripts/lib/orchestratorCheck.mjs"
import {
  buildPrFacts,
  buildReviewThread,
  writeGithubAnswers,
} from "./support/githubFixtures.mjs"
import { openPullRequestOfLaunchedLeaf } from "./support/launchedLeaf.mjs"
import { ASKED_QUESTION, buildQuestion } from "./support/questionFixtures.mjs"
import {
  createRepoWithLeafReadyForItsPullRequest,
  PULL_REQUEST_BODY,
} from "./support/reportedLeaf.mjs"
import {
  buildReportOfNc1435,
  NC_1435_GIT_FACTS,
} from "./support/sessionFixtures.mjs"

const PR_HEAD = "10e7f9c91a7209a0f723fccf607189070c7a786a"

test("check prints what the orchestrator has to read, then accepts a check.json of the pull request as it is; a later commit asks for a new one", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  /** @param {string[]} words what follows "pr-tree check" */
  const check = (...words) => {
    const { exitCode, output, errorOutput } = repo.runPrTree(
      "",
      "check",
      ...words,
    )
    return `${exitCode} ${output}${errorOutput}`
  }
  assert.deepEqual(
    [check("4.1"), check("4.2")],
    [
      "2 The leaf 4.1 of NC-1499 cannot be checked now:\n- it was never launched\n",
      "2 The leaf 4.2 of NC-1499 cannot be checked now:\n- its agent has not reported\n- its branch has no pull request\n",
    ],
  )

  openPullRequestAndReport(
    { questions: [ASKED_QUESTION] },
    { isChecked: false },
  )
  const branchHead = repo.git("", "rev-parse", "NC-1520-day-timeline")
  const printed = check("4.2")
  assert.match(
    printed.replaceAll(branchHead, PR_HEAD),
    /^0 What to check of the leaf 4\.2 « Compact day timeline », beside its report:\nPull request #2105, at 10e7f9c91a7209a0f723fccf607189070c7a786a: https:\/\/github\.com\/example-org\/navixis\/pull\/2105\nExisting files the leaf changed, each to read:\n {2}- services\/frontend\/src\/dayTimeline\.tsx: git -C '\S+' diff -M [0-9a-f]{40}\.\.10e7f9c91a7209a0f723fccf607189070c7a786a -- 'services\/frontend\/src\/dayTimeline\.tsx'\n/,
  )
  assert.match(
    printed.replaceAll(branchHead, PR_HEAD),
    /\nIts questions for the developer:\n {2}- 4\.2\/1 \(open\): Keep the 24 columns on a phone\?\nNext: write check\.json \(\{ "head": "10e7f9c91a7209a0f723fccf607189070c7a786a", /,
  )
  const readStepStates = () => {
    const { steps, status } = JSON.parse(
      repo.runPrTree("", "status", "NC-1499", "--json").output,
    ).groups[0].leaves[1]
    /** @param {string} stepId */
    const stateOf = (stepId) =>
      steps.find((/** @type {{ id: string }} */ step) => step.id === stepId)
        .state
    return [stateOf("orchestrator-check"), stateOf("developer-review"), status]
  }
  assert.deepEqual(readStepStates(), ["waiting", "waiting", "question"])
  // The question is settled: only the check holds the review back.
  repo.runPrTree("", "question", "answer", "NC-1499", "4.2/1", "--option", "0")
  repo.runPrTree(
    "",
    "question",
    "apply",
    "NC-1499",
    "4.2/1",
    "--how",
    "no-change",
  )
  assert.deepEqual(readStepStates(), ["waiting", "waiting", "reported"])

  const checkFile = path.join(path.dirname(repo.root), "check.json")
  /** @param {object} content */
  const register = (content) => {
    repo.write(checkFile, content)
    return check("4.2", "--file", checkFile)
  }
  const goodCheck = {
    head: branchHead,
    riskyDiffsRead: ["services/frontend/src/dayTimeline.tsx"],
    drawingDepartures: "none",
  }
  assert.equal(
    check("4.2", "--file", "missing.json"),
    `2 ${path.join(repo.root, "missing.json")} does not exist.\n`,
  )
  assert.equal(
    register({
      head: "0f3a9c1",
      riskyDiffsRead: ["services/frontend/src/week.tsx"],
      drawingDepartures: [{ what: "No empty state", questionId: "4.2/9" }],
    }),
    `3 ${checkFile} is refused:\n- "head" is 0f3a9c1, and the pull request is at ${branchHead}: check it as it is\n- "riskyDiffsRead" lacks services/frontend/src/dayTimeline.tsx, an existing file the leaf changed\n- "riskyDiffsRead" names services/frontend/src/week.tsx, which is not an existing file the leaf changed\n- the departure "No empty state" names the question 4.2/9, which the leaf did not ask: a choice the design does not draw is the developer's\n`,
  )
  assert.equal(
    register({
      ...goodCheck,
      drawingDepartures: [{ what: "No empty state", questionId: "4.2/1" }],
      note: "The lockfile is untouched.",
    }),
    `0 Check accepted for the leaf 4.2, at ${branchHead}. A commit that reaches its pull request asks for a new check.\n`,
  )
  assert.deepEqual(readStepStates(), ["done", "yours", "to-review"])
  assert.match(
    repo
      .runPrTree("", "status", "NC-1499")
      .output.replaceAll(branchHead.slice(0, 9), "10e7f9c91"),
    /\n {2}\[x\] 12\. Checked by the orchestrator \(orchestrator-check\): done, attested by file; report and 1 risky diff\(s\) read, 1 departure\(s\) from the design, at 10e7f9c91; The lockfile is untouched\.\n/,
  )

  // A commit reached the pull request: what was checked is no longer what is there.
  openPullRequestOfLaunchedLeaf(repo, {
    body: PULL_REQUEST_BODY,
    headCommit: "77aa9c91a7209a0f723fccf607189070c7a786a0",
  })
  assert.deepEqual(readStepStates(), ["waiting", "waiting", "reported"])
  // The clone's branch is not at that commit: its diffs are not the pull request's.
  assert.equal(
    register(goodCheck),
    `2 The leaf 4.2 of NC-1499 cannot be checked now:\n- its branch is at ${branchHead} in this clone and its pull request at 77aa9c91a7209a0f723fccf607189070c7a786a0: bring both to the same commit (git pull or git push in its worktree)\n`,
  )

  writeGithubAnswers(repo, { failure: "gh: not logged in" })
  assert.equal(
    check("4.2"),
    "2 GitHub could not be read, so the leaf's pull request cannot be checked: gh: not logged in. Run the command again.\n",
  )
  // The branch gone from the clone, its diffs cannot be listed.
  openPullRequestOfLaunchedLeaf(repo, { body: PULL_REQUEST_BODY })
  repo.git(
    "",
    "worktree",
    "remove",
    "--force",
    path.join(path.dirname(repo.root), "NC-1499-day-timeline"),
  )
  repo.git("", "branch", "-D", "NC-1520-day-timeline")
  assert.equal(
    check("4.2"),
    "2 The leaf 4.2 of NC-1499 cannot be checked now:\n- its branch is gone from this clone\n",
  )
  assert.equal(fs.existsSync(checkFile), true)
})

test("what to check lists each soft spot of a report, and a check of the wrong shape or with a departure where no design is says so", () => {
  const pr = buildPrFacts({
    threads: [
      buildReviewThread(false, "dev-account", 1),
      buildReviewThread(false, "dev-account", 2),
    ],
  })
  const thread = pr.openThreads[0].url
  const leafToCheck = {
    git: NC_1435_GIT_FACTS,
    pr,
    report: {
      ...buildReportOfNc1435(),
      sharedFilesTouched: [
        { path: "packages/pure/src/hours.ts", why: "a typo" },
      ],
      lockfileChanges: [
        {
          package: "backend-admin",
          dependency: "zod",
          from: "3.22.0",
          to: "3.23.8",
        },
      ],
      heldBack: [{ what: "push the tag", command: "git push origin v1" }],
    },
    questions: [{ ...buildQuestion("3/1", "open"), thread }],
  }
  // The leaf only adds files: it has no diff of an existing file to read.
  const lines = describeWhatToCheck(leafToCheck, "/repo")
  assert.deepEqual(
    lines.filter((line) => !line.startsWith("  - ")),
    [
      `Pull request #2077, at ${PR_HEAD}: https://github.com/example-org/navixis/pull/2077`,
      "Existing files it changed outside what the plan gives it, as its agent says:",
      "Choices the brief did not settle, as its agent took them:",
      "Versions it changed in the lockfile for other packages:",
      "Commands a skill held back, for you to run:",
      "Its questions for the developer:",
      "Threads left open that no question explains:",
    ],
  )
  assert.ok(lines.includes("  - packages/pure/src/hours.ts: a typo"))
  assert.ok(lines.includes("  - zod of backend-admin: 3.22.0 → 3.23.8"))
  assert.ok(lines.includes("  - push the tag: git push origin v1"))
  // The thread of a question is explained by it; the other is not.
  assert.equal(lines.filter((line) => line.includes("#discussion_r")).length, 1)

  /** @param {unknown} check */
  const listProblems = (check) =>
    checkCheckText(JSON.stringify(check), { ...leafToCheck, hasDesign: false })
  const riskyDiffsRead = NC_1435_GIT_FACTS.changedFiles
    .filter((changedFile) => changedFile.change !== "added")
    .map((changedFile) => changedFile.path)
  const check = { head: PR_HEAD, riskyDiffsRead, drawingDepartures: "none" }
  assert.deepEqual(
    [
      listProblems(check),
      listProblems({ ...check, drawingDepartures: "a few" }),
      listProblems({ ...check, drawingDepartures: [] }),
      listProblems({
        ...check,
        drawingDepartures: [{ what: "No empty state", questionId: "3/1" }],
      }),
    ],
    [
      [],
      ['"drawingDepartures" must be "none" or a list of departures'],
      ['"drawingDepartures" must hold at least 1 item(s), it holds 0'],
      ['"drawingDepartures" must be "none": the leaf implements no design'],
    ],
  )
})

test("the command to read a diff quotes its paths for the shell, and gives a renamed file's earlier path", () => {
  const lines = describeWhatToCheck(
    {
      git: {
        ...NC_1435_GIT_FACTS,
        changedFiles: [
          { path: "docs/it's new.md", change: "modified", addedLines: 2 },
          {
            path: "src/hours.ts",
            previousPath: "src/time.ts",
            change: "renamed",
            addedLines: 0,
          },
        ],
      },
      pr: buildPrFacts(),
      report: buildReportOfNc1435(),
      questions: [],
    },
    "/my repo",
  )
  const range = `${NC_1435_GIT_FACTS.mergeBase}..${NC_1435_GIT_FACTS.head}`
  assert.deepEqual(lines.slice(1, 4), [
    "Existing files the leaf changed, each to read:",
    `  - docs/it's new.md: git -C '/my repo' diff -M ${range} -- 'docs/it'\\''s new.md'`,
    `  - src/hours.ts: git -C '/my repo' diff -M ${range} -- 'src/time.ts' 'src/hours.ts'`,
  ])
})

test("a check kept that is damaged counts as no check: the leaf is to check again, and the plan stays readable", (testContext) => {
  const leafFolder = fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-check-"))
  testContext.after(() => fs.rmSync(leafFolder, { recursive: true }))
  const readAfterWriting = (/** @type {string} */ fileText) => {
    fs.writeFileSync(path.join(leafFolder, "check.json"), fileText)
    return readAcceptedCheck(leafFolder)?.check ?? null
  }
  const check = { head: PR_HEAD, riskyDiffsRead: [], drawingDepartures: "none" }
  assert.deepEqual(
    [
      readAcceptedCheck(leafFolder),
      readAfterWriting('{ "head": "10e7'),
      readAfterWriting(`{ "head": "${PR_HEAD}" }`),
      readAfterWriting(JSON.stringify(check)),
    ],
    [null, null, null, check],
  )
})

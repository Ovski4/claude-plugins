// @ts-check
// pr-tree branch and pr-tree launch, run as processes in a clone whose remote is a
// folder beside it; and what decides whether a leaf may be launched, on states.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { isLaunchLive, readLaunches } from "../scripts/lib/launches.mjs"
import { findFreeSlot, listLaunchProblems } from "../scripts/lib/launching.mjs"
import { readStateOnceNeededMergesAreAsked } from "../scripts/lib/neededMerges.mjs"
import {
  buildPullRequestNode,
  readGithubCalls,
  writeGithubAnswers,
} from "./support/githubFixtures.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"
import { createRepoWithFilledPlan } from "./support/repoWithPlan.mjs"
import { ISO_TIME } from "./support/temporaryRepo.mjs"

/**
 * A clone with a remote, whose plan of NC-1499 is filled and rendered.
 * @param {import("node:test").TestContext} testContext
 */
function createRepoWithRemote(testContext) {
  const repoWithPlan = createRepoWithFilledPlan(testContext)
  const { repo } = repoWithPlan
  const remote = path.join(path.dirname(repo.root), "remote.git")
  repo.git("", "init", "--quiet", "--bare", remote)
  repo.git("", "remote", "add", "origin", remote)
  repo.git("", "push", "--quiet", "origin", "main")
  repoWithPlan.runPlan("render", "NC-1499")
  return { ...repoWithPlan, remote }
}

test("branch creates on the remote the feature branches of an approved plan, once", (testContext) => {
  const { repo, runPlan, remote } = createRepoWithRemote(testContext)
  assert.deepEqual(repo.runPrTree("", "branch", "NC-1499"), {
    exitCode: 2,
    output: "",
    errorOutput:
      "The plan of NC-1499 is not approved, or changed since its approval: no branch is created for it.\n",
  })
  runPlan("approve", "NC-1499", "--authorization", "Go ahead.")
  const nextStep =
    "Next: pr-tree launch <leaf> --story NC-1499, for each leaf of the wave.\n"
  assert.deepEqual(repo.runPrTree("", "branch", "NC-1499"), {
    exitCode: 0,
    output: `created: feature/NC-1520, from origin/main\n${nextStep}`,
    errorOutput: "",
  })
  // The remote's branch starts where its main branch is; no local branch was made.
  assert.equal(
    repo.git(remote, "rev-parse", "feature/NC-1520"),
    repo.git(remote, "rev-parse", "main"),
  )
  assert.equal(repo.git("", "branch", "--list", "feature/*"), "")
  assert.equal(
    repo.runPrTree("", "branch", "NC-1499").output,
    `kept: feature/NC-1520 is on the remote\n${nextStep}`,
  )

  // A remote that refuses the new branch says why; one that does not answer too.
  repo.git(remote, "branch", "-D", "feature/NC-1520")
  const hook = path.join(remote, "hooks/pre-receive")
  fs.writeFileSync(hook, "#!/bin/sh\necho no new branch today >&2\nexit 1\n", {
    mode: 0o755,
  })
  const refused = repo.runPrTree("", "branch", "NC-1499")
  assert.equal(refused.exitCode, 2)
  assert.match(
    refused.errorOutput,
    /^The branch feature\/NC-1520 could not be created on the remote from main: /,
  )
  fs.rmSync(remote, { recursive: true })
  assert.equal(
    repo.runPrTree("", "branch", "NC-1499").errorOutput,
    "The remote did not answer, or has no branch main: no branch was created.\n",
  )
})

test("branch leaves for later the branches no leaf can start on yet, and has none to create for leaves that go to main", (testContext) => {
  const { repo, runPlan, writePlan, plan, remote } =
    createRepoWithRemote(testContext)
  const nextStep =
    "Next: pr-tree launch <leaf> --story NC-1499, for each leaf of the wave.\n"
  // A second sub-task, whose two leaves wait for the contract leaf 4.1.
  const [leaf51, leaf52] = ["5.1", "5.2"].map((id, position) =>
    buildLeaf({
      id,
      slug: `week-totals-${position}`,
      ticket: "NC-1521",
      lane: "Week totals",
      owns: [
        {
          path: `services/frontend/src/weekTotals${position}.tsx`,
          change: "create",
        },
      ],
      needs: ["4.1"],
      wave: 4,
    }),
  )
  writePlan({ ...plan, leaves: [...plan.leaves, leaf51, leaf52] })
  assert.equal(runPlan("render", "NC-1499").errorOutput, "")
  runPlan("approve", "NC-1499", "--authorization", "Go ahead.")
  assert.equal(
    repo.runPrTree("", "branch", "NC-1499").output,
    `created: feature/NC-1520, from origin/main\n${nextStep}`,
  )
  assert.equal(
    repo.git(remote, "branch", "--list", "feature/*").trim(),
    "feature/NC-1520",
  )

  writePlan({ ...plan, leaves: [plan.leaves[0]] })
  runPlan("render", "NC-1499")
  runPlan("approve", "NC-1499", "--authorization", "Go ahead.")
  assert.equal(
    repo.runPrTree("", "branch", "NC-1499").output,
    `No leaf of NC-1499 that can start now targets a feature branch: there is none to create.\n${nextStep}`,
  )
})

test("launch gives a launchable leaf its worktree, its branch, a slot and its brief, and records it", (testContext) => {
  const { repo, runPlan, planFolder, readText, remote } =
    createRepoWithRemote(testContext)
  const settingsFile = path.join(repo.root, ".pr-tree/settings.json")
  repo.write(settingsFile, {
    ...JSON.parse(fs.readFileSync(settingsFile, "utf8")),
    agentSlots: { ports: { storybook: 6008 } },
  })
  /** @param {string[]} words what follows "pr-tree launch" */
  const refuse = (...words) => {
    const { exitCode, errorOutput } = repo.runPrTree("", "launch", ...words)
    return `${exitCode} ${errorOutput}`
  }
  assert.equal(
    refuse("4.1"),
    "2 The leaf 4.1 of NC-1499 cannot be launched now:\n- the developer's approval does not cover it: the plan was never approved, or the leaf was added or changed since\n",
  )
  runPlan("approve", "NC-1499", "--authorization", "Go ahead.")
  assert.equal(
    refuse("4.1"),
    "2 The leaf 4.1 of NC-1499 cannot be launched now:\n- the remote has no branch feature/NC-1520: run pr-tree branch NC-1499 first\n",
  )
  repo.runPrTree("", "branch", "NC-1499")
  repo.git("", "remote", "set-url", "origin", `${remote}-elsewhere`)
  assert.equal(
    refuse("4.1"),
    "2 The leaf 4.1 of NC-1499 cannot be launched now:\n- the remote did not answer, so its branch feature/NC-1520 could not be read\n",
  )
  repo.git("", "remote", "set-url", "origin", remote)
  assert.equal(
    refuse("4.2", "--story", "NC-1499"),
    "2 The leaf 4.2 of NC-1499 cannot be launched now:\n- it needs leaves that are not merged yet: 4.1\n",
  )
  assert.equal(refuse("9.9"), '2 No plan of this clone has a leaf "9.9".\n')
  assert.equal(
    refuse("9.9", "--story", "NC-1499"),
    '2 The plan of NC-1499 has no leaf "9.9". Its leaves: 4.1, 4.2.\n',
  )

  const worktree = path.join(
    repo.root,
    ".pr-tree/local/worktrees/NC-1499-planning-types",
  )
  const briefFile = path.join(planFolder, "briefs/4.1.md")
  // A fixed text of the briefs that is refused leaves nothing behind: once it is
  // corrected, the leaf is launched.
  const briefFixedFile = path.join(repo.root, ".pr-tree/brief-fixed.md")
  fs.writeFileSync(briefFixedFile, "Our rules.\n")
  assert.match(refuse("4.1"), /^2 \.pr-tree\/brief-fixed\.md is refused:\n/)
  assert.equal(fs.existsSync(worktree), false)
  fs.rmSync(briefFixedFile)
  // What is in the way of the worktree or of the branch is never overwritten.
  fs.mkdirSync(worktree, { recursive: true })
  repo.git("", "branch", "NC-1520-planning-types")
  assert.equal(
    refuse("4.1"),
    `2 The leaf 4.1 of NC-1499 cannot be launched now:\n- the folder of its worktree exists already: ${worktree}\n- this clone has a branch NC-1520-planning-types already\n`,
  )
  fs.rmSync(worktree, { recursive: true })
  repo.git("", "branch", "-D", "NC-1520-planning-types")
  // A leaf id two plans have needs its story.
  const otherPlanFolder = path.join(path.dirname(planFolder), "NC-1500")
  fs.cpSync(planFolder, otherPlanFolder, { recursive: true })
  assert.equal(
    refuse("4.1"),
    '2 Several plans have a leaf "4.1": name the story with --story (NC-1499, NC-1500).\n',
  )
  fs.rmSync(otherPlanFolder, { recursive: true })
  // The plan changes while it runs, and the change waits for the developer's approval:
  // the leaf 4.1, which it does not touch, is launched all the same.
  const planFile = path.join(planFolder, "plan.json")
  const planAsApproved = JSON.parse(fs.readFileSync(planFile, "utf8"))
  repo.write(planFile, {
    ...planAsApproved,
    leaves: [
      planAsApproved.leaves[0],
      { ...planAsApproved.leaves[1], estimateLines: 240 },
    ],
  })
  assert.equal(runPlan("render", "NC-1499").exitCode, 0)
  // An answer the developer gave to another leaf's question, which concerns this one.
  repo.write(path.join(planFolder, "questions.json"), [
    {
      id: "4.2/1",
      leaf: "4.2",
      launchAt: "2026-11-27T08:02:11.000Z",
      askedAt: "2026-11-27T08:30:00.000Z",
      text: "Which type names the slot?",
      options: ["Slot", "TimeSlot"],
      status: "applied",
      answer: {
        option: 1,
        at: "2026-11-27T09:00:00.000Z",
        via: "page",
        inboxItem: "20261127T090000000Z-00-answer-0f3a9c",
      },
      applied: {
        at: "2026-11-27T09:05:00.000Z",
        how: "brief-note",
        leaf: "4.1",
      },
    },
  ])
  assert.deepEqual(repo.runPrTree("", "launch", "4.1"), {
    exitCode: 0,
    output: `The leaf 4.1 is launched in slot 0: worktree ${worktree}, branch NC-1520-planning-types created from origin/feature/NC-1520.\nIts brief: ${briefFile}\nNext: start its agent now, in that worktree, with the brief as its only context.\n`,
    errorOutput: "",
  })
  assert.equal(
    repo.git(worktree, "rev-parse", "--abbrev-ref", "HEAD"),
    "NC-1520-planning-types",
  )
  assert.equal(
    repo.git(worktree, "rev-parse", "HEAD"),
    repo.git("", "rev-parse", "origin/feature/NC-1520"),
  )
  const brief = fs.readFileSync(briefFile, "utf8")
  assert.match(
    brief,
    /^- « Which type names the slot\? » → « TimeSlot » \(asked by the leaf 4\.2\)$/m,
  )
  assert.match(
    brief,
    /^- You are the agent of slot 0: your ports are storybook 6008, and no other\.$/m,
  )
  const [launch] = readText("launches.jsonl")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
  assert.match(launch.at, ISO_TIME)
  assert.match(launch.briefHash, /^[0-9a-f]{64}$/)
  assert.deepEqual(
    { ...launch, at: undefined, briefHash: undefined },
    {
      leaf: "4.1",
      at: undefined,
      slot: 0,
      briefHash: undefined,
      kind: "first-run",
      branch: "NC-1520-planning-types",
      worktree,
      base: "origin/feature/NC-1520",
    },
  )
  // The agent's commands find the leaf from its worktree.
  assert.match(
    repo.runPrTree(worktree, "lines").output,
    /^Leaf 4\.1 \(NC-1520-planning-types\): 0 added or modified lines /,
  )

  assert.equal(
    refuse("4.1"),
    '2 The leaf 4.1 of NC-1499 cannot be launched now:\n- it was launched already (its status is "running"): a leaf is launched once\n',
  )

  // An empty note would make the notes unreadable: it is refused.
  assert.equal(
    refuse("4.1", "--end", " ", "--agent", ""),
    "2 Nothing is noted of the leaf 4.1 of NC-1499:\n- the reason its launch is ended for is empty\n- the reference of its agent is empty\n",
  )
  assert.equal(
    refuse("4.1", "--follow-up", "Fix it.", "--end", "its agent died"),
    "2 A follow-up is launched by a command of its own: --follow-up goes without --end, --agent and --usage.\n",
  )
  // What is learnt of the launch afterwards is noted beside the register.
  assert.equal(
    refuse("4.2", "--agent", "agent-7"),
    "2 Nothing is noted of the leaf 4.2 of NC-1499:\n- it was never launched\n",
  )
  assert.equal(
    refuse("4.1", "--usage", "a lot"),
    '2 Nothing is noted of the leaf 4.1 of NC-1499:\n- "a lot" is not what an agent cost: give names and whole numbers, as tokens=120302,seconds=346\n',
  )
  assert.equal(
    repo.runPrTree(
      "",
      "launch",
      "4.1",
      "--agent",
      "agent-7",
      "--usage",
      "tokens=120302,seconds=346",
    ).output,
    "The agent of the leaf 4.1 is agent-7.\nThe agent of the leaf 4.1 cost 120302 tokens, 346 seconds.\n",
  )
  repo.runPrTree("", "launch", "4.1", "--usage", "seconds=400")
  const readLaunchOfLeaf = () =>
    JSON.parse(repo.runPrTree("", "status", "NC-1499", "--json").output)
      .groups[0].leaves[0].launch
  assert.equal(readLaunchOfLeaf().live, true)
  assert.equal(
    repo.runPrTree("", "launch", "4.1", "--end", "its agent died").output,
    "The launch of the leaf 4.1 is ended: its agent died. Its slot is free; the leaf keeps what its agent recorded.\n",
  )
  assert.equal(readLaunchOfLeaf().live, false)
  assert.equal(
    refuse("4.1", "--end", "again"),
    "2 Nothing is noted of the leaf 4.1 of NC-1499:\n- its launch cannot be ended: no agent is at work on it\n",
  )
  // A leaf whose launch ended before its PR can be taken up all the same.
  assert.match(
    repo.runPrTree("", "launch", "4.1", "--follow-up", "Start again.").output,
    /^The leaf 4\.1 is taken up in slot 0, in its worktree /,
  )
  assert.match(
    readText("leaves/4.1/follow-up-1.md"),
    /whose agent finished\. Its pull request: none yet\.\n/,
  )
  const [noted] = readLaunches(planFolder)
  assert.match(noted.ended?.at ?? "", ISO_TIME)
  assert.deepEqual(
    [noted.ended?.reason, noted.agent, noted.usage],
    ["its agent died", "agent-7", { tokens: 120302, seconds: 400 }],
  )
})

/**
 * A plan whose leaf 4.2 is stacked on the leaf 4.1, approved; 4.1 is launched, and its
 * agent opened its pull request, in the state given.
 * @param {import("node:test").TestContext} testContext
 * @param {Parameters<typeof buildPullRequestNode>[0]} pullRequestOfParent
 */
function createRepoWithStackedLeafToLaunch(testContext, pullRequestOfParent) {
  const repoWithRemote = createRepoWithRemote(testContext)
  const { repo, runPlan, writePlan, plan } = repoWithRemote
  writePlan({
    ...plan,
    leaves: [plan.leaves[0], { ...plan.leaves[1], stackedOn: "4.1" }],
  })
  runPlan("render", "NC-1499")
  runPlan("approve", "NC-1499", "--authorization", "Go ahead.")
  repo.runPrTree("", "branch", "NC-1499")
  repo.runPrTree("", "launch", "4.1")
  writeGithubAnswers(repo, {
    pullRequests: {
      "NC-1520-planning-types": [
        buildPullRequestNode({
          number: 2201,
          base: "feature/NC-1520",
          ...pullRequestOfParent,
        }),
      ],
    },
  })
  // This clone lost the parent's worktree and branch.
  repo.git(
    "",
    "worktree",
    "remove",
    "--force",
    path.join(repo.root, ".pr-tree/local/worktrees/NC-1499-planning-types"),
  )
  repo.git("", "branch", "-D", "NC-1520-planning-types")
  return repoWithRemote
}

test("a stacked leaf starts from the branch of the leaf it is stacked on, in the next slot", (testContext) => {
  // The agent of 4.1 opened its PR: 4.2, stacked on it, no longer waits for its merge.
  const { repo, planFolder, readText } = createRepoWithStackedLeafToLaunch(
    testContext,
    {},
  )
  assert.equal(
    repo.runPrTree("", "launch", "4.2").errorOutput,
    "The leaf 4.2 of NC-1499 cannot be launched now:\n- this clone has no branch NC-1520-planning-types, the one of the leaf 4.1 it is stacked on\n",
  )
  repo.git("", "branch", "NC-1520-planning-types", "origin/feature/NC-1520")
  fs.rmSync(path.join(planFolder, "github.json"), { force: true })
  assert.match(
    repo.runPrTree("", "launch", "4.2").output,
    /^The leaf 4\.2 is launched in slot 1: worktree .*\/NC-1499-day-timeline, branch NC-1520-day-timeline created from NC-1520-planning-types\.\n/,
  )
  assert.match(readText("briefs/4.2.md"), /^- Your PR is STACKED: /m)
})

test("a leaf planned as stacked whose parent is merged meanwhile starts from its target branch", (testContext) => {
  const { repo, readText } = createRepoWithStackedLeafToLaunch(testContext, {
    isDraft: false,
    state: "MERGED",
    mergedAt: "2026-11-27T11:00:00Z",
  })
  assert.match(
    repo.runPrTree("", "launch", "4.2").output,
    /^The leaf 4\.2 is launched in slot 0: worktree .*\/NC-1499-day-timeline, branch NC-1520-day-timeline created from origin\/feature\/NC-1520\.\n/,
  )
  assert.match(
    readText("briefs/4.2.md"),
    /^- The PR targets `feature\/NC-1520`\.$/m,
  )
})

test("before refusing a leaf for a needed leaf not merged, launch and a pick of leaves ask GitHub about that leaf at once", (testContext) => {
  const { repo, runPlan } = createRepoWithRemote(testContext)
  runPlan("approve", "NC-1499", "--authorization", "Go ahead.")
  repo.runPrTree("", "branch", "NC-1499")
  repo.runPrTree("", "launch", "4.1")
  /** @param {Parameters<typeof buildPullRequestNode>[0]} changes */
  const answerPullRequestOfNeededLeaf = (changes) =>
    writeGithubAnswers(repo, {
      pullRequests: {
        "NC-1520-planning-types": [
          buildPullRequestNode({
            number: 2201,
            base: "feature/NC-1520",
            ...changes,
          }),
        ],
      },
    })
  /** @param {string[]} words what follows "pr-tree" */
  const run = (...words) => {
    const { exitCode, output, errorOutput } = repo.runPrTree("", ...words)
    return `${exitCode} ${output}${errorOutput}`
  }
  const pickLeafThatWaits = () =>
    run("inbox", "add", "NC-1499", "--type", "wave-picked", "--leaves", "4.2")
  const LAUNCH_REFUSED =
    "2 The leaf 4.2 of NC-1499 cannot be launched now:\n- it needs leaves that are not merged yet: 4.1\n"
  const PICK_REFUSED =
    '2 The item is refused:\n- the leaf 4.2 cannot be launched now: its status is "blocked"\n'

  answerPullRequestOfNeededLeaf({})
  // The poll every command reuses for the settings' `github.pollSeconds`.
  repo.runPrTree("", "status", "NC-1499")
  const callCountOfPoll = readGithubCalls(repo).length
  // What names no leaf to launch asks GitHub nothing more than the poll.
  assert.equal(
    run(
      "inbox",
      "add",
      "NC-1499",
      "--type",
      "changes-requested",
      "--leaf",
      "4.2",
      "--words",
      "Rename it.",
    ),
    "2 The item is refused:\n- the leaf 4.2 has no pull request to change\n",
  )
  assert.equal(readGithubCalls(repo).length, callCountOfPoll)
  assert.equal(run("launch", "4.2"), LAUNCH_REFUSED)
  assert.equal(pickLeafThatWaits(), PICK_REFUSED)
  assert.equal(readGithubCalls(repo).length, callCountOfPoll + 2)

  const GITHUB_NOT_ASKED =
    "GitHub could not be asked again whether the needed leaves are merged by now, so this is what it last said: gh: not logged in. Run the command again.\n"
  writeGithubAnswers(repo, { failure: "gh: not logged in" })
  assert.equal(run("launch", "4.2"), `${LAUNCH_REFUSED}- ${GITHUB_NOT_ASKED}`)
  assert.equal(pickLeafThatWaits(), `${PICK_REFUSED}${GITHUB_NOT_ASKED}`)

  // Merged since the poll, which still says "open".
  answerPullRequestOfNeededLeaf({
    isDraft: false,
    state: "MERGED",
    mergedAt: "2026-11-27T11:00:00Z",
  })
  assert.match(
    pickLeafThatWaits(),
    /^0 Kept in the inbox of NC-1499: .*leaves: \["4\.2"\]\n$/,
  )
  assert.match(
    run("launch", "4.2"),
    /^0 The leaf 4\.2 is launched in slot 0: worktree .*\/NC-1499-day-timeline, branch NC-1520-day-timeline created from origin\/feature\/NC-1520\.\n/,
  )
})

test("a mistake of the code while GitHub is asked about a needed leaf stops the command with the mistake", () => {
  const leafOfState = { status: "merged", needs: [], launch: { branch: null } }
  const state = /** @type {import("../scripts/lib/computeState.mjs").State} */ (
    /** @type {unknown} */ ({
      groups: [
        {
          leaves: [
            { ...leafOfState, id: "4.1", launch: { branch: "NC-1520-types" } },
            {
              ...leafOfState,
              id: "4.2",
              status: "blocked",
              needs: [{ leaf: "4.1", met: false }],
            },
          ],
        },
      ],
    })
  )
  assert.throws(
    () =>
      readStateOnceNeededMergesAreAsked({
        mainCheckout: "/repo",
        planFolder: "/repo/.pr-tree/local/plans/NC-1499",
        state,
        leafIds: ["4.2"],
        readState: () => state,
        refreshPullRequest() {
          throw new TypeError("a mistake of the code")
        },
      }),
    TypeError,
  )
})

test("a leaf waits for a free slot and for the exclusive resources agents at work hold; a free slot is the first one", () => {
  const plan = buildPlan({
    leaves: [
      buildLeaf({ id: "1", uses: ["e2e-stack"] }),
      buildLeaf({ id: "2" }),
      buildLeaf({ id: "3", uses: ["e2e-stack", "storybook"] }),
    ],
  })
  /**
   * @param {[id: string, slot: number | null][]} leaves each with the slot of its agent
   *   at work, or null when none works on it
   */
  const buildState = (leaves) =>
    /** @type {import("../scripts/lib/computeState.mjs").State} */ (
      /** @type {unknown} */ ({
        groups: [
          {
            leaves: leaves.map(([id, slot]) => ({
              id,
              status: slot === null ? "launchable" : "running",
              needs: [],
              launch: { live: slot !== null, slot },
            })),
          },
        ],
        slots: {
          taken: leaves.filter(([, slot]) => slot !== null).length,
          total: 2,
        },
      })
    )
  const oneAtWork = buildState([
    ["1", 1],
    ["2", null],
    ["3", null],
  ])
  assert.equal(findFreeSlot(oneAtWork), 0)
  assert.deepEqual(
    listLaunchProblems({
      plan,
      leaf: plan.leaves[1],
      state: oneAtWork,
      kind: "first-run",
    }),
    [],
  )
  assert.deepEqual(
    listLaunchProblems({
      plan,
      leaf: plan.leaves[2],
      state: oneAtWork,
      kind: "first-run",
    }),
    ['it uses "e2e-stack", which the leaf 1 holds while its agent works'],
  )
  const twoAtWork = buildState([
    ["1", 0],
    ["2", 1],
    ["3", null],
  ])
  assert.equal(findFreeSlot(twoAtWork), 2)
  assert.deepEqual(
    listLaunchProblems({
      plan,
      leaf: plan.leaves[2],
      state: twoAtWork,
      kind: "first-run",
    }),
    [
      "every slot is taken: 2 agent(s) at work (1, 2) for 2 agent(s) per wave",
      'it uses "e2e-stack", which the leaf 1 holds while its agent works',
    ],
  )
})

test("a launch is live until it is ended, its PR is merged or its agent finished; without the report step a follow-up only ends when it is ended", () => {
  const firstRun =
    /** @type {import("../scripts/lib/launches.mjs").Launch} */ ({
      kind: "first-run",
      at: "2026-11-27T08:00:00.000Z",
    })
  const followUp = { ...firstRun, kind: /** @type {const} */ ("follow-up") }
  const working = {
    reportAcceptedAt: null,
    hasReportStep: true,
    isPrStepDone: false,
    isPrMerged: false,
  }
  const reportedBefore = {
    ...working,
    reportAcceptedAt: "2026-11-27T07:00:00.000Z",
  }
  const withoutReportStep = {
    ...working,
    hasReportStep: false,
    isPrStepDone: true,
  }
  assert.deepEqual(
    [
      isLaunchLive(undefined, working),
      isLaunchLive(firstRun, working),
      isLaunchLive(firstRun, reportedBefore),
      isLaunchLive(firstRun, {
        ...working,
        reportAcceptedAt: "2026-11-27T08:00:00.000Z",
      }),
      isLaunchLive(firstRun, { ...working, isPrMerged: true }),
      isLaunchLive(
        { ...firstRun, ended: { at: "2026-11-27T08:30:00.000Z", reason: "x" } },
        working,
      ),
      isLaunchLive(firstRun, { ...withoutReportStep, isPrStepDone: false }),
      isLaunchLive(firstRun, withoutReportStep),
      isLaunchLive(followUp, withoutReportStep),
    ],
    [false, true, true, false, false, false, true, false, true],
  )
})

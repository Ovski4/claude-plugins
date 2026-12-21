// @ts-check
// The inbox of a plan from a shell: pr-tree inbox add, list and done, run as processes.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { hashPlan } from "../scripts/lib/approval.mjs"
import { listItemProblemsAgainstPlan } from "../scripts/lib/inboxRules.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"
import { buildQuestion } from "./support/questionFixtures.mjs"
import { createRepoWithFilledPlan } from "./support/repoWithPlan.mjs"
import { ISO_TIME } from "./support/temporaryRepo.mjs"

/** A render that found nothing, of a plan whose hash each test gives. */
const RENDER = {
  at: "2026-11-26T10:00:00.000Z",
  planHash: "",
  problems: [],
  warnings: [],
  leavesDecidedByDeveloper: [],
}

test("an item given in the chat is kept as a file, listed until it is consumed, and consumed once", (testContext) => {
  const { repo, planFolder, runPlan } = createRepoWithFilledPlan(testContext)
  runPlan("render", "NC-1499")
  /** @param {string[]} words what follows "pr-tree inbox" */
  const runInbox = (...words) => repo.runPrTree("", "inbox", ...words)
  assert.equal(
    runInbox("list", "NC-1499").output,
    "The inbox of NC-1499 holds nothing to act on.\n",
  )
  assert.equal(
    runInbox("list", "NC-1499", "--all").output,
    "The inbox of NC-1499 holds nothing.\n",
  )

  /** @param {string[][]} items the words of each, after the story */
  const addEach = (...items) =>
    items.map((words) => runInbox("add", "NC-1499", ...words))
  const added = [
    ...addEach(
      ["--type", "plan-correction", "--leaf", "4.2", "--words", "Split it."],
      ["--type", "plan-setting", "--setting", "lineTarget", "--value", "250"],
      ["--type", "plan-setting", "--setting", "tool", "--value", "claude-code"],
      ["--type", "plan-approved", "--authorization", "Go ahead."],
    ),
    // Once the plan is approved, its first leaf can be picked.
    runPlan("approve", "NC-1499", "--authorization", "Go ahead."),
    ...addEach(["--type", "wave-picked", "--leaves", "4.1"]),
  ]
  assert.deepEqual(
    added.map(({ exitCode, errorOutput }) => [exitCode, errorOutput]),
    added.map(() => [0, ""]),
  )
  const files = fs.readdirSync(path.join(planFolder, "inbox")).sort()
  assert.equal(files.length, 5)
  assert.match(files[0], /^\d{8}T\d{9}Z-00-plan-correction-[0-9a-f]{6}\.json$/)
  const [correction] = files.map((file) =>
    JSON.parse(fs.readFileSync(path.join(planFolder, "inbox", file), "utf8")),
  )
  assert.match(correction.at, ISO_TIME)
  assert.deepEqual(
    { ...correction, at: undefined },
    {
      id: files[0].replace(".json", ""),
      at: undefined,
      via: "chat",
      type: "plan-correction",
      leaf: "4.2",
      words: "Split it.",
    },
  )
  assert.equal(
    added[0].output,
    `Kept in the inbox of NC-1499: ${correction.id} (plan-correction, via the chat): leaf: "4.2", words: "Split it."\n`,
  )
  const listed = runInbox("list", "NC-1499").output.trim().split("\n")
  assert.deepEqual(
    listed.map((line) => line.replace(/^\S+ /, "")),
    [
      '(plan-correction, via the chat): leaf: "4.2", words: "Split it."',
      '(plan-setting, via the chat): setting: "lineTarget", value: 250',
      '(plan-setting, via the chat): setting: "tool", value: "claude-code"',
      listed[3].replace(/^\S+ /, ""),
      '(wave-picked, via the chat): leaves: ["4.1"]',
    ],
  )
  assert.match(
    listed[3],
    / \(plan-approved, via the chat\): authorization: "Go ahead\.", planHash: "[0-9a-f]{64}"$/,
  )

  assert.equal(
    runInbox("done", "NC-1499", correction.id).output,
    `The item ${correction.id} is consumed.\n`,
  )
  assert.deepEqual(runInbox("done", "NC-1499", correction.id), {
    exitCode: 2,
    output: "",
    errorOutput: `The inbox of NC-1499 has no item "${correction.id}" to act on: see pr-tree inbox list NC-1499.\n`,
  })
  assert.equal(runInbox("list", "NC-1499").output.trim().split("\n").length, 4)
  // A file of the inbox that is no item stops the commands, naming it.
  const damagedFile = path.join(planFolder, "inbox", "damaged.json")
  fs.writeFileSync(damagedFile, '{ "id": "x"')
  assert.match(
    runInbox("list", "NC-1499").errorOutput,
    /inbox\/damaged\.json is refused:\n- the file is not JSON: /,
  )
  fs.writeFileSync(damagedFile, '{ "id": "x", "type": "note" }')
  assert.match(
    runInbox("list", "NC-1499").errorOutput,
    /inbox\/damaged\.json is refused:\n- "at" is missing\n- "via" is missing\n- "type" must be one of /,
  )
  fs.rmSync(damagedFile)
  // What the plan contradicts is refused, as what has the wrong shape; and a second
  // pick while the first waits.
  assert.equal(
    runInbox("add", "NC-1499", "--type", "wave-picked", "--leaves", "4.2,9.9")
      .errorOutput,
    'The item is refused:\n- a pick of leaves to launch already waits for the orchestrator\n- the leaf 4.2 cannot be launched now: its status is "blocked"\n- the plan has no leaf "9.9"\n',
  )
  assert.match(
    runInbox("list", "NC-1499", "--all").output,
    new RegExp(
      `^${correction.id} \\(plan-correction, via the chat, consumed \\d{4}-.*Z\\): `,
    ),
  )
})

test("an item of the wrong shape is refused with every reason, and nothing is kept", (testContext) => {
  const { repo, planFolder } = createRepoWithFilledPlan(testContext)
  /** @param {string[]} words what follows "pr-tree inbox add NC-1499" */
  const refuse = (...words) =>
    repo.runPrTree("", "inbox", "add", "NC-1499", ...words).errorOutput
  const typeRefused =
    'The item is refused:\n- "type" must be one of plan-correction, plan-setting, plan-answer, plan-approved, answer, wave-picked, changes-requested\n'
  assert.deepEqual(
    [
      refuse("--words", "Split it."),
      refuse("--type", "note", "--words", "Yes."),
      refuse("--type", "plan-correction", "--leaf", "four", "--option", "x"),
      refuse("--type", "plan-setting", "--setting", "colour", "--value", " "),
      refuse("--type", "wave-picked", "--leaves", "4.1,"),
      refuse("--type", "plan-answer", "--question", "p1", "--option", "1"),
      refuse(
        "--type",
        "plan-setting",
        "--setting",
        "agentsPerWave",
        "--value",
        "3",
      ),
    ],
    [
      typeRefused,
      typeRefused,
      'The item is refused:\n- "option" is not a known field\n- "leaf" must be a leaf id made of numbers and dots, such as 4.2\n- "words" is missing\n',
      'The item is refused:\n- "setting" must be one of tool, lineTarget, lineLimit, agentsPerWave\n- "value" must be a whole number or a non-empty text\n',
      'The item is refused:\n- "leaves[1]" must be a leaf id made of numbers and dots, such as 4.2\n',
      'The item is refused:\n- the plan has no question "p1"\n',
      "The item is refused:\n- the number of agents at a time is not a setting of the plan: it is the developer's preference agentsAtATime\n",
    ],
  )
  assert.equal(fs.existsSync(path.join(planFolder, "inbox")), false)

  // An item kept while the number of agents at a time was a setting of the plan is
  // still read.
  const keptId = "20261215T130154974Z-00-plan-setting-79d7d2"
  repo.write(path.join(planFolder, "inbox", `${keptId}.json`), {
    id: keptId,
    at: "2026-12-15T13:01:54.974Z",
    via: "chat",
    type: "plan-setting",
    setting: "agentsPerWave",
    value: 5,
    consumedAt: "2026-12-15T13:02:46.172Z",
  })
  assert.equal(
    repo.runPrTree("", "inbox", "list", "NC-1499", "--all").exitCode,
    0,
  )
})

test("an item is checked against the plan as it is: its leaves, its questions, its render, its approval and its state", () => {
  const question = {
    id: "p1",
    about: ["4.2"],
    text: "Does the timeline keep its 24 columns on a phone?",
    options: ["Yes", "No, 12"],
  }
  const draft = buildPlan({
    approval: undefined,
    questions: [question, { ...question, id: "p2", answer: 0 }],
  })
  const approved = buildPlan()
  /**
   * @param {[id: string, status: string, isLive: boolean, hasPullRequest: boolean][]} leaves
   * @param {Partial<import("../scripts/lib/computeState.mjs").WaitingInInbox>} [waitingInInbox]
   */
  const buildState = (leaves, waitingInInbox) =>
    /** @type {import("../scripts/lib/computeState.mjs").State} */ (
      /** @type {unknown} */ ({
        groups: [
          {
            leaves: leaves.map(([id, status, isLive, hasPullRequest]) => ({
              id,
              status,
              launch: { live: isLive },
              pr: hasPullRequest ? {} : null,
            })),
          },
        ],
        slots: {
          taken: leaves.filter(([, , isLive]) => isLive).length,
          total: 2,
        },
        waitingInInbox: {
          leavesOfWavePicked: [],
          leavesWithChangesRequested: [],
          ...waitingInInbox,
        },
      })
    )
  const state = buildState([
    ["1", "launchable", false, false],
    ["2", "launchable", false, false],
    ["3", "running", true, true],
    ["4", "to-review", false, true],
    ["5", "merged", false, true],
  ])
  /**
   * @param {Record<string, unknown>} given
   * @param {Partial<import("../scripts/lib/inboxRules.mjs").PlanAsItIs>} [planAsItIs]
   */
  const check = (given, planAsItIs) =>
    listItemProblemsAgainstPlan(
      /** @type {import("../scripts/lib/inbox.mjs").GivenItem} */ (given),
      {
        plan: draft,
        toolNames: ["claude-code"],
        render: { ...RENDER, planHash: hashPlan(draft) },
        questions: [
          buildQuestion("4.2/1", "open"),
          buildQuestion("4.2/2", "answered"),
        ],
        state,
        ...planAsItIs,
      },
    )
  const RENDER_OF_APPROVED = { ...RENDER, planHash: hashPlan(approved) }
  assert.deepEqual(
    [
      check({ type: "plan-correction", words: "Fewer leaves." }),
      check({ type: "plan-correction", leaf: "9.9", words: "Split it." }),
      check({ type: "plan-setting", setting: "tool", value: "codex" }),
      check({ type: "plan-setting", setting: "lineTarget", value: 0 }),
      check({ type: "plan-setting", setting: "lineLimit", value: "many" }),
      check({ type: "plan-setting", setting: "lineLimit", value: 500 }),
      check({ type: "plan-answer", question: "p1", option: 1 }),
      check({ type: "plan-answer", question: "p1", words: "Twelve." }),
      check({ type: "plan-answer", question: "p1" }),
      check({ type: "plan-answer", question: "p1", option: 2 }),
      // A new answer to a question answered already replaces it.
      check({ type: "plan-answer", question: "p2", option: 1 }),
      check({ type: "plan-answer", question: "p9", option: 0 }),
    ],
    [
      [],
      ['the plan has no leaf "9.9"'],
      ['the tool "codex" is not one of the settings\': claude-code'],
      ["lineTarget must be a whole number, 1 or more"],
      ["lineLimit must be a whole number, 1 or more"],
      [],
      [],
      [],
      ["an answer is an option, the developer's own words, or both"],
      ["the question p1 has 2 options, counted from 0: none is at 2"],
      [],
      ['the plan has no question "p9"'],
    ],
  )

  assert.deepEqual(
    [
      check({ type: "answer", question: "4.2/1", option: 1 }),
      check({ type: "answer", question: "4.2/1", option: 2 }),
      check({ type: "answer", question: "4.2/1" }),
      check({ type: "answer", question: "4.2/2", words: "Twelve." }),
      check({ type: "answer", question: "4.2/9", words: "Twelve." }),
    ],
    [
      [],
      ["the question 4.2/1 has 2 options, counted from 0: none is at 2"],
      ["an answer is an option, the developer's own words, or both"],
      ["the question 4.2/2 is answered already"],
      ['no leaf asked a question "4.2/9"'],
    ],
  )

  const approval = { type: "plan-approved", authorization: "Go ahead." }
  const brokenRule = { rule: "L3", leafIds: ["4.2"], subject: "500", text: "" }
  assert.deepEqual(
    [
      check({ ...approval, planHash: hashPlan(draft) }),
      check({ ...approval, planHash: "0f3a" }),
      check({ ...approval, planHash: hashPlan(draft) }, { render: null }),
      check(
        { ...approval, planHash: hashPlan(draft) },
        {
          render: {
            ...RENDER,
            planHash: hashPlan(draft),
            problems: [brokenRule],
          },
        },
      ),
      check(
        { ...approval, planHash: hashPlan(approved) },
        { plan: approved, render: RENDER_OF_APPROVED },
      ),
      // Without an authorization, the approval is of a change: a draft has none to keep.
      check({ type: "plan-approved", planHash: hashPlan(draft) }),
    ],
    [
      [],
      [
        "the plan changed since the page showed it: read it again, then approve it",
      ],
      ["the plan was not rendered as it is: its rules were not checked"],
      ["the plan breaks 1 rule(s)"],
      ["the plan is approved already"],
      [
        "the plan was never approved: its approval carries the developer's authorization",
      ],
    ],
  )

  // The leaves 1 and 2 use the same exclusive resource, which the leaf 3, at work, holds.
  const planOfState = buildPlan({
    leaves: ["1", "2", "3", "4", "5"].map((id) =>
      buildLeaf({
        id,
        uses: ["1", "2", "3"].includes(id) ? ["e2e-stack"] : [],
      }),
    ),
  })
  assert.deepEqual(
    check({ type: "wave-picked", leaves: ["1", "2"] }, { plan: planOfState }),
    [
      "2 leaves are picked for 1 free slot(s)",
      'several picked leaves use "e2e-stack"',
      'a picked leaf uses "e2e-stack", which an agent at work holds',
    ],
  )
  // Without the state, the rules that need it say nothing.
  assert.deepEqual(
    check({ type: "wave-picked", leaves: ["9"] }, { state: null }),
    [],
  )
  assert.deepEqual(
    [
      check({ type: "wave-picked", leaves: ["1"] }),
      check({ type: "wave-picked", leaves: ["1", "1", "3", "9"] }),
      check({ type: "changes-requested", leaf: "4", words: "Rename it." }),
      check({ type: "changes-requested", leaf: "1", words: "Rename it." }),
      check({ type: "changes-requested", leaf: "3", words: "Rename it." }),
      check({ type: "changes-requested", leaf: "5", words: "Rename it." }),
      check({ type: "changes-requested", leaf: "9", words: "Rename it." }),
    ],
    [
      [],
      [
        "the leaf 1 is picked twice",
        'the leaf 3 cannot be launched now: its status is "running"',
        'the plan has no leaf "9"',
        "4 leaves are picked for 1 free slot(s)",
      ],
      [],
      ["the leaf 1 has no pull request to change"],
      ["an agent is still at work on the leaf 3: ask once it finished"],
      [
        "the pull request of the leaf 5 is merged: what is left goes to another leaf",
      ],
      ['the plan has no leaf "9"'],
    ],
  )
  // What waits for the orchestrator already is not asked a second time.
  const stateWithMovesWaiting = buildState(
    [
      ["1", "launchable", false, false],
      ["4", "to-review", false, true],
    ],
    { leavesOfWavePicked: ["1"], leavesWithChangesRequested: ["4"] },
  )
  assert.deepEqual(
    [
      check(
        { type: "wave-picked", leaves: ["1"] },
        { state: stateWithMovesWaiting },
      ),
      check(
        { type: "changes-requested", leaf: "4", words: "Rename it." },
        { state: stateWithMovesWaiting },
      ),
    ],
    [
      ["a pick of leaves to launch already waits for the orchestrator"],
      ["changes asked on the leaf 4 already wait for the orchestrator"],
    ],
  )
})

test("plan approve takes the developer's approval from the inbox, for the plan they read only, and consumes it", (testContext) => {
  const { repo, runPlan, writePlan, plan, readJson } =
    createRepoWithFilledPlan(testContext)
  runPlan("render", "NC-1499")
  const add = () =>
    repo
      .runPrTree(
        "",
        "inbox",
        "add",
        "NC-1499",
        "--type",
        "plan-approved",
        "--authorization",
        "Go ahead, draft PRs only.",
      )
      .output.match(/: (\S+) \(plan-approved/)?.[1] ?? ""
  const approvalOfFirstPlan = add()
  /** @param {string} id */
  const approveFromInbox = (id) => runPlan("approve", "NC-1499", "--inbox", id)
  assert.equal(
    approveFromInbox("20261202T000000000Z-00-plan-approved-000000").errorOutput,
    'The inbox of NC-1499 has no approval "20261202T000000000Z-00-plan-approved-000000" to act on: see pr-tree inbox list NC-1499.\n',
  )
  // An id that is no item's name, and an approval given twice over.
  assert.match(
    approveFromInbox("../plan").errorOutput,
    /^The inbox of NC-1499 has no approval "\.\.\/plan" to act on: /,
  )
  assert.equal(
    runPlan(
      "approve",
      "NC-1499",
      "--inbox",
      approvalOfFirstPlan,
      "--authorization",
      "Go.",
    ).errorOutput,
    "An approval comes one way: give --inbox, --authorization or --change, not several.\n",
  )
  // The plan changed after the developer approved it: their approval is of another plan.
  writePlan({ ...plan, developerDecisions: ["Keep the 24 columns."] })
  runPlan("render", "NC-1499")
  assert.equal(
    approveFromInbox(approvalOfFirstPlan).errorOutput,
    `plan.json changed since the developer approved it: their approval ${approvalOfFirstPlan} is of another plan. Render the plan, and ask them to read and approve it again.\n`,
  )

  const approvalOfPlanAsItIs = add()
  assert.match(
    approveFromInbox(approvalOfPlanAsItIs).output,
    /^The plan of NC-1499 is approved, with the developer's authorization: « Go ahead, draft PRs only\. »\n/,
  )
  assert.deepEqual(
    [
      readJson("plan.json").approval.authorization,
      readJson("plan.json").approval.via,
    ],
    ["Go ahead, draft PRs only.", "chat"],
  )
  // Consumed: it does not approve a later plan.
  assert.match(
    approveFromInbox(approvalOfPlanAsItIs).errorOutput,
    /^The inbox of NC-1499 has no approval /,
  )
  assert.equal(
    repo.runPrTree("", "inbox", "list", "NC-1499").output.trim().split("\n")
      .length,
    1,
  )

  // The plan changes again: an approval that carries no authorization is of the change
  // alone, and the one the developer gave stays.
  writePlan({
    ...readJson("plan.json"),
    developerDecisions: ["Keep the 24 columns.", "No animation."],
  })
  runPlan("render", "NC-1499")
  // A plan approved before the approved plan was kept beside it: what changed is not
  // told, and the change is approved all the same.
  fs.rmSync(
    path.join(repo.root, ".pr-tree/local/plans/NC-1499/plan-approved.json"),
  )
  const approvalOfChange =
    repo
      .runPrTree("", "inbox", "add", "NC-1499", "--type", "plan-approved")
      .output.match(/: (\S+) \(plan-approved/)?.[1] ?? ""
  assert.match(
    approveFromInbox(approvalOfChange).output,
    /^The change of the plan of NC-1499 is approved\. The developer's authorization of \d{4}-\d\d-\d\d is kept: « Go ahead, draft PRs only\. »\n/,
  )
  const { authorization, changes } = readJson("plan.json").approval
  assert.equal(authorization, "Go ahead, draft PRs only.")
  assert.deepEqual(
    changes.map((/** @type {object} */ change) => ({ ...change, at: "" })),
    [{ at: "", via: "chat", leaves: [] }],
  )
})

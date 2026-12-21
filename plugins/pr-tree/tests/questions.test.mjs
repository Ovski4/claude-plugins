// @ts-check
// The questions of a plan's leaves: kept from the reports, then what they change in the
// state: the leaf's status, the developer's queue, the review that waits, and the page.
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { buildBrief, buildFollowUpBrief } from "../scripts/lib/brief.mjs"
import { readDefaultBriefFixed } from "../scripts/lib/briefFixed.mjs"
import { listLeavesOfState } from "../scripts/lib/computeState.mjs"
import { describeAnswer } from "../scripts/lib/describeAnswer.mjs"
import {
  openQuestionsOfReport,
  readQuestions,
} from "../scripts/lib/questions.mjs"
import { describeState } from "../scripts/lib/statusText.mjs"
import { buildFollowPageData } from "./support/followPageFixtures.mjs"
import {
  buildSettings,
  computeStateOfPlan,
} from "./support/leafFactsFixtures.mjs"
import { openPage } from "./support/pageDom.mjs"
import { buildPlan } from "./support/planFixtures.mjs"
import { createRepoWithLeafReadyForItsPullRequest } from "./support/reportedLeaf.mjs"
import { ASKED_QUESTION, buildQuestion } from "./support/questionFixtures.mjs"
import {
  buildFactsOfReportedLeaf,
  buildStackedPlan,
  MARKED_READY,
} from "./support/stackedStory.mjs"

test("an accepted report opens its questions, numbered per leaf; registered again, it keeps those it still asks and withdraws the others nobody answered", (testContext) => {
  const planFolder = fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-test-"))
  testContext.after(() => fs.rmSync(planFolder, { recursive: true }))
  /**
   * @param {string[]} texts the questions the report asks
   * @param {{ leafId?: string, launchAt?: string }} [report]
   * @returns {string[]} every question kept: "4.2/1 open: <text>"
   */
  const register = (texts, report) => {
    openQuestionsOfReport(planFolder, {
      leafId: "4.2",
      launchAt: "2026-11-27T08:02:11.000Z",
      ...report,
      reportQuestions: texts.map((text, position) => ({
        ...ASKED_QUESTION,
        id: `q${position + 1}`,
        text,
      })),
      now: "2026-11-27T08:30:00.000Z",
    })
    return readQuestions(planFolder).map(
      ({ id, status, text }) => `${id} ${status}: ${text}`,
    )
  }
  /** @param {(questions: import("../scripts/lib/questions.mjs").Question[]) => unknown[]} change */
  const rewrite = (change) =>
    fs.writeFileSync(
      path.join(planFolder, "questions.json"),
      JSON.stringify(change(readQuestions(planFolder))),
    )

  // A report without a question writes nothing.
  assert.deepEqual(register([]), [])
  assert.deepEqual(fs.readdirSync(planFolder), [])

  assert.deepEqual(register(["A?", "B?"]), ["4.2/1 open: A?", "4.2/2 open: B?"])
  assert.deepEqual(readQuestions(planFolder)[0], {
    ...buildQuestion("4.2/1", "open"),
    text: "A?",
  })
  assert.deepEqual(register(["A?"], { leafId: "4.1" }).at(-1), "4.1/1 open: A?")

  // The developer answered A, and asked the designer about B: the same report,
  // registered again with A, without B and with C, changes neither.
  rewrite((questions) =>
    questions.map((question) =>
      question.id === "4.2/1"
        ? { ...question, status: "answered" }
        : question.id === "4.2/2"
          ? { ...question, designerAskedAt: "2026-11-27T09:00:00.000Z" }
          : question,
    ),
  )
  assert.deepEqual(register(["A?", "C?"]), [
    "4.2/1 answered: A?",
    "4.2/2 open: B?",
    "4.1/1 open: A?",
    "4.2/3 open: C?",
  ])
  // Registered once more without C: C, which nobody answered, is withdrawn, and its id
  // is not given to another question.
  assert.deepEqual(register(["A?", "D?"]), [
    "4.2/1 answered: A?",
    "4.2/2 open: B?",
    "4.1/1 open: A?",
    "4.2/3 withdrawn: C?",
    "4.2/4 open: D?",
  ])
  // A follow-up registers the leaf's report again, completed: the questions of the
  // earlier launch stay as they are, answered or open, and only the new one is opened.
  assert.deepEqual(
    register(["A?", "E?"], { launchAt: "2026-11-27T10:00:00.000Z" }),
    [
      "4.2/1 answered: A?",
      "4.2/2 open: B?",
      "4.1/1 open: A?",
      "4.2/3 withdrawn: C?",
      "4.2/4 open: D?",
      "4.2/5 open: E?",
    ],
  )
  // The developer asked something back about E and waits to pick an option: the same
  // report registered again without E keeps it open.
  rewrite((questions) =>
    questions.map((question) =>
      question.id === "4.2/5"
        ? { ...question, askedBackAt: "2026-11-27T11:00:00.000Z" }
        : question,
    ),
  )
  assert.equal(
    register(["A?"], { launchAt: "2026-11-27T10:00:00.000Z" }).at(-1),
    "4.2/5 open: E?",
  )
})

test("a question that waits gives its leaf the status question, holds the review back and comes first in the developer's queue", async () => {
  const plan = buildStackedPlan()
  /** @param {import("../scripts/lib/questions.mjs").Question[]} questions of the leaf 3 */
  const computeWith = (questions) =>
    computeStateOfPlan({
      plan,
      factsOfLeaves: {
        2: buildFactsOfReportedLeaf("2", MARKED_READY),
        3: buildFactsOfReportedLeaf("3", {}, { questions }),
        4: buildFactsOfReportedLeaf("4", null, { report: null }),
      },
    })
  /** @param {import("../scripts/lib/computeState.mjs").State} state */
  const describeLeaf3 = (state) => {
    const leaf = listLeavesOfState(state)[1]
    return [
      leaf.status,
      leaf.steps.find((step) => step.id === "developer-review")?.state,
      state.counts.yours,
      state.developerQueue.map(
        (item) =>
          `${item.type} ${item.node?.kind === "leaf" ? item.node.id : ""}`,
      ),
    ]
  }
  const open = computeWith([buildQuestion("3/1", "open")])
  assert.deepEqual(
    [
      describeLeaf3(computeWith([])),
      describeLeaf3(open),
      describeLeaf3(computeWith([buildQuestion("3/1", "answered")])),
      describeLeaf3(computeWith([buildQuestion("3/1", "applied")])),
    ],
    [
      ["to-review", "yours", 2, ["merge 2", "review 3"]],
      ["question", "waiting", 2, ["answer 3", "merge 2"]],
      ["question", "waiting", 1, ["merge 2"]],
      ["to-review", "yours", 2, ["merge 2", "review 3"]],
    ],
  )
  // A leaf the developer reviewed is not to merge while a question of it waits.
  const reviewedWithQuestion = computeStateOfPlan({
    plan,
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", MARKED_READY, {
        questions: [buildQuestion("2/1", "open")],
      }),
      3: buildFactsOfReportedLeaf("3"),
      4: buildFactsOfReportedLeaf("4"),
    },
  })
  assert.deepEqual(
    [
      listLeavesOfState(reviewedWithQuestion)[0].status,
      reviewedWithQuestion.developerQueue.map((item) => item.type),
    ],
    ["question", ["answer", "review", "review"]],
  )
  assert.deepEqual(open.developerQueue[0], {
    type: "answer",
    node: { kind: "leaf", id: "3" },
    prNumber: 2103,
    url: "https://github.com/example-org/navixis/pull/2103",
    question: buildQuestion("3/1", "open"),
    unblocks: ["4"],
    lines: 129,
    isQuick: false,
    since: "2026-11-27T08:30:00.000Z",
  })
  // A question of a leaf whose agent opened no pull request names none.
  const withoutPullRequest = computeStateOfPlan({
    plan,
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", null, {
        questions: [buildQuestion("2/1", "open")],
      }),
      3: buildFactsOfReportedLeaf("3"),
      4: buildFactsOfReportedLeaf("4"),
    },
  })
  assert.deepEqual(
    [
      withoutPullRequest.developerQueue[0].prNumber,
      withoutPullRequest.developerQueue[0].url,
    ],
    [null, null],
  )
  assert.match(
    describeState(open, {}),
    /\n {2}1\. answer the question 3\/1 of the leaf 3: Keep the 24 columns on a phone\? \(0: Yes; 1: No, 12\); 4 wait\(s\) for it\n/,
  )

  // The page says whose move it is, and shows the question in the queue.
  /** @param {import("../scripts/lib/computeState.mjs").State} state */
  const readPage = async (state) => {
    const page = await openPage({ pageData: buildFollowPageData({ state }) })
    return [
      page.find('tr[data-followed-leaf="3"] .node-status').textContent,
      [...page.find("#queue > li").querySelectorAll("strong, span, button")]
        .filter((part) => part.childElementCount === 0)
        .map((part) => part.textContent)
        .join(" | "),
    ]
  }
  assert.deepEqual(await readPage(open), [
    "Question pour toi",
    "3 · History leftovers | 1 question |  · bloque 1 feuille | Répondre | 1 | Keep the 24 columns on a phone?",
  ])
  assert.equal(
    (await readPage(computeWith([buildQuestion("3/1", "answered")])))[0],
    "Réponse envoyée",
  )
})

test("the developer's answer, given in the chat, is kept in the question at once, and waits in the inbox for the orchestrator", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  const planFolder = path.join(repo.root, ".pr-tree/local/plans/NC-1499")
  openPullRequestAndReport({ questions: [ASKED_QUESTION] })
  /** @param {string[]} words what follows "pr-tree question answer NC-1499" */
  const answer = (...words) =>
    repo.runPrTree("", "question", "answer", "NC-1499", ...words)
  assert.deepEqual(
    [
      answer("4.2/1", "--option", "second").errorOutput,
      answer("4.2/1", "--option", "2").errorOutput,
      answer("4.2/9", "--words", "Twelve.").errorOutput,
    ],
    [
      'An option is named by its position, from 0: "second" is none.\n',
      "The item is refused:\n- the question 4.2/1 has 2 options, counted from 0: none is at 2\n",
      'The item is refused:\n- no leaf asked a question "4.2/9"\n',
    ],
  )
  assert.deepEqual(answer("4.2/1", "--option", "1", "--words", "Twelve."), {
    exitCode: 0,
    output:
      "The answer to the question 4.2/1 is kept. Next: act on it, then say how with pr-tree question apply NC-1499 4.2/1 --how <how>.\n",
    errorOutput: "",
  })
  const [question] = readQuestions(planFolder)
  assert.deepEqual(
    [
      question.status,
      { ...question.answer, at: undefined, inboxItem: undefined },
    ],
    [
      "answered",
      {
        option: 1,
        words: "Twelve.",
        at: undefined,
        via: "chat",
        inboxItem: undefined,
      },
    ],
  )
  assert.equal(
    answer("4.2/1", "--option", "0").errorOutput,
    "The item is refused:\n- the question 4.2/1 is answered already\n",
  )
  // The answer is the orchestrator's to act on: the question is no longer the
  // developer's move.
  assert.match(
    repo.runPrTree("", "inbox", "list", "NC-1499").output,
    / \(answer, via the chat\): question: "4\.2\/1", option: 1, words: "Twelve\."\n$/,
  )
  const status = repo.runPrTree("", "status", "NC-1499").output
  assert.match(status, /; status question\n/)
  assert.doesNotMatch(status, /answer the question/)
})

test("the orchestrator says how it applied each answer; an answer for the designer opens its question again", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  const planFolder = path.join(repo.root, ".pr-tree/local/plans/NC-1499")
  openPullRequestAndReport({
    questions: ["q1", "q2", "q3", "q4", "q5"].map((id) => ({
      ...ASKED_QUESTION,
      id,
      thread: "https://github.com/example-org/navixis/pull/2105#discussion_r1",
    })),
  })
  /** @param {string[]} words what follows "pr-tree question apply NC-1499" */
  const apply = (...words) => {
    const { output, errorOutput } = repo.runPrTree(
      "",
      "question",
      "apply",
      "NC-1499",
      ...words,
    )
    return output + errorOutput
  }
  const nothing = (/** @type {string} */ id) =>
    `Nothing is recorded for the question ${id} of NC-1499:\n`
  assert.equal(
    apply("4.2/1", "--how", "no-change"),
    `${nothing("4.2/1")}- it is not answered yet\n`,
  )
  for (const rank of [1, 2, 3, 4, 5])
    repo.runPrTree(
      "",
      "question",
      "answer",
      "NC-1499",
      `4.2/${rank}`,
      "--option",
      "1",
      "--words",
      "Twelve.",
    )
  assert.deepEqual(
    [
      apply("4.2/9", "--how", "no-change"),
      apply("4.2/1", "--how", "later"),
      apply("4.2/1", "--how", "commit"),
      apply("4.2/1", "--how", "brief-note", "--leaf", "9.9"),
      apply("4.2/1", "--how", "brief-note", "--leaf", "4.2"),
    ],
    [
      `${nothing("4.2/9")}- no leaf asked it\n`,
      `${nothing("4.2/1")}- --how says how the answer was applied: commit, no-change, new-leaf, designer-asked, brief-note, asked-back\n`,
      `${nothing("4.2/1")}- --ref names the commit that applied it\n`,
      `${nothing("4.2/1")}- --leaf names a leaf of the plan\n`,
      `${nothing("4.2/1")}- the leaf 4.2 is launched already: its agent has its brief\n`,
    ],
  )

  // A follow-up that applies an answer carries the question, the answer and its thread.
  assert.equal(
    repo.runPrTree(
      "",
      "launch",
      "4.2",
      "--follow-up",
      "Use 12 columns.",
      "--question",
      "4.2/9",
    ).errorOutput,
    'The leaf 4.2 of NC-1499 cannot be taken up now:\n- the leaf has no answered question "4.2/9" to apply\n',
  )
  repo.runPrTree(
    "",
    "launch",
    "4.2",
    "--follow-up",
    "Use 12 columns.",
    "--question",
    "4.2/1",
  )
  assert.match(
    fs.readFileSync(path.join(planFolder, "leaves/4.2/follow-up-1.md"), "utf8"),
    /\n## What to do\n\nUse 12 columns\.\n\nThe question the leaf's agent asked: « Keep the 24 columns on a phone\? »\nThe developer's answer: « No, 12 — Twelve\. »\nReply with what you did in the thread left open for it, then resolve it: https:\/\/github\.com\/example-org\/navixis\/pull\/2105#discussion_r1\n\n## Where\n/,
  )

  assert.deepEqual(
    [
      apply("4.2/1", "--how", "commit", "--ref", "0f3a9c1"),
      apply("4.2/2", "--how", "no-change"),
      apply("4.2/3", "--how", "new-leaf", "--leaf", "4.1"),
      apply("4.2/4", "--how", "brief-note", "--leaf", "4.1"),
      apply("4.2/5", "--how", "designer-asked"),
      apply("4.2/1", "--how", "no-change"),
    ],
    [
      "The answer to the question 4.2/1 is applied: by the commit 0f3a9c1.\n",
      "The answer to the question 4.2/2 is applied: it asks for no change.\n",
      "The answer to the question 4.2/3 is applied: its work goes to the leaf 4.1, added to the plan.\n",
      "The answer to the question 4.2/4 is applied: the brief of the leaf 4.1 will carry it at its launch.\n",
      "The answer to the question 4.2/5 is applied: the designer is asked, and the question is open for the answer that will come back.\n",
      `${nothing("4.2/1")}- it is applied already\n`,
    ],
  )
  const questions = readQuestions(planFolder)
  assert.deepEqual(
    questions.map(({ status, applied }) => [
      status,
      applied && { ...applied, at: undefined },
    ]),
    [
      ["applied", { at: undefined, how: "commit", ref: "0f3a9c1" }],
      ["applied", { at: undefined, how: "no-change" }],
      ["applied", { at: undefined, how: "new-leaf", leaf: "4.1" }],
      ["applied", { at: undefined, how: "brief-note", leaf: "4.1" }],
      ["open", undefined],
    ],
  )
  assert.equal(questions[4].answer, undefined)
  assert.match(questions[4].designerAskedAt ?? "", /^\d{4}-/)
  // Every answer left the inbox.
  assert.equal(
    repo.runPrTree("", "inbox", "list", "NC-1499").output,
    "The inbox of NC-1499 holds nothing to act on.\n",
  )

  // An answer that asks something back picks nothing: once replied to, the question
  // is open again, and the option the developer picks next is applied as any answer.
  repo.runPrTree(
    "",
    "question",
    "answer",
    "NC-1499",
    "4.2/5",
    "--words",
    "Really? Is the designer back?",
  )
  assert.equal(
    apply("4.2/5", "--how", "asked-back"),
    "The answer to the question 4.2/5 is applied: it asked something back, and the question is open for the option the developer will pick.\n",
  )
  const questionAskedBack = readQuestions(planFolder)[4]
  assert.deepEqual(
    [questionAskedBack.status, questionAskedBack.answer],
    ["open", undefined],
  )
  assert.match(questionAskedBack.askedBackAt ?? "", /^\d{4}-/)
  repo.runPrTree("", "question", "answer", "NC-1499", "4.2/5", "--option", "0")
  assert.equal(
    apply("4.2/5", "--how", "no-change"),
    "The answer to the question 4.2/5 is applied: it asks for no change.\n",
  )
  assert.equal(readQuestions(planFolder)[4].status, "applied")

  // The brief of the later leaf carries the answer that concerns it.
  const plan = buildPlan()
  assert.match(
    buildBrief({
      plan,
      leaf: plan.leaves[0],
      settings: buildSettings(),
      mainCheckout: repo.root,
      briefFixed: readDefaultBriefFixed(),
      answersToCarry: questions.filter(
        (question) => question.applied?.how === "brief-note",
      ),
    }),
    /\nDecided by the developer, from questions other leaves raised:\n- « Keep the 24 columns on a phone\? » → « No, 12 — Twelve\. » \(asked by the leaf 4\.2\)\n/,
  )
})

test("an answer is said as the option picked, the developer's words, or both; a question without a thread names none in a follow-up's brief", () => {
  const answered = buildQuestion("4.2/1", "answered")
  const at = "2026-11-27T09:00:00.000Z"
  /** @param {{ option?: number, words?: string }} answer */
  const withAnswer = (answer) => ({
    ...answered,
    answer: {
      ...answer,
      at,
      via: /** @type {const} */ ("page"),
      inboxItem: "20261127T090000000Z-00-answer-0f3a9c",
    },
  })
  assert.deepEqual(
    [
      describeAnswer(withAnswer({ option: 0 })),
      describeAnswer(withAnswer({ words: "Ask the designer." })),
      describeAnswer(withAnswer({ option: 1, words: "On phones only." })),
    ],
    ["Yes", "Ask the designer.", "No, 12 — On phones only."],
  )
  const plan = buildPlan()
  assert.match(
    buildFollowUpBrief({
      story: plan.story,
      leaf: plan.leaves[1],
      settings: buildSettings(),
      whatToDo: "Use 12 columns.",
      answeredQuestion: withAnswer({ option: 1 }),
      decidedAfterFirstBrief: [],
      pullRequestUrl: null,
      worktree: "/repo/worktree",
      branch: "NC-1520-day-timeline",
      slot: 0,
      reviewToAddTo: null,
      firstBriefFile: "/repo/briefs/4.2.md",
    }),
    /\nThe developer's answer: « No, 12 »\n\n## Where\n/,
  )
})

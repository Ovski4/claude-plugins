// @ts-check
// The questions of a plan's leaves: kept from the reports, then what they change in the
// state: the leaf's status, the developer's queue, the review that waits, and the page.
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { listLeavesOfState } from "../scripts/lib/computeState.mjs"
import {
  openQuestionsOfReport,
  readQuestions,
} from "../scripts/lib/questions.mjs"
import { describeState } from "../scripts/lib/statusText.mjs"
import { buildFollowPageData } from "./support/followPageFixtures.mjs"
import { computeStateOfPlan } from "./support/leafFactsFixtures.mjs"
import { openPage } from "./support/pageDom.mjs"
import {
  buildFactsOfReportedLeaf,
  buildStackedPlan,
  MARKED_READY,
} from "./support/stackedStory.mjs"

const ASKED = {
  id: "q1",
  text: "Keep the 24 columns on a phone?",
  options: ["Yes", "No, 12"],
  recommended: 1,
}

/**
 * @param {string} id
 * @param {"open" | "answered" | "applied"} status
 * @returns {import("../scripts/lib/questions.mjs").Question}
 */
const buildQuestion = (id, status) => ({
  id,
  leaf: id.split("/")[0],
  launchAt: "2026-11-27T08:02:11.000Z",
  askedAt: "2026-11-27T08:30:00.000Z",
  text: ASKED.text,
  options: ASKED.options,
  recommended: 1,
  status,
})

test("an accepted report opens its questions, numbered per leaf; registered again, it replaces those nobody answered", (testContext) => {
  const planFolder = fs.mkdtempSync(path.join(os.tmpdir(), "pr-tree-test-"))
  testContext.after(() => fs.rmSync(planFolder, { recursive: true }))
  const first = { leafId: "4.2", launchAt: "2026-11-27T08:02:11.000Z" }
  /**
   * @param {object} report
   * @param {import("../scripts/lib/report.mjs").ReportQuestion[]} reportQuestions
   */
  const open = (report, reportQuestions) =>
    openQuestionsOfReport(planFolder, {
      ...first,
      ...report,
      reportQuestions,
      now: "2026-11-27T08:30:00.000Z",
    }).map((question) => question.id)

  // A report without a question writes nothing.
  assert.deepEqual(open({}, []), [])
  assert.deepEqual(fs.readdirSync(planFolder), [])
  assert.deepEqual(readQuestions(planFolder), [])

  assert.deepEqual(open({}, [ASKED, { ...ASKED, id: "q2" }]), [
    "4.2/1",
    "4.2/2",
  ])
  assert.deepEqual(readQuestions(planFolder)[0], buildQuestion("4.2/1", "open"))
  assert.deepEqual(open({ leafId: "4.1" }, [ASKED]), ["4.1/1"])
  // The same report registered again: its open questions are replaced.
  assert.deepEqual(open({}, [ASKED]), ["4.2/1"])
  // An answered question stays, and the numbering goes on after it.
  fs.writeFileSync(
    path.join(planFolder, "questions.json"),
    JSON.stringify([buildQuestion("4.2/1", "answered")]),
  )
  assert.deepEqual(open({}, [ASKED]), ["4.2/2"])
  assert.deepEqual(open({ launchAt: "2026-11-27T09:00:00.000Z" }, [ASKED]), [
    "4.2/3",
  ])
  assert.deepEqual(
    readQuestions(planFolder).map(({ id, status }) => `${id} ${status}`),
    ["4.2/1 answered", "4.2/2 open", "4.2/3 open"],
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
          `${item.type} ${item.node.kind === "leaf" ? item.node.id : ""}`,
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
      ["question", "waiting", 2, ["merge 2"]],
      ["to-review", "yours", 2, ["merge 2", "review 3"]],
    ],
  )
  assert.deepEqual(open.developerQueue[0], {
    type: "answer",
    node: { kind: "leaf", id: "3" },
    prNumber: 2103,
    url: "https://github.com/example-org/navixis/pull/2103",
    question: buildQuestion("3/1", "open"),
    unblocks: ["4"],
    lines: 176,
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
      page
        .findAll(".queue-item")
        .map((item) =>
          [...item.children].map((part) => part.textContent).join(" | "),
        )[0],
    ]
  }
  assert.deepEqual(await readPage(open), [
    "Question pour toi",
    "Répondre | 3 · History leftovers | Keep the 24 columns on a phone? | bloque 1 feuille",
  ])
  assert.equal(
    (await readPage(computeWith([buildQuestion("3/1", "answered")])))[0],
    "Réponse envoyée",
  )
})

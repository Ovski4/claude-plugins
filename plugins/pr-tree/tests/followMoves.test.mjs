// @ts-check
// The developer's moves in the Follow view, but for the answers to a leaf's questions
// (followQuestions.test.mjs): asking for changes on a leaf's pull request, picking the
// leaves to launch, setting how many agents work at a time.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildCheckRun } from "./support/githubFixtures.mjs"
import {
  buildFollowedState,
  buildFollowedStateWithQuestions,
  buildFollowPageData,
} from "./support/followPageFixtures.mjs"
import { buildQuestion } from "./support/questionFixtures.mjs"
import { NOTHING_OF_A_PULL_REQUEST } from "../scripts/lib/developerQueue.mjs"
import { buildServerStandIn, letThePageRead } from "./support/serverStandIn.mjs"
import { pickLeaf, readHandOver } from "./support/followMovesOnPage.mjs"
import { openPage } from "./support/pageDom.mjs"
import { buildFactsOfReportedLeaf } from "./support/stackedStory.mjs"

process.env.TZ = "UTC"

/**
 * The followed story, its leaf 3 to review and its leaf 4 at work.
 * @param {Partial<Parameters<typeof buildFollowedState>[0]>} [facts]
 */
const buildStateOfMoves = (facts = {}) =>
  buildFollowedState({
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", { isDraft: false }),
      3: buildFactsOfReportedLeaf("3", {
        checks: [buildCheckRun("lint", "SUCCESS")],
      }),
      4: buildFactsOfReportedLeaf("4", null, { report: null }),
    },
    ...facts,
  })

test("changes are asked on a leaf whose pull request is open and that no agent works on; a server that does not answer leaves the text to paste", async () => {
  const state = buildStateOfMoves()
  const server = buildServerStandIn({ inboxAnswers: ["unreachable", 201] })
  const page = await openPage({
    pageData: buildFollowPageData({ state, token: "the-token" }),
    fetch: server.fetch,
  })
  // The agent of the leaf 4 is at work: nothing to ask yet.
  pickLeaf(page, "4")
  assert.equal(page.findAll("#follow-panel .changes-request").length, 0)

  pickLeaf(page, "3")
  assert.deepEqual(
    [
      page.find("#follow-panel .changes-request .words-field span").textContent,
      readHandOver(page, "changes:3"),
    ],
    [
      "Demander des changements sur cette feuille",
      {
        button: "Demander ces changements",
        isDisabled: true,
        note: null,
        textToPaste: null,
      },
    ],
  )
  const findWords = () =>
    /** @type {HTMLTextAreaElement} */ (
      page.find("#follow-panel .changes-request .words-field textarea")
    )
  page.fill(findWords(), "Rename the helper.")
  findWords().focus()
  findWords().setSelectionRange(2, 4)
  page.find('[data-hand-over="changes:3"]').click()
  await letThePageRead(page)
  const expectedText = `Changes requested on the leaf 3 of NC-1499: « Rename the helper. »
Keep it with pr-tree inbox add NC-1499 --type changes-requested, my words unchanged.`
  assert.deepEqual(
    [readHandOver(page, "changes:3"), page.copiedTexts, findWords().value],
    [
      {
        button: "Demander ces changements",
        isDisabled: false,
        note: "Le serveur ne répond pas : colle ce texte dans la conversation.",
        textToPaste: expectedText,
      },
      [expectedText],
      "Rename the helper.",
    ],
  )

  page.find('[data-hand-over="changes:3"]').click()
  await letThePageRead(page)
  assert.deepEqual(server.inboxRequests.at(-1)?.items, [
    { type: "changes-requested", leaf: "3", words: "Rename the helper." },
  ])
  // Kept: the request shows as sent, until a state holds it, and cannot be sent again.
  assert.deepEqual(
    [
      page.findAll("#follow-panel .changes-request").length,
      page.find("#follow-panel .hand-over-note").textContent,
    ],
    [
      0,
      "Demande envoyée : l'orchestrateur relance un agent sur cette feuille.",
    ],
  )
})

test("a state the server sends says what waits in the inbox, and keeps the keyboard in the field being typed in, whatever it adds above", async () => {
  const questionsOfLeaves = { 3: [buildQuestion("3/1", "open")], 4: [] }
  const stateWithRequest = buildFollowedStateWithQuestions(questionsOfLeaves, {
    inboxItems: [
      {
        id: "20261127T090000000Z-00-changes-requested-0a1b2c",
        at: "2026-11-27T09:00:00.000Z",
        via: "page",
        type: "changes-requested",
        leaf: "3",
        words: "Rename the helper.",
      },
    ],
  })
  // A card comes first in the queue: every control of the view moves down by one.
  const requested = {
    ...stateWithRequest,
    developerQueue: [
      { ...NOTHING_OF_A_PULL_REQUEST, type: /** @type {const} */ ("approve") },
      ...stateWithRequest.developerQueue,
    ],
  }
  const server = buildServerStandIn({ inboxAnswers: [], states: [requested] })
  const page = await openPage({
    pageData: buildFollowPageData({
      state: buildFollowedStateWithQuestions(questionsOfLeaves),
      token: "the-token",
    }),
    fetch: server.fetch,
  })
  // The developer types an answer to the leaf's question.
  page.find('#queue [data-answer-questions="3"]').click()
  const findWords = () =>
    /** @type {HTMLTextAreaElement} */ (page.find(".answer-words textarea"))
  page.fill(findWords(), "On phones only.")
  findWords().focus()
  findWords().setSelectionRange(3, 5)
  await letThePageRead(page)
  assert.deepEqual(
    [
      page.find("#follow-panel [data-changes-waiting]").textContent,
      // A second request cannot be written while the first waits.
      page.findAll("#follow-panel .changes-request").length,
      page.document.activeElement === findWords(),
      findWords().value,
      findWords().selectionStart,
      findWords().selectionEnd,
    ],
    [
      "Des changements sont demandés : l'orchestrateur relance un agent sur cette feuille.",
      0,
      true,
      "On phones only.",
      3,
      5,
    ],
  )
})

/** The followed story, with the plan's own items and a wave to pick in the queue. */
const buildStateWithPlanItems = () => {
  const state = buildStateOfMoves()
  return {
    ...state,
    developerQueue: [
      {
        ...NOTHING_OF_A_PULL_REQUEST,
        type: /** @type {const} */ ("decide"),
        planQuestion: { id: "p1", text: "One PR per sub-task?", options: [] },
      },
      { ...NOTHING_OF_A_PULL_REQUEST, type: /** @type {const} */ ("approve") },
      {
        ...NOTHING_OF_A_PULL_REQUEST,
        type: /** @type {const} */ ("pick-wave"),
        wave: { leaves: ["3", "4", "9"], freeSlots: 1, proposed: ["3"] },
      },
    ],
  }
}

test("what waits in the Plan view is a card that shows it; the wave is picked in its card, from its proposal, no more leaves than the free slots", async () => {
  const server = buildServerStandIn({ inboxAnswers: [201] })
  const page = await openPage({
    pageData: buildFollowPageData({
      state: buildStateWithPlanItems(),
      token: "the-token",
    }),
    fetch: server.fetch,
  })
  assert.deepEqual(
    [
      page.get("queue-title").textContent,
      page
        .findAll("#queue > li > .queue-item")
        .map((card) => [
          card.tagName,
          card.querySelector(".item-badge")?.textContent,
          card.querySelector("strong, .leaf-detail")?.textContent,
        ]),
    ],
    [
      "À toi (3)",
      [
        ["BUTTON", "Décider", "One PR per sub-task?"],
        [
          "BUTTON",
          "Approuver",
          "Le plan n'enfreint aucune règle : à approuver dans la vue Plan.",
        ],
        ["DIV", "Choisir la vague", "1 emplacement libre"],
      ],
    ],
  )
  const readBoxes = () =>
    page
      .findAll("#queue [data-wave-leaf]")
      .map((box) => [
        box.getAttribute("data-wave-leaf"),
        /** @type {HTMLInputElement} */ (box).checked,
        box.parentElement?.textContent,
      ])
  assert.deepEqual(readBoxes(), [
    ["3", true, "3 · History leftovers"],
    ["4", false, "4 · Seed report"],
    // A leaf the state does not hold is named by its id alone.
    ["9", false, "9 · "],
  ])
  // One free slot: once one leaf is ticked, the others cannot be.
  const readDisabledBoxes = () =>
    page
      .findAll("#queue [data-wave-leaf]")
      .filter((box) => /** @type {HTMLInputElement} */ (box).disabled)
      .map((box) => box.getAttribute("data-wave-leaf"))
  assert.deepEqual(readDisabledBoxes(), ["4", "9"])
  // Nothing ticked: nothing to send. Then the developer's own pick.
  page.find('#queue [data-wave-leaf="3"]').click()
  assert.equal(readHandOver(page, "wave").isDisabled, true)
  page.find('#queue [data-wave-leaf="4"]').click()
  assert.deepEqual(
    [readHandOver(page, "wave"), readBoxes().map(([, isTicked]) => isTicked)],
    [
      {
        button: "Lancer ces feuilles",
        isDisabled: false,
        note: null,
        textToPaste: null,
      },
      [false, true, false],
    ],
  )
  assert.deepEqual(readDisabledBoxes(), ["3", "9"])
  page.find('[data-hand-over="wave"]').click()
  await letThePageRead(page)
  assert.deepEqual(server.inboxRequests.at(-1)?.items, [
    { type: "wave-picked", leaves: ["4"] },
  ])
  assert.deepEqual(
    [
      page.findAll("#queue [data-wave-leaf]").length,
      page.find("#queue .wave-to-pick .hand-over-note").textContent,
    ],
    [0, "Vague envoyée : l'orchestrateur lance ces feuilles."],
  )

  // A card of the plan shows the Plan view.
  page.find('#queue [data-queue="decide"]').click()
  assert.deepEqual(
    [page.get("plan-view").hidden, page.get("follow-view").hidden],
    [false, true],
  )
})

test("a page written as a file gives the wave picked as a text to paste", async () => {
  const page = await openPage({
    pageData: buildFollowPageData({ state: buildStateWithPlanItems() }),
  })
  page.find('#queue [data-wave-leaf="3"]').click()
  page.find('#queue [data-wave-leaf="4"]').click()
  page.find('[data-hand-over="wave"]').click()
  await page.settle()
  assert.equal(
    readHandOver(page, "wave").textToPaste,
    `Leaves to launch now on NC-1499: 4
Keep it with pr-tree inbox add NC-1499 --type wave-picked --leaves 4`,
  )
})

test("a wave picked that waits for the orchestrator shows as a lasting note in the queue, in place of the empty queue's sentence", async () => {
  const stateWithPickWaiting = buildStateOfMoves({
    inboxItems: [
      {
        id: "20261127T090000000Z-00-wave-picked-0a1b2c",
        at: "2026-11-27T09:00:00.000Z",
        via: "page",
        type: "wave-picked",
        leaves: ["3", "4"],
      },
    ],
  })
  const page = await openPage({
    pageData: buildFollowPageData({
      state: { ...stateWithPickWaiting, developerQueue: [] },
    }),
  })
  assert.deepEqual(
    [
      page.find("#queue [data-wave-waiting]").textContent,
      page.find("#queue [data-wave-waiting]").getAttribute("data-wave-waiting"),
      page.get("queue-empty").hidden,
    ],
    ["Vague envoyée : l'orchestrateur lance 3, 4.", "3,4", true],
  )
})

test("the number of agents at a time is set in the Follow view of a page given by a server, which shows the number its state counts", async () => {
  const server = buildServerStandIn({
    inboxAnswers: [
      201,
      {
        error:
          "The number of agents at a time must be a whole number, 1 or more.",
      },
      "unreachable",
    ],
  })
  const page = await openPage({
    pageData: buildFollowPageData({
      state: buildStateOfMoves(),
      token: "the-token",
    }),
    fetch: server.fetch,
  })
  const findField = () =>
    /** @type {HTMLInputElement} */ (page.find("#agents-at-a-time input"))
  const readNote = () =>
    page.find("#agents-at-a-time .hand-over-note").textContent
  assert.deepEqual(
    [page.get("agents-at-a-time").hidden, findField().value],
    [false, "2"],
  )
  // Emptied, under 1 or a fraction: nothing is sent, and the number that holds shows.
  for (const refusedValue of ["", "0", "2.5"]) {
    page.fill(findField(), refusedValue, "change")
    assert.equal(findField().value, "2")
  }
  assert.deepEqual(server.inboxRequests, [])

  page.fill(findField(), "4", "change")
  await letThePageRead(page)
  assert.deepEqual(
    [
      server.inboxRequests.map(({ address, method, token, items }) => ({
        address,
        method,
        token,
        items,
      })),
      readNote(),
    ],
    [
      [
        {
          address: "/api/preferences/agents-at-a-time",
          method: "POST",
          token: "the-token",
          items: { agentsAtATime: 4 },
        },
      ],
      "Enregistré : vaut dès le prochain lancement, les agents au travail finissent.",
    ],
  )
  server.sendState(buildStateOfMoves({ agentsAtATime: 3 }))
  await letThePageRead(page)
  assert.equal(findField().value, "3")

  // A number being typed is left as it is when a state arrives.
  page.get("settings-button").click()
  findField().focus()
  page.fill(findField(), "7")
  server.sendState(buildStateOfMoves({ agentsAtATime: 3 }))
  await letThePageRead(page)
  assert.equal(findField().value, "7")
  findField().blur()

  page.fill(findField(), "5", "change")
  await letThePageRead(page)
  // Not saved: the field shows again the number that holds.
  assert.deepEqual(
    [readNote(), findField().value],
    [
      "Refusé : The number of agents at a time must be a whole number, 1 or more.",
      "3",
    ],
  )
  page.fill(findField(), "6", "change")
  await letThePageRead(page)
  assert.equal(readNote(), "Le serveur ne répond pas : rien n'est enregistré.")
})

test("a page written as a file has no field for the number of agents at a time", async () => {
  const page = await openPage({
    pageData: buildFollowPageData({ state: buildStateOfMoves() }),
  })
  assert.equal(page.get("agents-at-a-time").hidden, true)
})

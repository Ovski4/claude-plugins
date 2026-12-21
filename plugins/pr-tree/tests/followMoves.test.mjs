// @ts-check
// The developer's moves in the panel of the Follow view: answering a question a leaf's
// agent asked, and asking for changes on a leaf's pull request.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildCheckRun } from "./support/githubFixtures.mjs"
import {
  buildFollowedState,
  buildFollowPageData,
} from "./support/followPageFixtures.mjs"
import { buildQuestion } from "./support/questionFixtures.mjs"
import { NOTHING_OF_A_PULL_REQUEST } from "../scripts/lib/developerQueue.mjs"
import {
  buildServerStandIn,
  KEPT_AT,
  letThePageRead,
} from "./support/serverStandIn.mjs"
import { openPage } from "./support/pageDom.mjs"
import { buildFactsOfReportedLeaf } from "./support/stackedStory.mjs"

process.env.TZ = "UTC"

const OPEN_QUESTION = {
  ...buildQuestion("3/1", "open"),
  context: "The drawing shows the desktop only.",
  designerDraft: "Which grid on a phone?",
}
/** @type {import("../scripts/lib/questions.mjs").Question} */
const ANSWERED_QUESTION = {
  ...buildQuestion("3/2", "answered"),
  text: "Keep the legend?",
  answer: {
    option: 0,
    words: "Under the grid.",
    at: "2026-11-27T08:40:00.000Z",
    via: "page",
    inboxItem: "an-item",
  },
}

/**
 * The followed story, its leaf 3 reported with questions.
 * @param {import("../scripts/lib/questions.mjs").Question[]} questions
 * @param {Partial<Parameters<typeof buildFollowedState>[0]>} [facts]
 */
const buildStateWithQuestions = (questions, facts = {}) =>
  buildFollowedState({
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", { isDraft: false }),
      3: buildFactsOfReportedLeaf(
        "3",
        { checks: [buildCheckRun("lint", "SUCCESS")] },
        { questions },
      ),
      4: buildFactsOfReportedLeaf("4", null, { report: null }),
    },
    ...facts,
  })

/**
 * @param {import("./support/pageDom.mjs").OpenedPage} page
 * @param {string} leafId
 */
const pickLeaf = (page, leafId) =>
  page.find(`tr[data-followed-leaf="${leafId}"] .node-pick`).click()

/**
 * @param {import("./support/pageDom.mjs").OpenedPage} page
 * @param {string} move
 */
const readHandOver = (page, move) => {
  const button = /** @type {HTMLButtonElement} */ (
    page.find(`[data-hand-over="${move}"]`)
  )
  const parent = /** @type {HTMLElement} */ (button.parentElement)
  return {
    button: button.textContent,
    isDisabled: button.disabled,
    note: parent.querySelector(".hand-over-note")?.textContent ?? null,
    textToPaste:
      /** @type {HTMLTextAreaElement | null} */ (
        parent.querySelector("[data-text-of-hand-over]")
      )?.value ?? null,
  }
}

test("a question of a leaf is answered in its panel: an option, the developer's words or both go to the inbox, and the answer shows as sent", async () => {
  const state = buildStateWithQuestions([OPEN_QUESTION, ANSWERED_QUESTION])
  const server = buildServerStandIn({
    inboxAnswers: [{ error: "the question 3/1 is answered already" }, 201],
  })
  const page = await openPage({
    pageData: buildFollowPageData({ state, token: "the-token" }),
    fetch: server.fetch,
  })
  pickLeaf(page, "3")
  const question = page.find('#follow-panel fieldset[data-question="3/1"]')
  assert.deepEqual(
    [
      question.querySelector("legend")?.textContent,
      question.querySelector("legend + p")?.textContent,
      [...question.querySelectorAll("label:not(.words-field) span")].map(
        (option) => option.textContent,
      ),
      question.querySelector(".words-field span")?.textContent,
      question.querySelector(".designer-draft")?.textContent,
      readHandOver(page, "answer:3/1"),
      // The question answered already waits for the orchestrator.
      page.find('#follow-panel p[data-question="3/2"]').textContent,
    ],
    [
      "Keep the 24 columns on a phone?",
      "The drawing shows the desktop only.",
      ["Yes", "No, 12 (recommandée par l'agent)"],
      "Avec tes mots",
      "Which grid on a phone?",
      {
        button: "Envoyer la réponse",
        isDisabled: true,
        note: null,
        textToPaste: null,
      },
      "Keep the legend? Ta réponse : « Yes — Under the grid. ». L'orchestrateur l'applique.",
    ],
  )

  // Words alone, then an option with them: the button waits for one of the two.
  const findWords = () =>
    /** @type {HTMLTextAreaElement} */ (
      page.find('fieldset[data-question="3/1"] textarea')
    )
  page.fill(findWords(), "  ")
  assert.equal(readHandOver(page, "answer:3/1").isDisabled, true)
  page.fill(findWords(), " On phones only. ")
  assert.equal(readHandOver(page, "answer:3/1").isDisabled, false)
  page.findAll('fieldset[data-question="3/1"] input[type="radio"]')[1].click()

  // Another leaf is looked at meanwhile: what was prepared is found again.
  pickLeaf(page, "2")
  pickLeaf(page, "3")
  assert.deepEqual(
    [
      findWords().value,
      /** @type {HTMLInputElement} */ (
        page.findAll('fieldset[data-question="3/1"] input[type="radio"]')[1]
      ).checked,
    ],
    [" On phones only. ", true],
  )

  // Refused: the server's reason, and the answer stays prepared.
  page.find('[data-hand-over="answer:3/1"]').click()
  page.find('[data-hand-over="answer:3/1"]').click()
  await letThePageRead(page)
  assert.deepEqual(server.inboxRequests, [
    {
      address: "/api/plans/NC-1499/inbox",
      method: "POST",
      token: "the-token",
      contentType: "application/json",
      items: [
        {
          type: "answer",
          question: "3/1",
          option: 1,
          words: "On phones only.",
        },
      ],
    },
  ])
  assert.deepEqual(readHandOver(page, "answer:3/1"), {
    button: "Envoyer la réponse",
    isDisabled: false,
    note: "Le serveur a refusé l'envoi : the question 3/1 is answered already",
    textToPaste: null,
  })

  // Kept: the question stops asking, until the server's state says the same.
  page.find('[data-hand-over="answer:3/1"]').click()
  await letThePageRead(page)
  assert.deepEqual(
    [
      page.findAll('#follow-panel fieldset[data-question="3/1"]').length,
      page.find('#follow-panel p[data-question="3/1"]').textContent,
    ],
    [0, "Réponse envoyée : l'orchestrateur l'applique."],
  )
})

test("a question without context shows its options alone, an applied one leaves the panel, and the state that holds a kept answer says it in place of the note", async () => {
  const state = buildStateWithQuestions([
    buildQuestion("3/1", "open"),
    // Its answer is not in the state yet: only that it was given.
    buildQuestion("3/2", "answered"),
    buildQuestion("3/3", "applied"),
  ])
  const server = buildServerStandIn({ inboxAnswers: [201] })
  const page = await openPage({
    pageData: buildFollowPageData({ state, token: "the-token" }),
    fetch: server.fetch,
  })
  await letThePageRead(page)
  pickLeaf(page, "3")
  const question = page.find('#follow-panel fieldset[data-question="3/1"]')
  assert.deepEqual(
    [
      question.querySelectorAll(".page-hint, pre").length,
      page.find('#follow-panel p[data-question="3/2"]').textContent,
      page.findAll('#follow-panel [data-question="3/3"]').length,
    ],
    [0, "Réponse envoyée : l'orchestrateur l'applique.", 0],
  )

  page.findAll('fieldset[data-question="3/1"] input[type="radio"]')[0].click()
  page.find('[data-hand-over="answer:3/1"]').click()
  await letThePageRead(page)
  /** @type {import("../scripts/lib/questions.mjs").Question} */
  const answeredQuestion = {
    ...buildQuestion("3/1", "answered"),
    answer: { option: 0, at: KEPT_AT, via: "page", inboxItem: "an-item" },
  }
  server.sendState({
    ...buildStateWithQuestions([answeredQuestion]),
    generatedAt: KEPT_AT,
  })
  await letThePageRead(page)
  assert.match(
    page.find('#follow-panel p[data-question="3/1"]').textContent ?? "",
    / Ta réponse : « .+ »\. L'orchestrateur l'applique\.$/,
  )
})

test("changes are asked on a leaf whose pull request is open and that no agent works on; a server that does not answer leaves the text to paste", async () => {
  const state = buildStateWithQuestions([])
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
  const stateWithRequest = buildStateWithQuestions([OPEN_QUESTION], {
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
  // A card comes first in the queue: every control of the panel moves down by one.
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
      state: buildStateWithQuestions([OPEN_QUESTION]),
      token: "the-token",
    }),
    fetch: server.fetch,
  })
  pickLeaf(page, "3")
  const findWords = () =>
    /** @type {HTMLTextAreaElement} */ (
      page.find('fieldset[data-question="3/1"] textarea')
    )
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

test("a page written as a file gives each move as a text to paste in the conversation", async () => {
  const page = await openPage({
    pageData: buildFollowPageData({
      state: buildStateWithQuestions([OPEN_QUESTION]),
    }),
    clipboard: "refuses",
  })
  pickLeaf(page, "3")
  assert.equal(
    readHandOver(page, "answer:3/1").button,
    "Copier pour la conversation",
  )
  // In their own words only.
  page.fill(
    page.find('fieldset[data-question="3/1"] textarea'),
    "Ask the designer.",
  )
  page.find('[data-hand-over="answer:3/1"]').click()
  await page.settle()
  assert.deepEqual(readHandOver(page, "answer:3/1"), {
    button: "Copier pour la conversation",
    isDisabled: false,
    note: "Colle ce texte dans la conversation.",
    textToPaste: `Answer to the question 3/1 of NC-1499: « Ask the designer. »
Keep it with pr-tree inbox add NC-1499 --type answer, my words unchanged.`,
  })
  // An option alone.
  page.fill(
    page.find('fieldset[data-question="3/1"] textarea:not([readonly])'),
    "",
  )
  page.findAll('fieldset[data-question="3/1"] input[type="radio"]')[0].click()
  page.find('[data-hand-over="answer:3/1"]').click()
  await page.settle()
  assert.match(
    /** @type {string} */ (readHandOver(page, "answer:3/1").textToPaste),
    /^Answer to the question 3\/1 of NC-1499: option 0, "Yes"\n/,
  )
})

/** The followed story, with the plan's own items and a wave to pick in the queue. */
const buildStateWithPlanItems = () => {
  const state = buildStateWithQuestions([])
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
  const stateWithPickWaiting = buildStateWithQuestions([], {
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
      state: buildStateWithQuestions([]),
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
  server.sendState(buildStateWithQuestions([], { agentsAtATime: 3 }))
  await letThePageRead(page)
  assert.equal(findField().value, "3")

  // A number being typed is left as it is when a state arrives.
  page.get("settings-button").click()
  findField().focus()
  page.fill(findField(), "7")
  server.sendState(buildStateWithQuestions([], { agentsAtATime: 3 }))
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
    pageData: buildFollowPageData({ state: buildStateWithQuestions([]) }),
  })
  assert.equal(page.get("agents-at-a-time").hidden, true)
})

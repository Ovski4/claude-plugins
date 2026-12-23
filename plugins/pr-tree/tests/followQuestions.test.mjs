// @ts-check
// The questions a leaf's agent asked, in the Follow view: one card of the queue and one
// block of the panel per leaf, and the dialog where they are answered one at a time
// and sent together.
import assert from "node:assert/strict"
import { test } from "node:test"
import { pickLeaf, readHandOver } from "./support/followMovesOnPage.mjs"
import {
  buildFollowedStateWithQuestions,
  buildFollowPageData,
} from "./support/followPageFixtures.mjs"
import { openPage, readTexts } from "./support/pageDom.mjs"
import { buildQuestion } from "./support/questionFixtures.mjs"
import {
  buildServerStandIn,
  KEPT_AT,
  letThePageRead,
} from "./support/serverStandIn.mjs"

process.env.TZ = "UTC"

/** @typedef {import("../scripts/lib/questions.mjs").Question} Question */
/** @typedef {import("./support/pageDom.mjs").OpenedPage} OpenedPage */

/** @type {Question} */
const QUESTION_WITH_TITLE = {
  ...buildQuestion("3/1", "open"),
  title: "Columns on a phone",
  context: "The drawing shows the desktop only.",
  designerDraft: "Which grid on a phone?",
}
/** @type {Question} */
const QUESTION_WITHOUT_TITLE = {
  ...buildQuestion("3/2", "open"),
  text: "Where does the legend go?",
  options: ["Under the grid", "In the footer", "Nowhere"],
  recommended: undefined,
}
/** @type {Question} */
const ANSWERED_QUESTION = {
  ...buildQuestion("3/3", "answered"),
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
 * @param {OpenedPage} page
 * @returns what each card of questions of the queue says: the leaf, how many questions,
 *   the leaves it holds, each question by its rank and name, and its button
 */
const readCardsOfQuestions = (page) =>
  page.findAll('#queue [data-queue="answer"]').map((card) => ({
    heading: readTexts([
      ...card.querySelectorAll(".questions-card-heading strong, .leaf-detail"),
    ]),
    names: readTexts([...card.querySelectorAll(".question-names li")]),
    button: card.querySelector("button")?.textContent,
  }))

/**
 * @param {OpenedPage} page
 * @returns what the dialog says of the leaf's questions: its heading, each question
 *   of its list, and the question shown
 */
const readQuestionsView = (page) => ({
  heading: readTexts(page.findAll("#questions-view header :is(h2, p)")),
  steps: page
    .findAll("#questions-view .question-step")
    .map((step) =>
      [
        step.getAttribute("aria-current") === "step" ? "→" : "",
        ...readTexts([...step.children]),
      ].join("|"),
    ),
  questionShown: page.find(".question-shown").getAttribute("data-question"),
  rank: page.find(".question-rank").textContent,
  moves: page
    .findAll("[data-move-to-question]")
    .map(
      (move) =>
        `${move.textContent}${move.getAttribute("aria-disabled") === "true" ? " (at the end)" : ""}`,
    ),
})

/**
 * @param {OpenedPage} page
 * @returns the options of the question shown, those picked marked
 */
const readOptions = (page) =>
  page
    .findAll(".answer-choice")
    .map((choice) =>
      [
        /** @type {HTMLInputElement} */ (choice.querySelector("input")).checked
          ? "●"
          : "○",
        ...readTexts([...choice.querySelectorAll("span")]),
      ].join("|"),
    )

/** @param {OpenedPage} page */
const findWords = (page) =>
  /** @type {HTMLTextAreaElement} */ (page.find(".answer-words textarea"))

/**
 * @param {OpenedPage} page
 * @returns {boolean[]} whether the dialog of the questions, then its veil over the
 *   Follow view, is shown
 */
const readWhatIsShown = (page) => [
  !page.get("questions-view").hidden,
  !page.get("questions-veil").hidden,
]

test("the questions of a leaf share one card of the queue and one block of its panel; the dialog shows one at a time, and one button sends every answer prepared", async () => {
  const state = buildFollowedStateWithQuestions({
    3: [QUESTION_WITH_TITLE, QUESTION_WITHOUT_TITLE, ANSWERED_QUESTION],
    4: [buildQuestion("4/1", "open")],
  })
  const server = buildServerStandIn({
    inboxAnswers: [{ error: "the question 3/1 is answered already" }, 201],
  })
  const page = await openPage({
    pageData: buildFollowPageData({ state, token: "the-token" }),
    fetch: server.fetch,
  })
  assert.deepEqual(
    [page.get("queue-title").textContent, readCardsOfQuestions(page)],
    [
      "À toi (4)",
      [
        {
          heading: ["3 · History leftovers", "2 questions · bloque 1 feuille"],
          names: ["1Columns on a phone", "2Where does the legend go?"],
          button: "Répondre aux 2",
        },
        {
          heading: ["4 · Seed report", "1 question"],
          names: ["1Keep the 24 columns on a phone?"],
          button: "Répondre",
        },
      ],
    ],
  )

  // The panel of the leaf names its questions to answer, and says the answer given.
  pickLeaf(page, "3")
  assert.deepEqual(
    [
      readTexts([...page.find("#follow-panel .questions-to-answer").children]),
      page.findAll("#follow-panel :is(fieldset, input)").length,
      page.find('#follow-panel p[data-question="3/3"]').textContent,
    ],
    [
      [
        "2 questions pour toi",
        "1Columns on a phone2Where does the legend go?",
        "Répondre aux 2",
      ],
      0,
      "Keep the legend? Ta réponse : « Yes — Under the grid. ». L'orchestrateur l'applique.",
    ],
  )

  // The dialog opens over the rest, the keyboard on its title.
  page.find("#follow-panel [data-answer-questions]").click()
  assert.deepEqual(
    [
      readWhatIsShown(page),
      page.document.activeElement?.id,
      readQuestionsView(page),
      readTexts(page.findAll(".question-text, .question-context > *")),
      page.find(".answer-choices legend").textContent,
      readOptions(page),
      page.find(".answer-words span").textContent,
      findWords(page).placeholder,
      readTexts([...page.find(".designer-draft-fold").children]),
      page.find("#questions-close").textContent,
      readHandOver(page, "answers:3"),
    ],
    [
      [true, true],
      "questions-title",
      {
        heading: ["3 · History leftovers", "2 questions pour toi · 0 répondue"],
        steps: [
          "→||Question 1||Columns on a phone",
          "||Question 2||Where does the legend go?",
        ],
        questionShown: "3/1",
        rank: "Question 1 sur 2",
        moves: ["Précédente (at the end)", "Suivante"],
      },
      [
        "Keep the 24 columns on a phone?",
        "Pourquoi l'agent demande",
        "The drawing shows the desktop only.",
      ],
      "Ta réponse",
      ["○|A|Yes", "○|B|No, 12|Recommandée par l'agent"],
      "Ou avec tes mots",
      "Une autre réponse, ou une précision sur l'option choisie",
      ["Brouillon de commentaire pour le designer", "Which grid on a phone?"],
      "Fermer",
      {
        button: "Envoyer 0 réponse sur 2",
        isDisabled: true,
        note: null,
        textToPaste: null,
      },
    ],
  )

  // An option picked: the question is ticked in the list, and can be sent alone.
  page.findAll(".answer-choice input")[1].click()
  assert.deepEqual(
    [
      readQuestionsView(page).heading[1],
      readQuestionsView(page).steps[0],
      page.find(".question-step").classList.contains("prepared"),
      readHandOver(page, "answers:3"),
    ],
    [
      "2 questions pour toi · 1 répondue",
      "→|✓|Question 1|réponse préparée|Columns on a phone",
      true,
      {
        button: "Envoyer 1 réponse sur 2",
        isDisabled: false,
        note: null,
        textToPaste: null,
      },
    ],
  )

  // A state received draws the view again: the draft unfolded stays so, the option picked.
  const findDesignerDraft = () =>
    /** @type {HTMLDetailsElement} */ (page.find(".designer-draft-fold"))
  findDesignerDraft().open = true
  server.sendState(state)
  await letThePageRead(page)
  assert.deepEqual(
    [findDesignerDraft().open, readOptions(page)[1]],
    [true, "●|B|No, 12|Recommandée par l'agent"],
  )

  // The next question has no context and no draft; past the last one, nothing moves.
  page.find('[data-move-to-question="next"]').click()
  page.find('[data-move-to-question="next"]').click()
  assert.deepEqual(
    [
      readQuestionsView(page),
      readTexts(page.findAll(".question-text, .question-context > *")),
      readOptions(page),
      page.findAll(".designer-draft-fold").length,
    ],
    [
      {
        heading: ["3 · History leftovers", "2 questions pour toi · 1 répondue"],
        steps: [
          "|✓|Question 1|réponse préparée|Columns on a phone",
          "→||Question 2||Where does the legend go?",
        ],
        questionShown: "3/2",
        rank: "Question 2 sur 2",
        moves: ["Précédente", "Suivante (at the end)"],
      },
      ["Where does the legend go?"],
      ["○|A|Under the grid", "○|B|In the footer", "○|C|Nowhere"],
      0,
    ],
  )
  // Words alone are an answer; blanks are not.
  page.fill(findWords(page), "  ")
  assert.equal(
    readHandOver(page, "answers:3").button,
    "Envoyer 1 réponse sur 2",
  )
  page.fill(findWords(page), " In the footer, small. ")
  assert.equal(readHandOver(page, "answers:3").button, "Envoyer les 2 réponses")

  // Back on the first question, by the list then by the button: what was prepared is there.
  page.find('[data-question-step="3/1"]').click()
  assert.deepEqual(
    [readQuestionsView(page).questionShown, readOptions(page)[1]],
    ["3/1", "●|B|No, 12|Recommandée par l'agent"],
  )
  page.find('[data-question-step="3/2"]').click()
  page.find('[data-move-to-question="previous"]').click()
  assert.equal(readQuestionsView(page).questionShown, "3/1")

  // Refused: the server's reason, and the answers stay prepared. A second click while
  // the server answers sends nothing.
  page.find('[data-hand-over="answers:3"]').click()
  page.find('[data-hand-over="answers:3"]').click()
  await letThePageRead(page)
  assert.deepEqual(server.inboxRequests, [
    {
      address: "/api/plans/NC-1499/inbox",
      method: "POST",
      token: "the-token",
      contentType: "application/json",
      items: [
        { type: "answer", question: "3/1", option: 1 },
        { type: "answer", question: "3/2", words: "In the footer, small." },
      ],
    },
  ])
  assert.deepEqual(readHandOver(page, "answers:3"), {
    button: "Envoyer les 2 réponses",
    isDisabled: false,
    note: "Le serveur a refusé l'envoi : the question 3/1 is answered already",
    textToPaste: null,
  })

  // Kept: no question of the leaf is left to answer, so the view closes, and each one
  // shows as sent in the panel until the server's state says the same.
  page.find('[data-hand-over="answers:3"]').click()
  await letThePageRead(page)
  assert.deepEqual(
    [
      readWhatIsShown(page),
      page.findAll("#follow-panel .questions-to-answer").length,
      readTexts(
        page.findAll(
          '#follow-panel p:is([data-question="3/1"], [data-question="3/2"])',
        ),
      ),
      readCardsOfQuestions(page).map(({ heading }) => heading[0]),
    ],
    [
      [false, false],
      0,
      [
        "Réponse envoyée : l'orchestrateur l'applique.",
        "Réponse envoyée : l'orchestrateur l'applique.",
      ],
      ["4 · Seed report"],
    ],
  )
  /**
   * @param {Question} question
   * @param {Question["answer"]} answer
   */
  const markAnswered = (question, answer) => ({
    ...question,
    status: /** @type {const} */ ("answered"),
    answer,
  })
  const answerFacts = {
    at: KEPT_AT,
    via: /** @type {const} */ ("page"),
    inboxItem: "an-item",
  }
  server.sendState({
    ...buildFollowedStateWithQuestions({
      3: [
        markAnswered(QUESTION_WITH_TITLE, { option: 1, ...answerFacts }),
        markAnswered(QUESTION_WITHOUT_TITLE, {
          words: "In the footer, small.",
          ...answerFacts,
        }),
        ANSWERED_QUESTION,
      ],
      4: [buildQuestion("4/1", "open")],
    }),
    generatedAt: KEPT_AT,
  })
  await letThePageRead(page)
  assert.deepEqual(
    readTexts(
      page.findAll(
        '#follow-panel p:is([data-question="3/1"], [data-question="3/2"])',
      ),
    ),
    [
      "Keep the 24 columns on a phone? Ta réponse : « No, 12 ». L'orchestrateur l'applique.",
      "Where does the legend go? Ta réponse : « In the footer, small. ». L'orchestrateur l'applique.",
    ],
  )
})

test("some of a leaf's questions are sent and the others stay to answer; Escape and its button close the dialog, which a leaf with one question words in the singular", async () => {
  const state = buildFollowedStateWithQuestions({
    3: [
      QUESTION_WITH_TITLE,
      QUESTION_WITHOUT_TITLE,
      { ...buildQuestion("3/3", "open"), text: "Sort by date?" },
      { ...buildQuestion("3/4", "open"), text: "Show week numbers?" },
    ],
    4: [buildQuestion("4/1", "open")],
  })
  const server = buildServerStandIn({ inboxAnswers: [201, 201] })
  const page = await openPage({
    pageData: buildFollowPageData({ state, token: "the-token" }),
    fetch: server.fetch,
  })

  // From the queue: the leaf is picked in the tree under the view.
  page.find('#queue [data-answer-questions="3"]').click()
  assert.equal(
    page
      .find('tr[data-followed-leaf="3"] .node-pick')
      .getAttribute("aria-pressed"),
    "true",
  )
  page.find('[data-question-step="3/2"]').click()
  page.findAll(".answer-choice input")[2].click()
  page.find('[data-question-step="3/3"]').click()
  page.fill(findWords(page), "By name.")
  assert.equal(
    readHandOver(page, "answers:3").button,
    "Envoyer 2 réponses sur 4",
  )
  page.find('[data-hand-over="answers:3"]').click()
  await letThePageRead(page)
  assert.deepEqual(
    [
      server.inboxRequests.at(-1)?.items,
      readWhatIsShown(page),
      readQuestionsView(page),
      readHandOver(page, "answers:3"),
    ],
    [
      [
        { type: "answer", question: "3/2", option: 2 },
        { type: "answer", question: "3/3", words: "By name." },
      ],
      [true, true],
      // The questions sent left the list: the first of those left is shown.
      {
        heading: ["3 · History leftovers", "2 questions pour toi · 0 répondue"],
        steps: [
          "→||Question 1||Columns on a phone",
          "||Question 2||Show week numbers?",
        ],
        questionShown: "3/1",
        rank: "Question 1 sur 2",
        moves: ["Précédente (at the end)", "Suivante"],
      },
      {
        button: "Envoyer 0 réponse sur 2",
        isDisabled: true,
        note: "2 réponses envoyées : l'orchestrateur les applique.",
        textToPaste: null,
      },
    ],
  )
  page.findAll(".answer-choice input")[0].click()
  page.find('[data-hand-over="answers:3"]').click()
  await letThePageRead(page)
  assert.deepEqual(
    [readQuestionsView(page).heading[1], readHandOver(page, "answers:3")],
    [
      "1 question pour toi · 0 répondue",
      {
        button: "Envoyer 0 réponse sur 1",
        isDisabled: true,
        note: "Réponse envoyée : l'orchestrateur l'applique.",
        textToPaste: null,
      },
    ],
  )

  // Escape leaves the field first, then the view, then lets go of the leaf.
  findWords(page).focus()
  page.press("Escape")
  assert.deepEqual(
    [page.document.activeElement === findWords(page), readWhatIsShown(page)],
    [false, [true, true]],
  )
  page.press("Escape")
  assert.deepEqual(
    [
      readWhatIsShown(page),
      page.document.activeElement ===
        page.find("#follow-panel [data-answer-questions]"),
      page.find("#follow-panel .questions-count").textContent,
      page.find('#follow-panel p[data-question="3/2"]').textContent,
    ],
    [
      [false, false],
      true,
      "1 question pour toi",
      "Réponse envoyée : l'orchestrateur l'applique.",
    ],
  )
  page.press("Escape")
  assert.equal(page.findAll("#follow-panel .questions-to-answer").length, 0)

  // A leaf with one question; its button closes the dialog.
  page.find('#queue [data-answer-questions="4"]').click()
  assert.deepEqual(
    [readQuestionsView(page).heading, readHandOver(page, "answers:4").button],
    [
      ["4 · Seed report", "1 question pour toi · 0 répondue"],
      "Envoyer 0 réponse sur 1",
    ],
  )
  page.findAll(".answer-choice input")[0].click()
  assert.equal(readHandOver(page, "answers:4").button, "Envoyer la réponse")
  // Tab stays in the dialog. A click inside leaves it open; a click on its veil closes it.
  const tab = new page.window.KeyboardEvent("keydown", {
    key: "Tab",
    cancelable: true,
  })
  page.get("questions-title").focus()
  page.document.dispatchEvent(tab)
  assert.deepEqual(
    [tab.defaultPrevented, page.document.activeElement?.id],
    [true, "questions-close"],
  )
  page.get("questions-view").click()
  assert.deepEqual(readWhatIsShown(page), [true, true])
  page.get("questions-veil").click()
  assert.deepEqual(readWhatIsShown(page), [false, false])
  page.find('#queue [data-answer-questions="4"]').click()
  page.find("#questions-close").click()
  assert.deepEqual(readWhatIsShown(page), [false, false])

  // The state that holds no question of the leaf to answer closes the dialog opened on
  // it. An answer the state does not hold yet is said sent; an applied one says nothing.
  page.find('#queue [data-answer-questions="4"]').click()
  server.sendState(
    buildFollowedStateWithQuestions({
      3: [QUESTION_WITH_TITLE],
      4: [buildQuestion("4/1", "applied"), buildQuestion("4/2", "answered")],
    }),
  )
  await letThePageRead(page)
  assert.deepEqual(
    [
      readWhatIsShown(page),
      page
        .findAll("#follow-panel [data-question]")
        .map((note) => [note.dataset.question, note.textContent]),
    ],
    [
      [false, false],
      [["4/2", "Réponse envoyée : l'orchestrateur l'applique."]],
    ],
  )
})

test("a page written as a file gives the answers prepared as one text to paste in the conversation", async () => {
  const page = await openPage({
    pageData: buildFollowPageData({
      state: buildFollowedStateWithQuestions({
        3: [QUESTION_WITH_TITLE, QUESTION_WITHOUT_TITLE],
        4: [],
      }),
    }),
  })
  page.find('#queue [data-answer-questions="3"]').click()
  assert.deepEqual(readHandOver(page, "answers:3"), {
    button: "Copier pour la conversation",
    isDisabled: true,
    note: null,
    textToPaste: null,
  })
  // In their own words only, then an option with words.
  page.fill(findWords(page), "Ask the designer.")
  page.find('[data-move-to-question="next"]').click()
  page.findAll(".answer-choice input")[0].click()
  page.fill(findWords(page), "Small.")
  page.find('[data-hand-over="answers:3"]').click()
  await page.settle()
  const expectedText = `Answer to the question 3/1 of NC-1499: « Ask the designer. »
Keep it with pr-tree inbox add NC-1499 --type answer, my words unchanged.

Answer to the question 3/2 of NC-1499: option 0, "Under the grid" — « Small. »
Keep it with pr-tree inbox add NC-1499 --type answer, my words unchanged.`
  assert.deepEqual(
    [readHandOver(page, "answers:3"), page.copiedTexts, readWhatIsShown(page)],
    [
      {
        button: "Copier pour la conversation",
        isDisabled: false,
        note: "Colle ce texte dans la conversation.",
        textToPaste: expectedText,
      },
      [expectedText],
      // The file's state does not change: the questions stay to answer.
      [true, true],
    ],
  )
})

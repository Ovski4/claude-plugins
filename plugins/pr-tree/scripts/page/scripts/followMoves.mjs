// @ts-check
// The developer's moves the Follow view hands over: answering the questions a leaf's
// agent asked, asking for changes on a leaf's pull request, picking the leaves to
// launch. What they prepare is kept by the view, so that a state received meanwhile
// draws it again as they left it. Each move is handed over under a key that names it:
// "answers:4.2", "changes:4.2", "wave". A control the keyboard may be on carries
// `data-focus-key`, which finds it again once the view is drawn again.
import { describeAnswer } from "../../lib/describeAnswer.mjs"
import {
  buildChangesItem,
  buildTextOfChangesToPaste,
  canChangesBeAsked,
  listQuestionsToAnswer,
  nameQuestionInList,
} from "./followCompose.mjs"
import { createElement } from "./dom.mjs"

/** @typedef {import("./followView.mjs").FollowView} FollowView */
/** @typedef {import("../../lib/computeState.mjs").LeafState} LeafState */
/** @typedef {import("../../lib/inbox.mjs").GivenItem} GivenItem */

/**
 * @param {import("./sendToInbox.mjs").HandOverOutcome | undefined} outcome
 * @returns {HTMLParagraphElement | null} what the page says of the last hand-over of a
 *   move; null when it was never handed over
 */
export const drawHandOverNote = (outcome) =>
  outcome
    ? createElement("p", {
        className: "hand-over-note",
        role: "status",
        text: outcome.note,
      })
    : null

/**
 * @param {string} handOverKey the move the words are for
 * @param {string} words as typed so far
 * @param {string} label
 * @param {(words: string) => void} whenTyped
 * @returns {HTMLLabelElement} a field for the developer's own words in a move
 */
function drawWordsOfMove(handOverKey, words, label, whenTyped) {
  const field = createElement("textarea", {
    rows: "3",
    "data-focus-key": `words:${handOverKey}`,
  })
  field.value = words
  field.addEventListener("input", () => whenTyped(field.value))
  return createElement("label", { className: "words-field" }, [
    createElement("span", { text: label }),
    field,
  ])
}

/**
 * What ends a move: the button that hands it over, then what became of its last
 * hand-over, with the text to paste in the conversation when no server took it.
 * @param {FollowView} view
 * @param {string} handOverKey
 * @param {object} handOver
 * @param {() => string} handOver.describeButton what the button says in a page given by
 *   a server, for what is prepared at that moment
 * @param {(items: GivenItem[]) => string} handOver.describeKept what the view says
 *   once the inbox holds the items
 * @param {() => GivenItem[]} handOver.listItems none while nothing is prepared
 * @param {(items: GivenItem[]) => string} handOver.buildTextToPaste
 * @param {(items: GivenItem[], outcome: import("./sendToInbox.mjs").HandOverOutcome) => void} handOver.whenKept
 *   forgets what was prepared and is kept
 * @returns {{ elements: (HTMLElement | null)[], showWhatIsPrepared: () => void }}
 *   `showWhatIsPrepared`: writes the button's text again, and lets it be pressed once
 *   something is prepared
 */
export function drawHandOver(view, handOverKey, handOver) {
  const outcome = view.handOverOutcomes[handOverKey]
  const button = createElement("button", {
    type: "button",
    "data-hand-over": handOverKey,
    "data-focus-key": `hand-over:${handOverKey}`,
  })
  const showWhatIsPrepared = () => {
    button.textContent = view.isGivenByServer
      ? handOver.describeButton()
      : view.translate("move.copy")
    button.toggleAttribute("disabled", handOver.listItems().length === 0)
  }
  showWhatIsPrepared()
  button.addEventListener("click", () => {
    const items = handOver.listItems()
    view.handOver(
      handOverKey,
      items,
      {
        noteWhenKept: handOver.describeKept(items),
        textToPaste: handOver.buildTextToPaste(items),
      },
      (outcomeOfItems) => handOver.whenKept(items, outcomeOfItems),
    )
  })
  /** @type {HTMLTextAreaElement | null} */
  let textToPaste = null
  if (outcome?.textToPaste) {
    textToPaste = createElement("textarea", {
      rows: "3",
      readonly: "",
      "data-text-of-hand-over": handOverKey,
    })
    textToPaste.value = outcome.textToPaste
  }
  return {
    showWhatIsPrepared,
    elements: [button, drawHandOverNote(outcome), textToPaste],
  }
}

/**
 * @param {import("../../lib/questions.mjs").Question[]} questions
 * @returns {HTMLOListElement} the questions by their rank and the name each is listed
 *   under
 */
export const drawNamesOfQuestions = (questions) =>
  createElement(
    "ol",
    { className: "question-names" },
    questions.map((question, questionIndex) =>
      createElement("li", { "data-question": question.id }, [
        createElement("span", {
          className: "question-number",
          text: String(questionIndex + 1),
        }),
        createElement("span", {
          className: "question-name",
          text: nameQuestionInList(question),
        }),
      ]),
    ),
  )

/**
 * @param {FollowView} view
 * @param {string} leafId
 * @param {number} questionCount how many questions of the leaf are to answer
 * @param {"queue" | "panel"} place the part of the view the button is drawn in: the
 *   keyboard stays on the button of that part when the view is drawn again
 * @returns {HTMLButtonElement} what opens the leaf's questions, to answer them
 */
export function drawAnswerAction(view, leafId, questionCount, place) {
  const action = createElement("button", {
    type: "button",
    className: "answer-questions",
    "data-answer-questions": leafId,
    "data-focus-key": `answer-questions:${place}:${leafId}`,
    text: view.translate("questions.answer", { count: questionCount }),
  })
  action.addEventListener("click", () => view.showQuestionsOfLeaf(leafId))
  return action
}

/**
 * @param {FollowView} view
 * @param {LeafState} leaf
 * @returns {(HTMLElement | null)[]} the questions of the leaf that wait: those to
 *   answer by their names, with what opens them; then those that wait for the
 *   orchestrator to act on the answer
 */
export function drawQuestionsOfLeaf(view, leaf) {
  const { translate } = view
  const questionsToAnswer = listQuestionsToAnswer(leaf, view.handOverOutcomes)
  return [
    questionsToAnswer.length
      ? createElement(
          "div",
          { className: "questions-to-answer", "data-questions-of": leaf.id },
          [
            createElement("p", {
              className: "questions-count",
              text: translate("questions.forYou", {
                count: questionsToAnswer.length,
              }),
            }),
            drawNamesOfQuestions(questionsToAnswer),
            drawAnswerAction(view, leaf.id, questionsToAnswer.length, "panel"),
          ],
        )
      : null,
    ...leaf.questions.flatMap((question) => {
      // Kept by the inbox: the question shows as sent until a state holds the answer.
      if (question.status === "open") {
        const note = drawHandOverNote(
          view.handOverOutcomes[`answer:${question.id}`],
        )
        if (note) note.dataset.question = question.id
        return [note]
      }
      if (question.status !== "answered") return []
      return [
        createElement("p", {
          className: "hand-over-note",
          "data-question": question.id,
          text: question.answer
            ? translate("move.answered", {
                question: question.text,
                answer: describeAnswer(question),
              })
            : translate("move.answer.sent"),
        }),
      ]
    }),
  ]
}

/**
 * @param {FollowView} view
 * @param {LeafState} leaf
 * @returns {(HTMLElement | null)[]} what asks for changes on the leaf's pull request,
 *   when the developer can; else that the changes they asked wait for an agent
 */
export function drawChangesRequest(view, leaf) {
  const { translate } = view
  const state = /** @type {import("../../lib/computeState.mjs").State} */ (
    view.state
  )
  const handOverKey = `changes:${leaf.id}`
  const outcome = view.handOverOutcomes[handOverKey]
  // One request at a time: the inbox refuses a second one while the first waits.
  if (state.waitingInInbox.leavesWithChangesRequested.includes(leaf.id))
    return [
      createElement("p", {
        className: "hand-over-note",
        "data-changes-waiting": leaf.id,
        text: translate("move.changes.waiting"),
      }),
    ]
  if (outcome?.keptAt) return [drawHandOverNote(outcome)]
  if (!canChangesBeAsked(leaf)) return []
  const words = view.changesDrafts[leaf.id] ?? ""
  const handOver = drawHandOver(view, handOverKey, {
    describeButton: () => translate("move.changes.send"),
    describeKept: () => translate("move.changes.sent"),
    listItems() {
      const changesItem = buildChangesItem(
        leaf.id,
        view.changesDrafts[leaf.id] ?? "",
      )
      return changesItem ? [changesItem] : []
    },
    buildTextToPaste: ([changesItem]) =>
      buildTextOfChangesToPaste(view.story, changesItem),
    whenKept: () => delete view.changesDrafts[leaf.id],
  })
  return [
    createElement("div", { className: "changes-request" }, [
      drawWordsOfMove(
        handOverKey,
        words,
        translate("move.changes.words"),
        (typed) => {
          view.changesDrafts[leaf.id] = typed
          handOver.showWhatIsPrepared()
        },
      ),
      ...handOver.elements,
    ]),
  ]
}

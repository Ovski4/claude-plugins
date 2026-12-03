// @ts-check
// The developer's moves in the panel of a leaf: answering a question its agent asked,
// and asking for changes on its pull request. What they prepare is kept by the view, so
// that a state received meanwhile draws it again as they left it.
import { describeAnswer } from "../../lib/describeAnswer.mjs"
import {
  areChangesWaitingForOrchestrator,
  buildAnswerItem,
  buildChangesItem,
  buildTextOfMoveToPaste,
  canChangesBeAsked,
  nameMoveOfAnswer,
  nameMoveOfChanges,
} from "./followCompose.mjs"
import { createElement } from "./dom.mjs"

/** @typedef {import("./followView.mjs").FollowView} FollowView */
/** @typedef {import("../../lib/computeState.mjs").LeafState} LeafState */
/** @typedef {import("../../lib/inbox.mjs").GivenItem} GivenItem */

/**
 * @param {FollowView} view
 * @param {string} move what the developer prepares, as followCompose names it
 * @returns {import("./followCompose.mjs").MoveDraft} what they prepared so far
 */
export const findDraft = (view, move) =>
  (view.moveDrafts[move] ??= { option: null, words: "", leaves: null })

/**
 * A field for the developer's own words in a move.
 * @param {import("./followCompose.mjs").MoveDraft} draft
 * @param {string} label
 * @param {() => void} whenChanged
 * @returns {HTMLLabelElement}
 */
function drawWordsOfMove(draft, label, whenChanged) {
  const field = createElement("textarea", { rows: "3" })
  field.value = draft.words
  field.addEventListener("input", () => {
    draft.words = field.value
    whenChanged()
  })
  return createElement("label", { className: "words-field" }, [
    createElement("span", { text: label }),
    field,
  ])
}

/**
 * What ends a move: the button that hands it over, then what became of the last
 * hand-over, with the text to paste in the conversation when no server took it.
 * @param {FollowView} view
 * @param {string} move
 * @param {object} handOver
 * @param {string} handOver.buttonText what the button says in a page given by a server
 * @param {string} handOver.noteWhenKept what the panel says once the inbox holds it
 * @param {() => GivenItem | null} handOver.buildItem null while nothing is prepared
 * @param {(item: GivenItem) => string} handOver.buildTextToPaste
 * @returns {{ elements: (HTMLElement | null)[], enableWhenPrepared: () => void }}
 *   `enableWhenPrepared`: lets the button be pressed once something is prepared
 */
export function drawHandOverOfMove(view, move, handOver) {
  const { translate } = view
  const outcome = view.moveOutcomes[move]
  const button = createElement("button", {
    type: "button",
    "data-hand-over": move,
    text: view.isGivenByServer ? handOver.buttonText : translate("move.copy"),
  })
  const enableWhenPrepared = () =>
    button.toggleAttribute("disabled", handOver.buildItem() === null)
  enableWhenPrepared()
  button.addEventListener("click", () => {
    const item = /** @type {GivenItem} */ (handOver.buildItem())
    view.handOverMove(move, {
      item,
      noteWhenKept: handOver.noteWhenKept,
      textToPaste: handOver.buildTextToPaste(item),
    })
  })
  const textToPaste = createElement("textarea", {
    rows: "3",
    readonly: "",
    "data-text-of-move": move,
  })
  textToPaste.value = outcome?.textToPaste ?? ""
  return {
    enableWhenPrepared,
    elements: [
      button,
      outcome
        ? createElement("p", {
            className: "hand-over-note",
            role: "status",
            text: outcome.note,
          })
        : null,
      outcome?.textToPaste ? textToPaste : null,
    ],
  }
}

/**
 * @param {FollowView} view
 * @param {import("../../lib/questions.mjs").Question} question one that waits for the
 *   developer's answer
 * @returns {HTMLElement} the question with why the agent asks, its options, a field for
 *   the developer's own words, and what sends the answer
 */
function drawOpenQuestion(view, question) {
  const { translate } = view
  const move = nameMoveOfAnswer(question.id)
  const draft = findDraft(view, move)
  const handOver = drawHandOverOfMove(view, move, {
    buttonText: translate("move.answer.send"),
    noteWhenKept: translate("move.answer.sent"),
    buildItem: () => buildAnswerItem(question.id, draft),
    buildTextToPaste: (item) =>
      buildTextOfMoveToPaste(view.story, item, question.options),
  })
  return createElement(
    "fieldset",
    { className: "correction-choices", "data-question": question.id },
    [
      createElement("legend", { text: question.text }),
      question.context
        ? createElement("p", { className: "page-hint", text: question.context })
        : null,
      ...question.options.map((option, optionIndex) => {
        const choice = createElement("input", {
          type: "radio",
          name: `question-${question.id}`,
        })
        choice.checked = draft.option === optionIndex
        choice.addEventListener("change", () => {
          draft.option = optionIndex
          handOver.enableWhenPrepared()
        })
        return createElement("label", {}, [
          choice,
          createElement("span", {
            text:
              question.recommended === optionIndex
                ? translate("move.option.recommended", { option })
                : option,
          }),
        ])
      }),
      drawWordsOfMove(
        draft,
        translate("move.answer.words"),
        handOver.enableWhenPrepared,
      ),
      ...(question.designerDraft
        ? [
            createElement("p", {
              className: "page-hint",
              text: translate("move.designerDraft"),
            }),
            createElement("pre", { text: question.designerDraft }),
          ]
        : []),
      ...handOver.elements,
    ],
  )
}

/**
 * @param {FollowView} view
 * @param {LeafState} leaf
 * @returns {(HTMLElement | null)[]} the questions of the leaf that wait: for the
 *   developer's answer, or for the orchestrator to act on it
 */
export function drawQuestionsOfLeaf(view, leaf) {
  const { translate } = view
  return leaf.questions.flatMap((question) => {
    const move = nameMoveOfAnswer(question.id)
    if (question.status === "answered" || view.moveOutcomes[move]?.isKept)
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
    return question.status === "open" ? [drawOpenQuestion(view, question)] : []
  })
}

/**
 * @param {FollowView} view
 * @param {LeafState} leaf
 * @returns {(HTMLElement | null)[]} what asks for changes on the leaf's pull request,
 *   when the developer can; with the changes already asked that wait for an agent
 */
export function drawChangesRequest(view, leaf) {
  const { translate } = view
  const state = /** @type {import("../../lib/computeState.mjs").State} */ (
    view.state
  )
  const waitingNote = areChangesWaitingForOrchestrator(state, leaf.id)
    ? createElement("p", {
        className: "hand-over-note",
        "data-changes-waiting": leaf.id,
        text: translate("move.changes.waiting"),
      })
    : null
  if (!canChangesBeAsked(leaf)) return [waitingNote]
  const move = nameMoveOfChanges(leaf.id)
  const draft = findDraft(view, move)
  const handOver = drawHandOverOfMove(view, move, {
    buttonText: translate("move.changes.send"),
    noteWhenKept: translate("move.changes.sent"),
    buildItem: () => buildChangesItem(leaf.id, draft),
    buildTextToPaste: (item) => buildTextOfMoveToPaste(view.story, item),
  })
  return [
    waitingNote,
    createElement("div", { className: "changes-request" }, [
      drawWordsOfMove(
        draft,
        translate("move.changes.words"),
        handOver.enableWhenPrepared,
      ),
      ...handOver.elements,
    ]),
  ]
}

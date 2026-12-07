// @ts-check
// The developer's moves the Follow view hands over: answering a question a leaf's
// agent asked, asking for changes on a leaf's pull request, picking the leaves to
// launch. What they prepare is kept by the view, so that a state received meanwhile
// draws it again as they left it. Each move is handed over under a key that names it:
// "answer:4.2/1", "changes:4.2", "wave". A control the keyboard may be on carries
// `data-focus-key`, which finds it again once the view is drawn again.
import { describeAnswer } from "../../lib/describeAnswer.mjs"
import {
  buildAnswerItem,
  buildChangesItem,
  buildTextOfAnswerToPaste,
  buildTextOfChangesToPaste,
  canChangesBeAsked,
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
 * @param {string} handOver.buttonText what the button says in a page given by a server
 * @param {string} handOver.noteWhenKept what the view says once the inbox holds it
 * @param {() => GivenItem | null} handOver.buildItem null while nothing is prepared
 * @param {(item: GivenItem) => string} handOver.buildTextToPaste
 * @param {() => void} handOver.whenKept forgets what was prepared
 * @returns {{ elements: (HTMLElement | null)[], enableWhenPrepared: () => void }}
 *   `enableWhenPrepared`: lets the button be pressed once something is prepared
 */
export function drawHandOver(view, handOverKey, handOver) {
  const outcome = view.handOverOutcomes[handOverKey]
  const button = createElement("button", {
    type: "button",
    "data-hand-over": handOverKey,
    "data-focus-key": `hand-over:${handOverKey}`,
    text: view.isGivenByServer
      ? handOver.buttonText
      : view.translate("move.copy"),
  })
  const enableWhenPrepared = () =>
    button.toggleAttribute("disabled", handOver.buildItem() === null)
  enableWhenPrepared()
  button.addEventListener("click", () => {
    // The button cannot be pressed while nothing is prepared.
    const item = /** @type {GivenItem} */ (handOver.buildItem())
    view.handOver(
      handOverKey,
      [item],
      {
        noteWhenKept: handOver.noteWhenKept,
        textToPaste: handOver.buildTextToPaste(item),
      },
      handOver.whenKept,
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
    enableWhenPrepared,
    elements: [button, drawHandOverNote(outcome), textToPaste],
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
  const handOverKey = `answer:${question.id}`
  const draft = (view.answerDrafts[question.id] ??= {
    option: null,
    words: "",
  })
  const handOver = drawHandOver(view, handOverKey, {
    buttonText: translate("move.answer.send"),
    noteWhenKept: translate("move.answer.sent"),
    buildItem: () => buildAnswerItem(question.id, draft),
    buildTextToPaste: (item) =>
      buildTextOfAnswerToPaste(view.story, item, question.options),
    whenKept: () => delete view.answerDrafts[question.id],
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
          "data-focus-key": `option:${question.id}:${optionIndex}`,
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
        handOverKey,
        draft.words,
        translate("move.answer.words"),
        (words) => {
          draft.words = words
          handOver.enableWhenPrepared()
        },
      ),
      ...(question.designerDraft
        ? [
            createElement("p", {
              className: "page-hint",
              text: translate("move.designerDraft"),
            }),
            createElement("blockquote", {
              className: "designer-draft",
              text: question.designerDraft,
            }),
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
    const outcome = view.handOverOutcomes[`answer:${question.id}`]
    // Kept by the inbox: the question shows as sent until a state holds the answer.
    if (question.status === "open" && outcome?.keptAt) {
      const note = /** @type {HTMLParagraphElement} */ (
        drawHandOverNote(outcome)
      )
      note.dataset.question = question.id
      return [note]
    }
    if (question.status === "open") return [drawOpenQuestion(view, question)]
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
  })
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
    buttonText: translate("move.changes.send"),
    noteWhenKept: translate("move.changes.sent"),
    buildItem: () =>
      buildChangesItem(leaf.id, view.changesDrafts[leaf.id] ?? ""),
    buildTextToPaste: (item) => buildTextOfChangesToPaste(view.story, item),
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
          handOver.enableWhenPrepared()
        },
      ),
      ...handOver.elements,
    ]),
  ]
}

// @ts-check
// The questions of one leaf, answered one at a time: a wide dialog over the Follow view,
// which stays visible behind its veil. On its left the questions the
// developer has still to answer, by their names; on its right the one shown, whole, with
// its options and a field for the developer's own words. One button hands over every
// answer prepared; a question left without an answer stays to answer.
import {
  buildTextOfAnswersToPaste,
  findLeafInState,
  listAnswerItemsPrepared,
  listQuestionsToAnswer,
  nameQuestionInList,
} from "./followCompose.mjs"
import { drawHandOver } from "./followMoves.mjs"
import {
  drawEvidenceOfOption,
  drawEvidenceOfSituation,
  drawNoteOnTrials,
} from "./followQuestionEvidence.mjs"
import { createElement, getElement, replaceContent } from "./dom.mjs"

/** @typedef {import("./followView.mjs").FollowView} FollowView */
/** @typedef {import("../../lib/questions.mjs").Question} Question */

// The letter each option of a question is told by: a question has four options at most.
const LETTERS_OF_OPTIONS = "ABCD"
const MARK_OF_PREPARED_ANSWER = "✓"

/**
 * @param {FollowView} view
 * @param {Question} question the one shown
 * @param {() => void} whenAnswerChanges what the developer prepares for the question
 *   changed: an option picked, a word typed
 * @param {boolean} isDesignerDraftUnfolded whether the developer unfolded the draft for
 *   the designer
 * @returns {(HTMLElement | null)[]} the question whole, why the agent asks, what it
 *   shows, its options, a field for the developer's own words, and the draft for the
 *   designer
 */
function drawQuestionShown(
  view,
  question,
  whenAnswerChanges,
  isDesignerDraftUnfolded,
) {
  const { translate } = view
  const draft = (view.answerDrafts[question.id] ??= {
    option: null,
    words: "",
  })
  const words = createElement("textarea", {
    rows: "2",
    placeholder: translate("questions.words.placeholder"),
    "data-focus-key": `words:${question.id}`,
  })
  words.value = draft.words
  words.addEventListener("input", () => {
    draft.words = words.value
    whenAnswerChanges()
  })
  return [
    createElement("p", { className: "question-text", text: question.text }),
    question.context
      ? createElement("div", { className: "question-context" }, [
          createElement("h3", { text: translate("questions.context") }),
          createElement("p", { text: question.context }),
        ])
      : null,
    drawEvidenceOfSituation(view, question),
    createElement("fieldset", { className: "answer-choices" }, [
      createElement("legend", { text: translate("questions.yourAnswer") }),
      ...question.options.map((option, optionIndex) => {
        const choice = createElement("input", {
          type: "radio",
          name: `question-${question.id}`,
          "data-focus-key": `option:${question.id}:${optionIndex}`,
        })
        choice.checked = draft.option === optionIndex
        choice.addEventListener("change", () => {
          draft.option = optionIndex
          whenAnswerChanges()
        })
        return createElement("label", { className: "answer-choice" }, [
          choice,
          createElement("span", {
            className: "answer-letter",
            "aria-hidden": "true",
            text: LETTERS_OF_OPTIONS[optionIndex],
          }),
          createElement("span", { className: "answer-option", text: option }),
          question.recommended === optionIndex
            ? createElement("span", {
                className: "answer-recommended",
                text: translate("questions.recommended"),
              })
            : null,
          ...drawEvidenceOfOption(view, question, optionIndex),
        ])
      }),
      drawNoteOnTrials(view, question),
    ]),
    createElement("label", { className: "words-field answer-words" }, [
      createElement("span", { text: translate("move.answer.words") }),
      words,
    ]),
    question.designerDraft
      ? createElement(
          "details",
          {
            className: "designer-draft-fold",
            open: isDesignerDraftUnfolded ? "" : undefined,
          },
          [
            createElement("summary", {
              "data-focus-key": `designer-draft:${question.id}`,
              text: translate("move.designerDraft"),
            }),
            createElement("blockquote", {
              className: "designer-draft",
              text: question.designerDraft,
            }),
          ],
        )
      : null,
  ]
}

/**
 * Draws the dialog of the questions of the leaf it is open on, over the Follow view;
 * closes it once that leaf has no question left to answer.
 * @param {FollowView} view
 */
export function drawQuestionsView(view) {
  const { translate } = view
  const leaf =
    view.leafOfQuestionsShown === null
      ? undefined
      : findLeafInState(
          /** @type {import("../../lib/computeState.mjs").State} */ (
            view.state
          ),
          view.leafOfQuestionsShown,
        )
  const questions = leaf
    ? listQuestionsToAnswer(leaf, view.handOverOutcomes)
    : []
  const questionsView = getElement("questions-view")
  questionsView.hidden = questions.length === 0
  getElement("questions-veil").hidden = questions.length === 0
  if (!leaf || questions.length === 0) {
    view.leafOfQuestionsShown = null
    replaceContent(questionsView, [])
    return
  }

  const indexOfQuestionShown = Math.max(
    0,
    questions.findIndex((question) => question.id === view.questionShown),
  )
  const questionShown = questions[indexOfQuestionShown]
  // The view is drawn again at each state received: what the developer unfolded stays so.
  const isDesignerDraftUnfolded =
    questionsView.querySelector(
      `[data-question="${questionShown.id}"] details[open]`,
    ) !== null
  const listAnswersPrepared = () =>
    listAnswerItemsPrepared(questions, view.answerDrafts)
  const handOver = drawHandOver(view, `answers:${leaf.id}`, {
    describeButton() {
      const preparedCount = listAnswersPrepared().length
      return preparedCount === questions.length
        ? translate("move.answers.sendAll", { count: preparedCount })
        : translate("move.answers.sendSome", {
            count: preparedCount,
            total: questions.length,
          })
    },
    describeKept: (answerItems) =>
      translate("move.answers.sent", { count: answerItems.length }),
    listItems: listAnswersPrepared,
    buildTextToPaste: (answerItems) =>
      buildTextOfAnswersToPaste(view.story, answerItems, questions),
    whenKept(answerItems, outcome) {
      for (const answerItem of answerItems) {
        const questionId = /** @type {string} */ (answerItem.question)
        delete view.answerDrafts[questionId]
        // Each question answered shows as sent until a state holds its answer.
        view.handOverOutcomes[`answer:${questionId}`] = {
          ...outcome,
          note: translate("move.answer.sent"),
        }
      }
    },
  })

  const questionsCountLine = createElement("p", {
    className: "questions-count",
  })
  const steps = questions.map((question, questionIndex) => {
    const mark = createElement("span", {
      className: "question-mark",
      "aria-hidden": "true",
    })
    const markInWords = createElement("span", { className: "visually-hidden" })
    const step = createElement(
      "button",
      {
        type: "button",
        className: "question-step",
        "data-question-step": question.id,
        "data-focus-key": `question-step:${question.id}`,
        "aria-current": question === questionShown ? "step" : undefined,
      },
      [
        mark,
        createElement("strong", {
          text: translate("questions.rank", { rank: questionIndex + 1 }),
        }),
        markInWords,
        createElement("span", {
          className: "question-name",
          text: nameQuestionInList(question),
        }),
      ],
    )
    step.addEventListener("click", () => view.showQuestion(question.id))
    return { question, step, mark, markInWords }
  })
  const showWhatIsPrepared = () => {
    const questionsWithAnswer = listAnswersPrepared().map(
      (answerItem) => answerItem.question,
    )
    questionsCountLine.textContent = [
      translate("questions.forYou", { count: questions.length }),
      translate("questions.prepared", { count: questionsWithAnswer.length }),
    ].join(" · ")
    for (const { question, step, mark, markInWords } of steps) {
      const isAnswerPrepared = questionsWithAnswer.includes(question.id)
      step.classList.toggle("prepared", isAnswerPrepared)
      mark.textContent = isAnswerPrepared ? MARK_OF_PREPARED_ANSWER : ""
      markInWords.textContent = isAnswerPrepared
        ? translate("questions.mark.prepared")
        : ""
    }
    handOver.showWhatIsPrepared()
  }
  showWhatIsPrepared()

  /**
   * @param {"previous" | "next"} direction
   * @param {number} indexReached the place, from 0, of the question the button shows:
   *   that of the question shown at an end of the list, where the button does nothing
   */
  const drawMoveToQuestion = (direction, indexReached) => {
    const move = createElement("button", {
      type: "button",
      className: "quiet-move",
      "data-move-to-question": direction,
      "data-focus-key": `move-to-question:${direction}`,
      "aria-disabled": String(indexReached === indexOfQuestionShown),
      text: translate(`questions.${direction}`),
    })
    move.addEventListener("click", () =>
      view.showQuestion(questions[indexReached].id),
    )
    return move
  }
  const close = createElement("button", {
    type: "button",
    className: "quiet-move",
    id: "questions-close",
    "data-focus-key": "questions-close",
    text: translate("questions.close"),
  })
  close.addEventListener("click", () => view.showQuestionsOfLeaf(null))

  replaceContent(questionsView, [
    createElement("header", { className: "questions-header" }, [
      createElement("div", {}, [
        createElement("h2", {
          id: "questions-title",
          tabindex: "-1",
          text: `${leaf.id} · ${leaf.title}`,
        }),
        questionsCountLine,
      ]),
      close,
    ]),
    createElement("div", { className: "questions-body" }, [
      createElement(
        "nav",
        {
          className: "question-steps",
          "aria-label": translate("questions.list"),
        },
        [
          createElement(
            "ol",
            {},
            steps.map(({ step }) => createElement("li", {}, [step])),
          ),
        ],
      ),
      createElement(
        "div",
        { className: "question-shown", "data-question": questionShown.id },
        [
          createElement("p", {
            className: "question-rank",
            text: translate("questions.rankOfCount", {
              rank: indexOfQuestionShown + 1,
              count: questions.length,
            }),
          }),
          ...drawQuestionShown(
            view,
            questionShown,
            showWhatIsPrepared,
            isDesignerDraftUnfolded,
          ),
          createElement("footer", { className: "questions-footer" }, [
            createElement("div", { className: "questions-moves" }, [
              drawMoveToQuestion(
                "previous",
                Math.max(indexOfQuestionShown - 1, 0),
              ),
              drawMoveToQuestion(
                "next",
                Math.min(indexOfQuestionShown + 1, questions.length - 1),
              ),
            ]),
            ...handOver.elements,
          ]),
        ],
      ),
    ]),
  ])
}

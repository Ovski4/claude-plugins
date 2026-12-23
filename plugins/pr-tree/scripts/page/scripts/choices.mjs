// @ts-check
// A question of the plan with its options, as a row of choices the developer picks one
// of. Picking the option the plan already holds asks for nothing.
import {
  findCorrectionAbout,
  nameSubjectOfAnswer,
  nameSubjectOfWords,
} from "./corrections.mjs"
import { createElement } from "./dom.mjs"

/**
 * @param {import("./planView.mjs").PlanView} view
 * @param {import("../../lib/planPageData.mjs").PlanPageData["questions"][number]} question
 * @returns {HTMLFieldSetElement}
 */
export function drawQuestion(view, question) {
  const subject = nameSubjectOfAnswer(question.id)
  const correction = findCorrectionAbout(view.corrections, subject)
  const pickedOption =
    correction?.type === "plan-answer" ? correction.option : question.answer
  return createElement(
    "fieldset",
    { className: "correction-choices", "data-question": question.id },
    [
      createElement("legend", { text: question.text }),
      ...question.options.map((option, optionIndex) => {
        const choice = createElement("input", {
          type: "radio",
          name: `question-${question.id}`,
        })
        choice.checked = pickedOption === optionIndex
        choice.addEventListener("change", () =>
          optionIndex === question.answer
            ? view.removeCorrection(subject)
            : view.setCorrection({
                type: "plan-answer",
                question: question.id,
                option: optionIndex,
              }),
        )
        return createElement("label", {}, [
          choice,
          createElement("span", { text: option }),
        ])
      }),
    ],
  )
}

/**
 * A field for the developer's own words about a leaf, or about the plan when `leafId`
 * is null. Emptied, it asks for nothing.
 * @param {import("./planView.mjs").PlanView} view
 * @param {string | null} leafId
 * @param {{ label: string, placeholder: string }} texts
 * @returns {HTMLLabelElement}
 */
export function drawWordsField(view, leafId, texts) {
  const subject = nameSubjectOfWords(leafId)
  const correction = findCorrectionAbout(view.corrections, subject)
  const field = createElement("textarea", {
    rows: "3",
    placeholder: texts.placeholder,
    "data-correction": subject,
  })
  field.value = correction?.type === "plan-correction" ? correction.words : ""
  // The field is being typed in: only what shows the corrections is drawn again.
  field.addEventListener("input", () => {
    const words = field.value.trim()
    if (words === "") view.removeCorrection(subject, { whileTyping: true })
    else
      view.setCorrection(
        { type: "plan-correction", leaf: leafId, words },
        { whileTyping: true },
      )
  })
  return createElement("label", { className: "words-field" }, [
    createElement("span", { text: texts.label }),
    field,
  ])
}

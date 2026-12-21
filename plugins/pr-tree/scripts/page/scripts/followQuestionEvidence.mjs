// @ts-check
// What an agent shows with a question, in the dialog of questions: under the question,
// the images, the text excerpts and the links that describe the situation; in the card
// of an option, what the agent got by trying that option on its branch.
import { createElement, getElement } from "./dom.mjs"

/** @typedef {import("./followView.mjs").FollowView} FollowView */
/** @typedef {import("../../lib/questions.mjs").Question} Question */

// What ends the text of a link that opens in another tab.
const MARK_OF_LINK_TO_ANOTHER_TAB = "↗"

/**
 * @param {FollowView} view
 * @param {Question} question
 * @param {import("../../lib/questionEvidence.mjs").EvidenceImage} image
 * @returns {HTMLElement} the image over its label; a click opens it whole in another tab
 */
function drawImage(view, question, image) {
  const address = view.buildAddressOfQuestionImage(question.leaf, image.file)
  const label = createElement("figcaption", { text: image.label })
  if (address === null)
    return createElement("figure", { className: "evidence-image" }, [
      createElement("p", {
        className: "evidence-image-unseen",
        text: view.translate("questions.evidence.imageOnServedPage"),
      }),
      label,
    ])
  // The dialog is drawn again at each state received: an image it shows already is put
  // back as it is, so that it is not fetched again and the dialog keeps its height.
  const imageShownAlready = [
    ...getElement("questions-view").querySelectorAll("img"),
  ].find((imageShown) => imageShown.getAttribute("src") === address)
  return createElement("figure", { className: "evidence-image" }, [
    createElement("a", { href: address, target: "_blank", rel: "noopener" }, [
      imageShownAlready ??
        createElement("img", { src: address, alt: image.label }),
    ]),
    label,
  ])
}

/**
 * @param {import("../../lib/questionEvidence.mjs").EvidenceExcerpt} excerpt
 * @returns {HTMLElement} the text as it is under its label; a long one scrolls inside
 */
const drawExcerpt = (excerpt) =>
  createElement("figure", { className: "evidence-excerpt" }, [
    createElement("figcaption", { text: excerpt.label }),
    // Reachable by the keyboard, which scrolls it.
    createElement("pre", { tabindex: "0", text: excerpt.text }),
  ])

/**
 * @param {FollowView} view
 * @param {Question} question
 * @param {number | undefined} option the index of the option whose images and excerpts
 *   are drawn; undefined for those that describe the situation
 * @returns {{ images: HTMLElement[], excerpts: HTMLElement[] }}
 */
const drawImagesAndExcerpts = (view, question, option) => ({
  images: (question.images ?? [])
    .filter((image) => image.option === option)
    .map((image) => drawImage(view, question, image)),
  excerpts: (question.excerpts ?? [])
    .filter((excerpt) => excerpt.option === option)
    .map(drawExcerpt),
})

/**
 * @param {FollowView} view
 * @param {Question} question
 * @returns {HTMLElement | null} the block of what describes the situation: the images
 *   side by side, the excerpts, then the links; null for a question that shows none
 */
export function drawEvidenceOfSituation(view, question) {
  const { images, excerpts } = drawImagesAndExcerpts(view, question, undefined)
  const links = (question.links ?? []).map((link) =>
    createElement("a", {
      className: "evidence-link",
      href: link.url,
      target: "_blank",
      rel: "noopener",
      text: `${link.label} ${MARK_OF_LINK_TO_ANOTHER_TAB}`,
    }),
  )
  if (!images.length && !excerpts.length && !links.length) return null
  return createElement("div", { className: "question-evidence" }, [
    createElement("h3", { text: view.translate("questions.evidence") }),
    images.length
      ? createElement("div", { className: "evidence-images" }, images)
      : null,
    ...excerpts,
    links.length
      ? createElement("p", { className: "evidence-links" }, links)
      : null,
  ])
}

/**
 * @param {FollowView} view
 * @param {Question} question
 * @param {number} optionIndex
 * @returns {(HTMLElement | null)[]} what the agent got by trying the option, for its
 *   card: the images, which stand beside the option's text, then the excerpts, under it;
 *   none for an option that shows nothing
 */
export function drawEvidenceOfOption(view, question, optionIndex) {
  const { images, excerpts } = drawImagesAndExcerpts(
    view,
    question,
    optionIndex,
  )
  return [
    images.length
      ? createElement("div", { className: "answer-images" }, images)
      : null,
    ...excerpts,
  ]
}

/**
 * @param {FollowView} view
 * @param {Question} question
 * @returns {HTMLElement | null} the note that says what the options show are trials of
 *   the agent; null when no option shows anything
 */
export const drawNoteOnTrials = (view, question) =>
  [...(question.images ?? []), ...(question.excerpts ?? [])].some(
    (item) => item.option !== undefined,
  )
    ? createElement("p", {
        className: "evidence-trials-note",
        text: view.translate("questions.evidence.trials"),
      })
    : null

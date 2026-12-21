// @ts-check
// What an agent shows with a question of its report, so that the developer decides
// without leaving the page nor asking back: images, text excerpts and links. An item
// either describes the situation the question is about, or illustrates one option: what
// the agent got by trying that option on its branch. What a question must show depends
// on whether its leaf has a screen.
import { keepProblems } from "./commandFailure.mjs"
import {
  filledText,
  listOf,
  objectOf,
  oneOf,
  optional,
  textMatching,
  wholeNumber,
} from "./shape.mjs"

/**
 * @typedef {object} EvidenceLink
 * @property {string} label what the link opens, in a few words
 * @property {string} url a web address
 * @property {"design"} [kind] `design`: the link opens the design the question is about
 */
/**
 * @typedef {object} EvidenceExcerpt a text shown as it is, in a fixed-width block: the
 *   code concerned, a route's answer, the output of a test or a command
 * @property {string} label what the text is, in a few words
 * @property {string} text
 * @property {number} [option] the index of the option it illustrates; absent for what
 *   describes the situation
 */
/**
 * @typedef {object} EvidenceImage
 * @property {string} label what the image shows, in a few words
 * @property {string} file the name the image is registered under for the leaf
 *   (pr-tree capture question)
 * @property {number} [option] the index of the option it illustrates; absent for what
 *   describes the situation
 */
/**
 * @typedef {object} QuestionEvidence
 * @property {EvidenceLink[]} [links]
 * @property {EvidenceExcerpt[]} [excerpts]
 * @property {EvidenceImage[]} [images]
 */

/** The fields of a question that hold what its agent shows with it. */
export const EVIDENCE_FIELDS = {
  links: optional(
    listOf(
      objectOf({
        label: filledText,
        // The page makes it a link: nothing but a web address may be opened from it.
        url: textMatching(
          /^https?:\/\/\S+$/,
          "a web address that starts with http:// or https://",
        ),
        kind: optional(oneOf(["design"])),
      }),
    ),
  ),
  excerpts: optional(
    listOf(
      objectOf({
        label: filledText,
        text: filledText,
        option: optional(wholeNumber),
      }),
    ),
  ),
  images: optional(
    listOf(
      objectOf({
        label: filledText,
        file: filledText,
        option: optional(wholeNumber),
      }),
    ),
  ),
}

/**
 * @param {{ id: string, options: string[] } & QuestionEvidence} question as a report asks it
 * @param {object} facts
 * @param {import("./stepCatalog.mjs").LeafKind} facts.leafKind
 * @param {string[]} facts.registeredImages the names of the images registered for the
 *   leaf's questions
 * @returns {string[]} what the question lacks or names wrongly, each saying what to add
 */
export function listEvidenceProblems(
  { id, options, links = [], excerpts = [], images = [] },
  { leafKind, registeredImages },
) {
  /** @param {{ option?: number }} item */
  const describesSituation = (item) => item.option === undefined
  const problemsOfWhatLeafKindAsks =
    leafKind === "ui"
      ? [
          !images.some(describesSituation) &&
            `the question "${id}" shows no image of the screen as it is today: its leaf has a screen, so register one (pr-tree capture question <image>) and name it in "images", without "option"`,
          !links.some((link) => link.kind === "design") &&
            `the question "${id}" has no link to the design it is about: its leaf has a screen, so give one in "links", with "kind": "design"`,
        ]
      : [
          !excerpts.some(describesSituation) &&
            `the question "${id}" quotes nothing: its leaf has no screen, so give in "excerpts", without "option", the text that lets the developer decide: the code concerned, a route's answer before and after, the output of a test or of a command`,
        ]
  return [
    ...keepProblems(problemsOfWhatLeafKindAsks),
    ...images
      .filter((image) => !registeredImages.includes(image.file))
      .map(
        (image) =>
          `the question "${id}" shows the image "${image.file}", which is not registered for the leaf: register it first (pr-tree capture question <image>), then name it by its file name`,
      ),
    ...[...excerpts, ...images]
      .filter(
        (item) => item.option !== undefined && item.option >= options.length,
      )
      .map(
        (item) =>
          `the question "${id}" ties "${item.label}" to the option ${item.option}, and its options are numbered from 0 to ${options.length - 1}`,
      ),
  ]
}

// @ts-check
// The small drawings of the Follow view: the mark of a step, a box whose shape and sign
// tell the step's state, round when the step is attested by a model and not observed by
// a script; the legend that says so; and the link to a pull request.
import { createElement, getElement } from "./dom.mjs"

/**
 * The sign drawn in the mark of each state: the states differ by shape and by sign, and
 * not by colour alone.
 * @type {Record<import("../../lib/computeState.mjs").StepStateName, string>}
 */
const SIGN_OF_STEP_STATE = {
  done: "✓",
  running: "•",
  waiting: "",
  yours: "→",
  cancelled: "↻",
  failed: "!",
  "not-applicable": "–",
}

/**
 * @param {Pick<import("../../lib/computeState.mjs").StepState, "state" | "level">} step
 * @param {string | null} name what the mark says, when pointed and to a screen reader:
 *   the step and its state; null for a mark whose state is written in words beside it,
 *   which a screen reader passes over
 * @returns {HTMLElement}
 */
export const drawStepMark = (step, name) =>
  createElement("span", {
    className: `step-mark ${step.state}${step.level === "attested" ? " attested" : ""}`,
    text: SIGN_OF_STEP_STATE[step.state],
    ...(name === null
      ? { "aria-hidden": "true" }
      : { title: name, role: "img", "aria-label": name }),
  })

/**
 * @param {{ number: number, url: string }} pullRequest
 * @param {string} text what the link says
 * @param {string} [className]
 * @returns {HTMLElement} a link to the pull request on GitHub; plain text when its
 *   address is not a web address, which nothing should make clickable
 */
export const drawPullRequestLink = (pullRequest, text, className) =>
  pullRequest.url.startsWith("https://")
    ? createElement("a", {
        className,
        href: pullRequest.url,
        target: "_blank",
        rel: "noopener noreferrer",
        text,
      })
    : createElement("span", { className, text })

/**
 * Draws the legend: each state with its mark, then the mark of an attested step.
 * @param {import("../pageTexts.mjs").Translate} translate
 */
export function drawLegend(translate) {
  const states =
    /** @type {import("../../lib/computeState.mjs").StepStateName[]} */ (
      Object.keys(SIGN_OF_STEP_STATE)
    )
  getElement("follow-legend").replaceChildren(
    ...states.map((state) =>
      createElement("li", {}, [
        drawStepMark({ state, level: "observed" }, null),
        createElement("span", { text: translate(`stepState.${state}`) }),
      ]),
    ),
    createElement("li", {}, [
      drawStepMark({ state: "done", level: "attested" }, null),
      createElement("span", { text: translate("legend.attested") }),
    ]),
  )
}

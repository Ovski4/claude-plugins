// @ts-check
// The field of the page's settings, under the language, that sets how many agents may work
// at the same time, in a page given by a server. What the developer types is written at once in the clone's
// preferences, for every plan of the clone: it holds from the next launch on, and the
// agents already at work finish.
import { createElement, getElement } from "./dom.mjs"

/**
 * @param {string} token the server's
 * @param {number} agentsAtATime
 * @param {import("../pageTexts.mjs").Translate} translate
 * @returns {Promise<{ isSaved: boolean, note: string }>} `note`: what the page says of
 *   it, in its language
 */
async function sendAgentsAtATime(token, agentsAtATime, translate) {
  try {
    const answer = await fetch("/api/preferences/agents-at-a-time", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Pr-Tree-Token": token },
      body: JSON.stringify({ agentsAtATime }),
    })
    if (answer.ok)
      return { isSaved: true, note: translate("agentsAtATime.saved") }
    const { error } = await answer.json()
    return {
      isSaved: false,
      note: translate("agentsAtATime.refused", { reason: String(error) }),
    }
  } catch {
    return { isSaved: false, note: translate("agentsAtATime.unreachable") }
  }
}

/**
 * @param {import("../../lib/planPage.mjs").PageData} pageData
 * @param {import("../pageTexts.mjs").Translate} translate
 * @returns {{ draw: (state: import("../../lib/computeState.mjs").State | null) => void }}
 *   `draw` shows the number the state was computed with; the field is hidden in a page
 *   written as a file, which no server reads
 */
export function createAgentsAtATimeField(pageData, translate) {
  const { token } = pageData.follow
  const container = getElement("agents-at-a-time")
  const field = /** @type {HTMLInputElement} */ (
    createElement("input", { type: "number", min: "1" })
  )
  const note = createElement("p", { className: "page-hint hand-over-note" })
  container.append(
    createElement("label", { className: "page-choice" }, [
      createElement("span", { text: translate("agentsAtATime.label") }),
      field,
    ]),
    createElement("p", {
      className: "page-hint",
      text: translate("agentsAtATime.hint"),
    }),
    note,
  )
  /** @type {number | null} */
  let numberOfState = null
  field.addEventListener("change", async () => {
    const agentsAtATime = Number(field.value)
    // Emptied, under 1 or a fraction: nothing is sent, and the number that holds shows.
    if (
      token === null ||
      !(Number.isInteger(agentsAtATime) && agentsAtATime >= 1)
    ) {
      field.value = String(numberOfState)
      return
    }
    const { isSaved, note: noteOfSending } = await sendAgentsAtATime(
      token,
      agentsAtATime,
      translate,
    )
    note.textContent = noteOfSending
    // Not saved: the field shows again the number that holds.
    if (!isSaved) field.value = String(numberOfState)
  })
  return {
    draw(state) {
      container.hidden = token === null || state === null
      if (state === null) return
      numberOfState = state.slots.total
      // A number being typed is left as it is.
      if (document.activeElement !== field) field.value = String(numberOfState)
    },
  }
}

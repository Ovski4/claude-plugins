// @ts-check
// The Plan view in a document without a browser: what each part draws from the plan, and
// what a click, a tick, a word or a key does.
// This file: the breakdown, a picked leaf, its brief and its box.
import assert from "node:assert/strict"
import { test } from "node:test"
import { openPage } from "./support/pageDom.mjs"
import { buildBusyPageData, textOf } from "./support/planPageFixtures.mjs"

test("the breakdown lists the leaves under the branch each targets, with what each owns, needs and where it stands", async () => {
  const page = await openPage({ pageData: buildBusyPageData() })
  assert.deepEqual(page.findAll("#breakdown thead th").map(textOf), [
    "Feuille",
    "Fichier",
    "Dépend de",
    "Lignes",
    "Vague",
    "État",
    "Vérifiée",
  ])
  assert.deepEqual(page.findAll("#breakdown .target-branch th").map(textOf), [
    "feature/NC-1520Branche de la sous-tâche NC-1520, qui a plusieurs feuilles",
    "mainVers la branche principale",
  ])
  assert.deepEqual(
    page
      .findAll("#breakdown tr[data-leaf]")
      .map((row) => [...row.children].map((cell) => cell.textContent)),
    [
      [
        "4.1 · Planning typesWeek viewécrite par l'orchestrateur",
        "services/frontend/src/planning.ts",
        "—",
        "60",
        "1",
        "Prête",
        "",
      ],
      [
        "4.2 · Compact day timelineWeek view",
        "services/frontend/src/dayTimeline.tsx+1",
        "4.1",
        "220",
        "2",
        "À décider",
        "",
      ],
      [
        "5 · Week gridWeek viewempilée sur 4.2",
        "",
        "—",
        "500",
        "2",
        "Au-dessus de la cible",
        "",
      ],
    ],
  )
  assert.deepEqual(
    page.findAll("#breakdown .leaf-state").map((cell) => cell.className),
    ["leaf-state ready", "leaf-state to-decide", "leaf-state problem"],
  )
  assert.equal(page.get("banner").hidden, true)
})

test("picking a leaf shows what it does and what waits about it; Escape goes back to the whole plan", async () => {
  const page = await openPage({ pageData: buildBusyPageData() })
  assert.equal(
    page.get("leaf-panel").textContent,
    "Aucune feuille choisie : cliquer sur une ligne du découpage.",
  )
  page.find('tr[data-leaf="5"] .leaf-pick').click()
  assert.equal(
    page.find('tr[data-leaf="5"] .leaf-pick').getAttribute("aria-current"),
    "true",
  )
  // The row was drawn again: the keyboard stays on the button that was pressed.
  page.find('tr[data-leaf="4.1"] .leaf-pick').focus()
  page.find('tr[data-leaf="4.1"] .leaf-pick').click()
  assert.equal(
    page.document.activeElement,
    page.find('tr[data-leaf="4.1"] .leaf-pick'),
  )
  page.find('tr[data-leaf="5"] .leaf-pick').click()
  assert.deepEqual(
    page
      .findAll("#leaf-panel > h3, #leaf-panel > p, #leaf-panel li")
      .map(textOf),
    [
      "5 · Week grid",
      "Au-dessus de la cible",
      "Décidé par le développeur",
      "Règles enfreintes",
      "L'estimation d'une feuille ne dépasse pas la cible de lignes du plan : au-delà, la feuille est coupée. (500)",
      "À regarder",
      "Feuille très petite : elle peut rejoindre une autre feuille. (12)",
      "Ce que fait la feuille",
      "Draw one day of the week planning as a compact timeline.",
      "Brief de l'agent",
    ],
  )
  assert.deepEqual(
    page.findAll("#leaf-panel .leaf-fields:first-of-type dd").map(textOf),
    [
      "NC-1499",
      "écran",
      "frontend",
      "Week view",
      "main",
      "aucun",
      "aucun",
      "aucun",
      "The week view shows each day as a compact timeline.",
      "aucun",
    ],
  )

  // The leaf that waits for a decision shows the question, not the rule it breaks.
  page.find('tr[data-leaf="4.2"] .leaf-pick').click()
  assert.equal(page.findAll("#leaf-panel .problems").length, 0)
  assert.equal(
    page.find("#leaf-panel fieldset legend").textContent,
    "Does the timeline keep its 24 columns on a phone?",
  )
  assert.deepEqual(
    page
      .findAll("#leaf-panel .leaf-fields:first-of-type dd")
      .map(textOf)
      .slice(4),
    [
      "feature/NC-1520",
      "4.1",
      "aucun",
      "draws one block per planning slot",
      "The week view shows each day as a compact timeline.",
      "services/frontend/src/dayTimeline.tsx (à modifier)services/frontend/src/dayTimeline.test.tsx (à créer)",
    ],
  )
  // A field of several items is a list, one item per line.
  assert.deepEqual(
    page
      .findAll("#leaf-panel .leaf-fields:first-of-type .field-items li")
      .map(textOf),
    [
      "services/frontend/src/dayTimeline.tsx (à modifier)",
      "services/frontend/src/dayTimeline.test.tsx (à créer)",
    ],
  )

  // Escape leaves the field the caret is in, then drops the picked leaf.
  const correctionField = page.find('textarea[data-correction="leaf:4.2"]')
  correctionField.focus()
  page.press("Escape")
  assert.notEqual(page.document.activeElement, correctionField)
  assert.equal(page.findAll("#leaf-panel fieldset").length, 1)
  page.press("a")
  page.press("Escape")
  assert.equal(page.findAll("#breakdown [aria-current]").length, 0)
  assert.match(
    page.get("leaf-panel").textContent ?? "",
    /^Aucune feuille choisie/,
  )
})

test("a picked leaf tints the leaves it needs and those that need it, and each leaf named beside another picks it", async () => {
  const page = await openPage({ pageData: buildBusyPageData() })
  const listTintedRows = () =>
    page
      .findAll("#breakdown tr[data-leaf][class]")
      .map((row) => [
        row.getAttribute("data-leaf"),
        row.className,
        row.querySelector(".dependency-on-picked")?.textContent,
      ])
  assert.deepEqual(listTintedRows(), [])

  page.find('tr[data-leaf="4.1"] .leaf-pick').click()
  assert.deepEqual(listTintedRows(), [
    ["4.2", "waits-for-picked", "dépend de 4.1"],
  ])
  assert.deepEqual(page.findAll("#leaf-panel .linked-leaves").map(textOf), [
    "aucun",
    "4.2",
  ])

  // The leaf named in the panel is picked from there.
  page.find("#leaf-panel .linked-leaf-pick").click()
  assert.equal(
    page.find('tr[data-leaf="4.2"] .leaf-pick').getAttribute("aria-current"),
    "true",
  )
  assert.deepEqual(listTintedRows(), [
    ["4.1", "needed-by-picked", "4.2 en dépend"],
  ])

  // And from the "needs" cell of a row of the breakdown.
  page.find('tr[data-leaf="5"] .leaf-pick').click()
  assert.deepEqual(listTintedRows(), [])
  page.find('tr[data-leaf="4.2"] .linked-leaf-pick').click()
  assert.equal(
    page.find('tr[data-leaf="4.1"] .leaf-pick').getAttribute("aria-current"),
    "true",
  )
})

test("the whole brief of a leaf opens in a dialog, closed by its button, a click on the veil or Escape", async () => {
  const pageData = buildBusyPageData()
  pageData.leaves[0].brief = ""
  const page = await openPage({ pageData })
  page.find('tr[data-leaf="4.2"] .leaf-pick').click()
  assert.equal(page.get("dialog-veil").hidden, true)
  page.get("brief-read").focus()
  page.get("brief-read").click()
  assert.deepEqual(
    [
      page.get("dialog-veil").hidden,
      page.get("brief-dialog").hidden,
      page.get("approval-dialog").hidden,
      page.get("brief-title").textContent,
      page.get("brief-text").textContent,
      page.document.activeElement?.id,
    ],
    [
      false,
      false,
      true,
      "Brief de l'agent — 4.2 · Compact day timeline",
      "The brief of the leaf 4.2.\n",
      "brief-text",
    ],
  )
  // Tab stays in the dialog: it goes round from its last control to its first, and
  // comes back in when the keyboard is elsewhere. Between two controls it is left alone.
  /** @param {boolean} [shiftKey] @returns {[boolean, string | undefined]} */
  const pressTab = (shiftKey = false) => {
    const tab = new page.window.KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey,
      cancelable: true,
    })
    page.document.dispatchEvent(tab)
    return [tab.defaultPrevented, page.document.activeElement?.id]
  }
  assert.deepEqual(pressTab(), [false, "brief-text"])
  assert.deepEqual(pressTab(true), [true, "brief-close"])
  assert.deepEqual(pressTab(true), [false, "brief-close"])
  assert.deepEqual(pressTab(), [true, "brief-text"])
  page.get("brief-read").focus()
  assert.deepEqual(pressTab(), [true, "brief-text"])
  // A click inside the dialog leaves it open.
  page.get("brief-text").click()
  assert.equal(page.get("dialog-veil").hidden, false)
  page.get("brief-close").click()
  assert.equal(page.get("dialog-veil").hidden, true)
  // The keyboard goes back to the button that opened the dialog.
  assert.equal(page.document.activeElement, page.get("brief-read"))
  // Without a dialog, Tab is the browser's own.
  assert.deepEqual(pressTab(), [false, "brief-read"])

  page.get("brief-read").click()
  page.get("dialog-veil").click()
  assert.equal(page.get("brief-dialog").hidden, true)

  // Escape closes the dialog and keeps the leaf picked.
  page.get("brief-read").click()
  page.press("Escape")
  assert.equal(page.get("dialog-veil").hidden, true)
  assert.equal(page.findAll("#breakdown [aria-current]").length, 1)

  page.find('tr[data-leaf="4.1"] .leaf-pick').click()
  page.get("brief-read").click()
  assert.equal(
    page.get("brief-text").textContent,
    "Le brief n'est pas encore écrit.",
  )
})

test("a leaf's box is ticked once read, kept by the browser, and cannot be ticked while something waits on the leaf", async () => {
  const pageData = buildBusyPageData()
  const page = await openPage({ pageData })
  /** @param {string} leafId */
  const boxOf = (leafId) =>
    /** @type {HTMLInputElement} */ (
      page.find(`tr[data-leaf="${leafId}"] input[type="checkbox"]`)
    )
  assert.deepEqual(
    ["4.1", "4.2", "5"].map((leafId) => [
      boxOf(leafId).disabled,
      boxOf(leafId).title,
      boxOf(leafId).getAttribute("aria-label"),
    ]),
    [
      [false, "", "Feuille vérifiée : 4.1"],
      [true, "À décider d'abord", "Feuille vérifiée : 4.2"],
      [
        true,
        "Une règle est enfreinte : à corriger d'abord",
        "Feuille vérifiée : 5",
      ],
    ],
  )
  assert.equal(
    page.get("review-count").textContent,
    "0 / 1 vérifiées · 2 en attente",
  )

  // « Suivante à vérifier » brings the next box that can be ticked into view.
  page.find('tr[data-leaf="5"] .leaf-pick').click()
  page.get("review-next").click()
  assert.equal(page.findAll("#breakdown [aria-current]").length, 0)
  assert.equal(
    page.find('tr[data-leaf="4.1"] .review-check').className,
    "review-check pointed",
  )
  assert.deepEqual(
    page.scrolledIntoView.map((row) => row.getAttribute("data-leaf")),
    ["4.1"],
  )

  boxOf("4.1").click()
  assert.equal(boxOf("4.1").checked, true)
  assert.equal(
    page.get("review-count").textContent,
    "1 / 1 vérifiées · 2 en attente",
  )
  assert.equal(page.get("review-next").hidden, true)
  assert.equal(page.findAll(".review-check.pointed").length, 0)
  const keptTicks = page.window.localStorage.getItem("pr-tree.checked.NC-1499")
  assert.match(keptTicks ?? "", /^\["4\.1:[0-9a-z]+"\]$/)
  // Nothing is left to tick: the button does nothing more.
  page.get("review-next").click()
  assert.equal(page.scrolledIntoView.length, 1)

  // Unticked, the leaf is to read again.
  boxOf("4.1").click()
  assert.equal(
    page.get("review-count").textContent,
    "0 / 1 vérifiées · 2 en attente",
  )
  assert.equal(
    page.window.localStorage.getItem("pr-tree.checked.NC-1499"),
    "[]",
  )

  // A page drawn again keeps the tick; a correction on the leaf takes its box away.
  const sameLater = await openPage({
    pageData,
    kept: { "pr-tree.checked.NC-1499": /** @type {string} */ (keptTicks) },
  })
  const boxLater = /** @type {HTMLInputElement} */ (
    sameLater.find('tr[data-leaf="4.1"] input[type="checkbox"]')
  )
  assert.equal(boxLater.checked, true)
  sameLater.find('tr[data-leaf="4.1"] .leaf-pick').click()
  sameLater.fill(
    sameLater.find('textarea[data-correction="leaf:4.1"]'),
    "Add the slot type.",
  )
  const boxOnceCorrected = /** @type {HTMLInputElement} */ (
    sameLater.find('tr[data-leaf="4.1"] input[type="checkbox"]')
  )
  assert.deepEqual(
    [boxOnceCorrected.disabled, boxOnceCorrected.title],
    [true, "Corrigée : à vérifier une fois le plan rendu de nouveau"],
  )
  assert.equal(
    sameLater.get("review-count").textContent,
    "0 / 0 vérifiées · 3 en attente",
  )
})

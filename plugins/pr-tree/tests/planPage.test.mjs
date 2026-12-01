// @ts-check
// The Plan view in a document without a browser: what each part draws from the plan, and
// what a click, a tick, a word or a key does.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildPageData,
  QUESTION_ABOUT_DAY_TIMELINE,
} from "./support/pageDataFixtures.mjs"
import { openPage } from "./support/pageDom.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"

const DRAFT = buildPlan({ approval: undefined })
const WEEK_GRID_LEAF = buildLeaf({
  id: "5",
  slug: "week-grid",
  title: "Week grid",
  ticket: "NC-1499",
  estimateLines: 500,
  needs: [],
  stackedOn: "4.2",
  owns: [],
  tests: [],
  decidedBy: "developer",
})

/** A plan with something of everything the view draws. */
const buildBusyPageData = () =>
  buildPageData({
    plan: {
      ...DRAFT,
      leaves: [...DRAFT.leaves, WEEK_GRID_LEAF],
      questions: [
        QUESTION_ABOUT_DAY_TIMELINE,
        {
          id: "p2",
          about: [],
          text: "One PR to main per sub-task?",
          options: ["Yes", "No"],
          answer: 0,
        },
      ],
      developerDecisions: ["The header comes with the week grid."],
    },
    problems: [
      {
        rule: "Q1",
        leafIds: ["4.2"],
        subject: "p1",
        text: "the question p1 waits for the developer's answer",
      },
      {
        rule: "L3",
        leafIds: ["5"],
        subject: "500",
        text: "the leaf 5 is estimated at 500 lines, over the target of 300",
      },
      {
        rule: "T1",
        leafIds: [],
        subject: "review",
        text: "nobody knows how to do the step review",
      },
    ],
    warnings: [
      {
        rule: "small-leaf",
        leafIds: ["5"],
        subject: "12",
        text: "the leaf 5 is estimated at 12 lines",
      },
    ],
  })

/** @param {HTMLElement} element */
const textOf = (element) => element.textContent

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
      "The week view shows each day as a compact timeline.",
      "",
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
      "draws one block per planning slot",
      "The week view shows each day as a compact timeline.",
      "services/frontend/src/dayTimeline.tsx (à modifier) · services/frontend/src/dayTimeline.test.tsx (à créer)",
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
  // A click inside the dialog leaves it open.
  page.get("brief-text").click()
  assert.equal(page.get("dialog-veil").hidden, false)
  page.get("brief-close").click()
  assert.equal(page.get("dialog-veil").hidden, true)
  // The keyboard goes back to the button that opened the dialog.
  assert.equal(page.document.activeElement, page.get("brief-read"))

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
  assert.equal(page.get("review-count").textContent, "0 / 3 vérifiées")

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
  assert.equal(page.get("review-count").textContent, "1 / 3 vérifiées")
  assert.equal(page.get("review-next").hidden, true)
  assert.equal(page.findAll(".review-check.pointed").length, 0)
  const keptTicks = page.window.localStorage.getItem("pr-tree.checked.NC-1499")
  assert.match(keptTicks ?? "", /^\["4\.1:[0-9a-z]+"\]$/)
  // Nothing is left to tick: the button does nothing more.
  page.get("review-next").click()
  assert.equal(page.scrolledIntoView.length, 1)

  // Unticked, the leaf is to read again.
  boxOf("4.1").click()
  assert.equal(page.get("review-count").textContent, "0 / 3 vérifiées")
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
  assert.equal(sameLater.get("review-count").textContent, "0 / 3 vérifiées")
})

test("the developer's words, answers and settings add up in the bar as corrections, one per subject, kept for this version of the plan", async () => {
  const pageData = buildBusyPageData()
  const page = await openPage({ pageData })
  assert.equal(
    page.get("feedback-count").textContent,
    "Aucune correction : choisir une feuille pour la corriger, ou répondre à une question.",
  )
  assert.deepEqual(
    [page.get("feedback-copy").hidden, page.get("feedback-reset").hidden],
    [true, true],
  )

  // Words about a leaf: the field being typed in stays the same element.
  page.find('tr[data-leaf="4.2"] .leaf-pick').click()
  const leafField = page.find('textarea[data-correction="leaf:4.2"]')
  page.fill(leafField, "  Split the header out. ")
  page.fill(leafField, "Split the header out, with its tests.")
  assert.equal(page.find('textarea[data-correction="leaf:4.2"]'), leafField)
  // An answer to the question about the leaf.
  const answers = page.findAll('#leaf-panel input[type="radio"]')
  answers[1].click()
  // Words about the whole plan, an answer to a question of the plan, two settings.
  page.fill(
    page.find('textarea[data-correction="plan"]'),
    "One leaf per screen.",
  )
  page.findAll('#plan-facts input[type="radio"]')[1].click()
  page.fill(page.find('[data-setting="agentsPerWave"]'), "3", "change")
  page.fill(page.find('[data-setting="tool"]'), "codex", "change")
  assert.deepEqual(page.findAll("#feedback-lines li span").map(textOf), [
    "Feuille 4.2 : Split the header out, with its tests.",
    "Question p1 : No, 12",
    "Plan : One leaf per screen.",
    "Question p2 : No",
    "Agents par vague : 3",
    "Outil : codex",
  ])
  assert.equal(
    page.get("feedback-count").textContent,
    "6 corrections à coller dans la conversation",
  )
  // What was picked is drawn again as picked.
  assert.equal(
    /** @type {HTMLInputElement} */ (
      page.findAll('#leaf-panel input[type="radio"]')[1]
    ).checked,
    true,
  )
  assert.equal(
    /** @type {HTMLInputElement} */ (page.find('[data-setting="tool"]')).value,
    "codex",
  )

  // A number setting emptied, or given less than 1 or a fraction, asks for nothing
  // and shows again the value that stands.
  for (const refusedValue of ["", "0", "2.5"]) {
    page.fill(
      page.find('[data-setting="agentsPerWave"]'),
      refusedValue,
      "change",
    )
    assert.equal(
      /** @type {HTMLInputElement} */ (
        page.find('[data-setting="agentsPerWave"]')
      ).value,
      "3",
    )
  }

  // Back to what the plan holds, or emptied: the correction goes.
  page.findAll('#plan-facts input[type="radio"]')[0].click()
  page.fill(page.find('[data-setting="agentsPerWave"]'), "2", "change")
  page.fill(page.find('textarea[data-correction="plan"]'), "   ")
  page
    .find(
      '#feedback-lines li:last-child button[aria-label="Retirer cette correction"]',
    )
    .click()
  assert.deepEqual(page.findAll("#feedback-lines li span").map(textOf), [
    "Feuille 4.2 : Split the header out, with its tests.",
    "Question p1 : No, 12",
  ])
  assert.equal(
    page.get("feedback-count").textContent,
    "2 corrections à coller dans la conversation",
  )

  // The text to paste, copied when the browser allows it.
  page.get("feedback-copy").click()
  await page.settle()
  const expectedText = `Corrections to the plan of NC-1499 (plan ${pageData.planHash.slice(0, 8)}):
- leaf 4.2: Split the header out, with its tests.
- question p1: option 1, "No, 12"
Apply them to plan.json. My words go to developerDecisions unchanged; a leaf I corrected gets decidedBy "developer", and is named with --corrected when you render the plan again.`
  const textToPaste = /** @type {HTMLTextAreaElement} */ (
    page.get("feedback-text")
  )
  assert.deepEqual(
    [textToPaste.hidden, textToPaste.value, page.copiedTexts],
    [false, expectedText, [expectedText]],
  )
  assert.equal(page.get("feedback-copy").textContent, "Copié")

  // The corrections are kept for this version of the plan, and for no other.
  const storageKey = `pr-tree.corrections.NC-1499.${pageData.planHash}`
  const keptCorrections = /** @type {string} */ (
    page.window.localStorage.getItem(storageKey)
  )
  const later = await openPage({
    pageData,
    kept: { [storageKey]: keptCorrections },
    clipboard: "refuses",
  })
  assert.equal(later.findAll("#feedback-lines li").length, 2)
  // A browser that keeps the clipboard from the page still shows the text, selected.
  later.get("feedback-copy").click()
  await later.settle()
  assert.equal(
    /** @type {HTMLTextAreaElement} */ (later.get("feedback-text")).value,
    expectedText,
  )
  assert.equal(later.get("feedback-copy").textContent, "Copier les corrections")
  // A change of the corrections hides the text built from the earlier ones.
  later.get("feedback-reset").click()
  assert.deepEqual(
    [
      later.findAll("#feedback-lines li").length,
      later.get("feedback-text").hidden,
    ],
    [0, true],
  )
  const otherVersion = await openPage({
    pageData: { ...pageData, planHash: "another" },
    kept: { [storageKey]: keptCorrections, "pr-tree.checked.NC-1499": "{}" },
  })
  assert.equal(otherVersion.findAll("#feedback-lines li").length, 0)
  // What the browser kept and cannot be read as a list is left aside.
  const withBrokenMemory = await openPage({
    pageData,
    kept: { [storageKey]: "not a list", "pr-tree.checked.NC-1499": "{" },
  })
  assert.equal(withBrokenMemory.findAll("#feedback-lines li").length, 0)
})

test("what the script checked, the plan's own problems, questions, decisions and settings sit under the breakdown", async () => {
  const page = await openPage({ pageData: buildBusyPageData() })
  assert.deepEqual(
    page
      .findAll("#plan-facts .rule-groups li")
      .map((group) => [group.className, group.textContent]),
    [
      ["broken", "Chaque feuille1 règle enfreinte : L3"],
      ["held", "Fichiers3 règles tenues"],
      ["held", "Ordre et vagues6 règles tenues"],
      ["broken", "Réglages, outil et questions2 règles enfreintes : T1, Q1"],
      ["held", "Ce qu'un modèle ne peut pas changer2 règles tenues"],
    ],
  )
  assert.deepEqual(page.findAll("#plan-facts .problems li").map(textOf), [
    "L'outil du plan est l'un de ceux des réglages, et nomme chaque étape qu'un outil nomme à sa façon, sauf si le dépôt donne un prompt pour l'étape. (review)",
  ])
  assert.equal(
    page.find("#plan-facts fieldset legend").textContent,
    "One PR to main per sub-task?",
  )
  assert.equal(
    /** @type {HTMLInputElement} */ (
      page.findAll('#plan-facts input[type="radio"]')[0]
    ).checked,
    true,
  )
  assert.deepEqual(
    page.findAll("#plan-facts ul.developer-words li").map(textOf),
    ["The header comes with the week grid."],
  )
  assert.deepEqual(
    page
      .findAll("#plan-facts .plan-setting")
      .map((setting) => [
        setting.textContent,
        /** @type {HTMLInputElement | null} */ (
          setting.querySelector("[data-setting]")
        )?.value,
      ]),
    [
      ["Outilclaude-codecodex", "claude-code"],
      ["Agents par vague", "2"],
      ["Cible de lignes", "300"],
      ["Plafond de lignes", "400"],
      ["RemisePR brouillon par feuille", undefined],
      ["Autorisationdonnée à l'approbation", undefined],
    ],
  )
  assert.equal(
    page.get("approval-status").textContent,
    "Le plan enfreint des règles : il ne peut pas être approuvé.",
  )
  assert.equal(page.get("approve-button").hidden, true)
  // The bar's height is told to the stylesheet, so that the page ends above it.
  assert.equal(
    page.document.documentElement.style.getPropertyValue(
      "--corrections-bar-height",
    ),
    "0px",
  )
})

test("a draft that holds every rule is approved from the bar: the developer agrees to the authorization and pastes their approval", async () => {
  const pageData = buildPageData({ plan: DRAFT })
  const page = await openPage({ pageData })
  assert.deepEqual(
    [page.get("approve-button").hidden, page.get("approval-status").hidden],
    [false, true],
  )
  assert.equal(page.findAll("#plan-facts ul.developer-words").length, 0)

  page.get("approve-button").click()
  const agreed = /** @type {HTMLInputElement} */ (page.get("approval-agreed"))
  const confirm = /** @type {HTMLButtonElement} */ (
    page.get("approval-confirm")
  )
  assert.deepEqual(
    [
      page.get("approval-dialog").hidden,
      page.get("brief-dialog").hidden,
      confirm.disabled,
      page.document.activeElement?.id,
      page.find("#approval-dialog .review-check span").textContent,
    ],
    [
      false,
      true,
      true,
      "approval-agreed",
      "Pour ce plan seulement, j'autorise les agents à commiter, pousser et ouvrir des PR brouillon pour ses feuilles. Rien d'autre : pas de merge, pas de modification de Jira, pas de commentaire Figma.",
    ],
  )
  agreed.click()
  assert.equal(confirm.disabled, false)
  agreed.click()
  assert.equal(confirm.disabled, true)
  page.get("approval-cancel").click()
  assert.deepEqual(
    [page.get("dialog-veil").hidden, page.get("feedback-text").hidden],
    [true, true],
  )

  // Opened again, the box is not ticked: the developer agrees each time.
  agreed.click()
  page.get("approve-button").click()
  assert.deepEqual([agreed.checked, confirm.disabled], [false, true])
  agreed.click()
  confirm.click()
  await page.settle()
  const expectedText = `I approve the plan of NC-1499 (plan ${pageData.planHash.slice(0, 8)}).
My authorization, in my own words: « Pour ce plan seulement, j'autorise les agents à commiter, pousser et ouvrir des PR brouillon pour ses feuilles. Rien d'autre : pas de merge, pas de modification de Jira, pas de commentaire Figma. »`
  assert.deepEqual(
    [
      page.get("dialog-veil").hidden,
      /** @type {HTMLTextAreaElement} */ (page.get("feedback-text")).value,
      page.copiedTexts,
    ],
    [true, expectedText, [expectedText]],
  )

  // A correction waits: it is sent first.
  page.fill(page.find('textarea[data-correction="plan"]'), "Fewer leaves.")
  assert.deepEqual(
    [
      page.get("approve-button").hidden,
      page.get("approval-status").textContent,
    ],
    [true, "Des corrections attendent : les envoyer d'abord."],
  )
})

test("an approved plan says so and freezes its settings; a plan changed since says what that stops", async () => {
  const approved = await openPage({ pageData: buildPageData() })
  assert.deepEqual(
    [
      approved.get("approval-status").textContent,
      approved.get("approve-button").hidden,
      approved.get("banner").hidden,
      /** @type {HTMLInputElement} */ (
        approved.find('[data-setting="lineTarget"]')
      ).disabled,
      approved.findAll("#plan-facts .plan-setting").at(-1)?.textContent,
    ],
    [
      "Le plan est approuvé.",
      true,
      true,
      true,
      "Autorisationdonnée le 2026-11-26",
    ],
  )
  const changed = await openPage({
    pageData: buildPageData({
      plan: { ...buildPlan(), developerDecisions: ["The header comes later."] },
    }),
  })
  assert.deepEqual(
    [
      changed.get("banner").hidden,
      changed.get("banner").textContent,
      changed.get("approve-button").hidden,
      /** @type {HTMLInputElement} */ (
        changed.find('[data-setting="lineTarget"]')
      ).disabled,
    ],
    [
      false,
      "Le plan a changé depuis son approbation : aucun nouvel agent ne peut être lancé tant que tu ne l'as pas approuvé de nouveau.",
      false,
      false,
    ],
  )
})

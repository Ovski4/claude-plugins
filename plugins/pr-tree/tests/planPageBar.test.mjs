// @ts-check
// The Plan view in a document without a browser: what each part draws from the plan, and
// what a click, a tick, a word or a key does.
// This file: the bar of corrections and of approval, and what sits under the breakdown.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { openPage } from "./support/pageDom.mjs"
import { buildLeaf, buildPlan } from "./support/planFixtures.mjs"
import {
  DRAFT,
  buildBusyPageData,
  textOf,
} from "./support/planPageFixtures.mjs"

test("the developer's words, answers and settings add up in the bar as corrections, one per subject, kept for this version of the plan", async () => {
  const pageData = buildBusyPageData()
  const page = await openPage({ pageData })
  assert.equal(
    page.get("feedback-count").textContent,
    "Aucune correction : choisir une feuille pour la corriger, ou répondre à une question.",
  )
  assert.deepEqual(
    [page.get("feedback-hand-over").hidden, page.get("feedback-reset").hidden],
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
  page.fill(page.find('[data-setting="lineTarget"]'), "250", "change")
  page.fill(page.find('[data-setting="tool"]'), "codex", "change")
  assert.deepEqual(page.findAll("#feedback-lines li span").map(textOf), [
    "Feuille 4.2 : Split the header out, with its tests.",
    "Question p1 : No, 12",
    "Plan : One leaf per screen.",
    "Question p2 : No",
    "Cible de lignes : 250",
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
    page.fill(page.find('[data-setting="lineTarget"]'), refusedValue, "change")
    assert.equal(
      /** @type {HTMLInputElement} */ (page.find('[data-setting="lineTarget"]'))
        .value,
      "250",
    )
  }

  // Back to what the plan holds, or emptied: the correction goes.
  page.findAll('#plan-facts input[type="radio"]')[0].click()
  page.fill(page.find('[data-setting="lineTarget"]'), "300", "change")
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
  page.get("feedback-hand-over").click()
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
  assert.equal(page.get("feedback-hand-over").textContent, "Copié")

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
  later.get("feedback-hand-over").click()
  await later.settle()
  assert.equal(
    /** @type {HTMLTextAreaElement} */ (later.get("feedback-text")).value,
    expectedText,
  )
  assert.equal(
    later.get("feedback-hand-over").textContent,
    "Copier les corrections",
  )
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
      ["held", "Ordre et vagues5 règles tenues"],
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

test("a leaf whose brief was edited by hand cannot be ticked, and holds the approval until the plan is rendered again", async () => {
  const page = await openPage({
    pageData: buildPageData({ plan: DRAFT, leafIdsWithEditedBrief: ["4.2"] }),
  })
  const checkBox = /** @type {HTMLInputElement} */ (
    page.find('tr[data-leaf="4.2"] input[type="checkbox"]')
  )
  assert.deepEqual(
    [
      page.find('tr[data-leaf="4.2"] .leaf-state').textContent,
      checkBox.disabled,
      checkBox.title,
      page.get("approve-button").hidden,
      page.get("approval-status").textContent,
    ],
    [
      "Brief modifié à la main",
      true,
      "Son brief a été modifié à la main depuis le dernier rendu : relance pr-tree plan render",
      true,
      "Un brief a été modifié à la main depuis le dernier rendu : relance pr-tree plan render.",
    ],
  )
})

test("an approved plan says so and freezes its settings; a plan changed since says what that stops, lists what changed and offers to approve the change", async () => {
  const approved = await openPage({ pageData: buildPageData() })
  assert.deepEqual(
    [
      approved.get("approval-status").textContent,
      approved.get("approve-button").hidden,
      approved.get("banner").hidden,
      approved.get("plan-change").hidden,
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
      true,
      "Autorisationdonnée le 2026-11-26",
    ],
  )
  // Since its approval the plan lost the leaf 4.1, gained the leaf 9.1, and its leaf 4.2
  // changed: no lane any more, another estimate, no needed leaf.
  const approvedPlan = buildPlan()
  const { lane: _laneTheLeafLost, ...leafWithoutLane } = approvedPlan.leaves[1]
  const changed = await openPage({
    pageData: buildPageData({
      approvedPlan,
      plan: {
        ...approvedPlan,
        leaves: [
          /** @type {import("../scripts/lib/plan.mjs").Leaf} */ ({
            ...leafWithoutLane,
            estimateLines: 240,
            needs: /** @type {string[]} */ ([]),
          }),
          buildLeaf({ id: "9.1", title: "Week header" }),
        ],
      },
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
      "Le plan a changé depuis ton approbation. Les feuilles que le changement ne touche pas peuvent encore être lancées ; les autres attendent que tu approuves le changement, listé ci-dessous.",
      false,
      false,
    ],
  )
  assert.deepEqual(
    [
      changed.get("plan-change").hidden,
      changed.findAll("#plan-change > li").map((line) => line.textContent),
      changed
        .findAll("#plan-change ul li")
        .map((fieldLine) => fieldLine.textContent),
    ],
    [
      false,
      [
        "Feuille ajoutée : 9.1 · Week header",
        `Feuille modifiée : 4.2 · Compact day timeline${[
          'needs: ["4.1"] → []',
          "estimateLines: 220 → 240",
          "lane: Week view → (absent)",
        ].join("")}`,
        "Feuille retirée : 4.1",
      ],
      [
        'needs: ["4.1"] → []',
        "estimateLines: 220 → 240",
        "lane: Week view → (absent)",
      ],
    ],
  )
  // The approval offered is of the change: it asks for no authorization again.
  assert.deepEqual(
    [
      changed.get("approve-button").textContent,
      changed.get("approval-title").textContent,
      changed.get("approval-sentence").textContent,
    ],
    [
      "Approuver le changement",
      "Approuver le changement du plan",
      "J'approuve ce changement du plan. L'autorisation que j'ai donnée reste telle quelle.",
    ],
  )
  // Without the copy kept at the approval, nothing is listed.
  const changedWithoutCopy = await openPage({
    pageData: buildPageData({
      plan: { ...buildPlan(), developerDecisions: ["The header comes later."] },
    }),
  })
  assert.equal(changedWithoutCopy.get("plan-change").hidden, true)
})

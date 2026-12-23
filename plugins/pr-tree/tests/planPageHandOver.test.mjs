// @ts-check
// The Plan view in a page given by a server: the corrections and the approval go to the
// inbox of the plan, the bar says what became of them, and the page says when the plan
// is no longer the one it shows.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildFollowedState } from "./support/followPageFixtures.mjs"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { openPage } from "./support/pageDom.mjs"
import { buildPlan } from "./support/planFixtures.mjs"
import { DRAFT, textOf } from "./support/planPageFixtures.mjs"
import {
  buildServerStandIn,
  KEPT_AT,
  letThePageRead,
} from "./support/serverStandIn.mjs"

const AUTHORIZATION =
  "Pour ce plan seulement, j'autorise les agents à commiter, pousser et ouvrir des PR brouillon pour ses feuilles. Rien d'autre : pas de merge, pas de modification de Jira, pas de commentaire Figma."

/** @param {import("./support/pageDom.mjs").OpenedPage} page */
const readBar = (page) => ({
  count: page.get("feedback-count").textContent,
  lines: page.findAll("#feedback-lines li span").map(textOf),
  note: page.get("hand-over-note").hidden
    ? null
    : page.get("hand-over-note").textContent,
  textToPaste: page.get("feedback-text").hidden
    ? null
    : /** @type {HTMLTextAreaElement} */ (page.get("feedback-text")).value,
})

test("a page given by a server sends the corrections to the inbox, and keeps them when the server refuses or does not answer", async () => {
  const pageData = buildPageData({ plan: DRAFT, token: "the-token" })
  const server = buildServerStandIn({
    inboxAnswers: [
      { error: 'The item is refused:\n- the plan has no leaf "4.2"' },
      "unreachable",
      "not-json",
      201,
    ],
  })
  const page = await openPage({ pageData, fetch: server.fetch })
  page.find('tr[data-leaf="4.2"] .leaf-pick').click()
  page.fill(
    page.find('textarea[data-correction="leaf:4.2"]'),
    "Split the header out.",
  )
  page.fill(
    page.find('textarea[data-correction="plan"]'),
    "One leaf per screen.",
  )
  page.fill(page.find('[data-setting="lineTarget"]'), "250", "change")
  const lines = [
    "Feuille 4.2 : Split the header out.",
    "Plan : One leaf per screen.",
    "Cible de lignes : 250",
  ]
  assert.deepEqual(
    [readBar(page), page.get("feedback-hand-over").textContent],
    [
      {
        count: "3 corrections à envoyer à l'orchestrateur",
        lines,
        note: null,
        textToPaste: null,
      },
      "Envoyer les corrections",
    ],
  )

  // Refused: the server's reason is shown, and the corrections stay.
  const handOver = page.get("feedback-hand-over")
  handOver.click()
  // A second click while the server answers sends nothing.
  handOver.click()
  await letThePageRead(page)
  assert.deepEqual(server.inboxRequests, [
    {
      address: "/api/plans/NC-1499/inbox",
      method: "POST",
      token: "the-token",
      contentType: "application/json",
      items: [
        {
          type: "plan-correction",
          leaf: "4.2",
          words: "Split the header out.",
        },
        { type: "plan-correction", words: "One leaf per screen." },
        { type: "plan-setting", setting: "lineTarget", value: 250 },
      ],
    },
  ])
  assert.deepEqual(readBar(page), {
    count: "3 corrections à envoyer à l'orchestrateur",
    lines,
    note: 'Le serveur a refusé l\'envoi : The item is refused:\n- the plan has no leaf "4.2"',
    textToPaste: null,
  })

  // Not reached, or answered by something else than the server: the text to paste in
  // the conversation is offered instead.
  const expectedText = `Corrections to the plan of NC-1499 (plan ${pageData.planHash.slice(0, 8)}):
- leaf 4.2: Split the header out.
- the plan: One leaf per screen.
- setting lineTarget: 250
Apply them to plan.json. My words go to developerDecisions unchanged; a leaf I corrected gets decidedBy "developer", and is named with --corrected when you render the plan again.`
  for (const requestCount of [2, 3]) {
    handOver.click()
    await letThePageRead(page)
    assert.equal(server.inboxRequests.length, requestCount)
    assert.deepEqual(readBar(page), {
      count: "3 corrections à envoyer à l'orchestrateur",
      lines,
      note: "Le serveur ne répond pas : colle ce texte dans la conversation.",
      textToPaste: expectedText,
    })
  }
  assert.deepEqual(page.copiedTexts, [expectedText, expectedText])

  // Kept: nothing is left to send, and the bar says what was sent.
  handOver.click()
  await letThePageRead(page)
  assert.deepEqual(readBar(page), {
    count:
      "Aucune correction : choisir une feuille pour la corriger, ou répondre à une question.",
    lines: [],
    note: "3 corrections envoyées : l'orchestrateur les applique au plan.",
    textToPaste: null,
  })
  assert.equal(
    page.window.localStorage.getItem(
      `pr-tree.corrections.NC-1499.${pageData.planHash}`,
    ),
    "[]",
  )
  // Sent but not applied: approving now would approve another plan.
  assert.deepEqual(
    [
      page.get("approve-button").hidden,
      page.get("approval-status").textContent,
    ],
    [
      true,
      "Tes corrections sont envoyées : l'approbation sera proposée une fois que l'orchestrateur les aura appliquées.",
    ],
  )
  // The next correction is about what follows: the note goes.
  page.fill(page.find('textarea[data-correction="plan"]'), "Fewer leaves.")
  assert.equal(readBar(page).note, null)
})

test("a page given by a server sends the approval with the sentence the developer agreed to, then waits for the orchestrator", async () => {
  const pageData = buildPageData({ plan: DRAFT, token: "the-token" })
  const server = buildServerStandIn({ inboxAnswers: ["unreachable", 201] })
  const page = await openPage({ pageData, fetch: server.fetch })
  assert.deepEqual(
    [
      page.get("approval-confirm").textContent,
      page.get("approval-hint").textContent,
    ],
    [
      "Approuver",
      "Ton approbation part à l'orchestrateur avec cette phrase, qui est ton autorisation.",
    ],
  )
  const approve = async () => {
    page.get("approve-button").click()
    page.get("approval-agreed").click()
    page.get("approval-confirm").click()
    await letThePageRead(page)
  }

  // The server does not answer: the approval to paste in the conversation is offered.
  await approve()
  assert.deepEqual(
    [readBar(page), page.get("approve-button").hidden],
    [
      {
        count:
          "Aucune correction : choisir une feuille pour la corriger, ou répondre à une question.",
        lines: [],
        note: "Le serveur ne répond pas : colle ce texte dans la conversation.",
        textToPaste: `I approve the plan of NC-1499 (plan ${pageData.planHash.slice(0, 8)}).
My authorization, in my own words: « ${AUTHORIZATION} »`,
      },
      false,
    ],
  )

  await approve()
  assert.deepEqual(server.inboxRequests.at(-1)?.items, [
    {
      type: "plan-approved",
      authorization: AUTHORIZATION,
      planHash: pageData.planHash,
    },
  ])
  assert.deepEqual(
    [
      readBar(page).note,
      page.get("approve-button").hidden,
      page.get("approval-status").textContent,
    ],
    [
      "Approbation envoyée.",
      true,
      "Ton approbation est envoyée : l'orchestrateur l'enregistre.",
    ],
  )
})

test("the approval of a change carries no authorization: sent as such to a server, and pasted as the approval of the change without one", async () => {
  const approvedPlan = buildPlan()
  const pageData = buildPageData({
    approvedPlan,
    plan: { ...approvedPlan, developerDecisions: ["The header comes later."] },
    token: "the-token",
  })
  const server = buildServerStandIn({ inboxAnswers: ["unreachable", 201] })
  const page = await openPage({ pageData, fetch: server.fetch })
  assert.equal(
    page.get("approval-hint").textContent,
    "Ton approbation du changement part à l'orchestrateur. Ton autorisation ne change pas.",
  )
  assert.equal(
    page.get("plan-change").textContent,
    "Modifié hors des feuilles : developerDecisions",
  )
  const approveChange = async () => {
    page.get("approve-button").click()
    page.get("approval-agreed").click()
    page.get("approval-confirm").click()
    await letThePageRead(page)
  }
  // The server does not answer: the text to paste approves the change, in the
  // developer's words, and names no authorization.
  await approveChange()
  assert.equal(
    readBar(page).textToPaste,
    `I approve the change of the plan of NC-1499 (plan ${pageData.planHash.slice(0, 8)}).
In my own words: « J'approuve ce changement du plan. L'autorisation que j'ai donnée reste telle quelle. »`,
  )
  await approveChange()
  assert.deepEqual(server.inboxRequests.at(-1)?.items, [
    { type: "plan-approved", planHash: pageData.planHash },
  ])
})

test("a page given by a server says when an approval waits in the inbox, and when the plan is no longer the one it shows", async () => {
  const pageData = buildPageData({ plan: DRAFT, token: "the-token" })
  const followedState = buildFollowedState()
  const stateOfPlanShown = {
    ...followedState,
    plan: { ...followedState.plan, hash: pageData.planHash, status: "draft" },
  }
  /** @param {import("../scripts/lib/computeState.mjs").State} state */
  const openPageThatReceives = async (state) => {
    const page = await openPage({
      pageData,
      fetch: buildServerStandIn({ inboxAnswers: [], states: [state] }).fetch,
    })
    await letThePageRead(page)
    return page
  }

  const upToDate = await openPageThatReceives(
    /** @type {any} */ (stateOfPlanShown),
  )
  assert.deepEqual(
    [
      upToDate.get("plan-outdated").hidden,
      upToDate.get("approve-button").hidden,
    ],
    [true, false],
  )

  // Sent from another page, or before this one was loaded again: an approval, or
  // corrections the orchestrator has not applied yet.
  for (const [waitingInInbox, status] of /** @type {[object, string][]} */ ([
    [
      { isApprovalWaiting: true },
      "Ton approbation est envoyée : l'orchestrateur l'enregistre.",
    ],
    [
      { isPlanChangeWaiting: true },
      "Tes corrections sont envoyées : l'approbation sera proposée une fois que l'orchestrateur les aura appliquées.",
    ],
  ])) {
    const sentElsewhere = await openPageThatReceives(
      /** @type {any} */ ({
        ...stateOfPlanShown,
        waitingInInbox: {
          ...stateOfPlanShown.waitingInInbox,
          ...waitingInInbox,
        },
      }),
    )
    assert.deepEqual(
      [
        sentElsewhere.get("approve-button").hidden,
        sentElsewhere.get("approval-status").textContent,
      ],
      [true, status],
    )
  }

  // The orchestrator applied a correction, or recorded the approval: the page shows
  // the earlier plan until it is loaded again.
  for (const planOfState of [
    { ...stateOfPlanShown.plan, hash: "another-hash" },
    { ...stateOfPlanShown.plan, status: "approved" },
  ]) {
    const outdated = await openPageThatReceives(
      /** @type {any} */ ({ ...stateOfPlanShown, plan: planOfState }),
    )
    assert.deepEqual(
      [
        outdated.get("plan-outdated").hidden,
        outdated
          .get("plan-outdated")
          .textContent?.replaceAll(/\s+/g, " ")
          .trim(),
        outdated.reloads.count,
      ],
      [
        false,
        "Le plan a changé depuis l'ouverture de cette page : elle montre l'ancien. Recharger la page",
        0,
      ],
    )
    outdated.get("plan-reload").click()
    assert.equal(outdated.reloads.count, 1)
  }
})

test("corrections written while the server answers are not sent, and stay in the bar once the others are kept", async () => {
  const pageData = buildPageData({ plan: DRAFT, token: "the-token" })
  const server = buildServerStandIn({ inboxAnswers: [201] })
  const page = await openPage({ pageData, fetch: server.fetch })
  page.fill(
    page.find('textarea[data-correction="plan"]'),
    "One leaf per screen.",
  )
  page.get("feedback-hand-over").click()
  // Before the server answers: the plan's words change, and a setting is added.
  page.fill(
    page.find('textarea[data-correction="plan"]'),
    "Two leaves per screen.",
  )
  page.fill(page.find('[data-setting="lineTarget"]'), "250", "change")
  await letThePageRead(page)
  assert.deepEqual(server.inboxRequests[0].items, [
    { type: "plan-correction", words: "One leaf per screen." },
  ])
  assert.deepEqual(readBar(page).lines, [
    "Plan : Two leaves per screen.",
    "Cible de lignes : 250",
  ])
})

test("an answer that is no refusal of the server is taken as no answer, and a state computed after the corrections were kept offers the approval again", async () => {
  const pageData = buildPageData({ plan: DRAFT, token: "the-token" })
  const followedState = buildFollowedState()
  const stateOfPlanShown = /** @type {any} */ ({
    ...followedState,
    plan: { ...followedState.plan, hash: pageData.planHash, status: "draft" },
  })
  const server = buildServerStandIn({
    // A proxy between the page and the server answers in its own words.
    inboxAnswers: [{ message: "Bad gateway" }, 201],
    states: [stateOfPlanShown],
  })
  const page = await openPage({ pageData, fetch: server.fetch })
  await letThePageRead(page)
  page.fill(page.find('textarea[data-correction="plan"]'), "Fewer leaves.")
  page.get("feedback-hand-over").click()
  await letThePageRead(page)
  assert.equal(
    readBar(page).note,
    "Le serveur ne répond pas : colle ce texte dans la conversation.",
  )

  page.get("feedback-hand-over").click()
  await letThePageRead(page)
  assert.equal(page.get("approve-button").hidden, true)
  // The orchestrator acted on the corrections and left the plan as it was.
  server.sendState({ ...stateOfPlanShown, generatedAt: KEPT_AT })
  await letThePageRead(page)
  assert.equal(page.get("approve-button").hidden, false)
})

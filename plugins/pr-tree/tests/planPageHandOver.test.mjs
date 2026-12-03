// @ts-check
// The Plan view in a page given by a server: the corrections and the approval go to the
// inbox of the plan, the bar says what became of them, and the page says when the plan
// is no longer the one it shows.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildFollowedState } from "./support/followPageFixtures.mjs"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { openPage } from "./support/pageDom.mjs"
import { DRAFT, textOf } from "./support/planPageFixtures.mjs"

const AUTHORIZATION =
  "Pour ce plan seulement, j'autorise les agents à commiter, pousser et ouvrir des PR brouillon pour ses feuilles. Rien d'autre : pas de merge, pas de modification de Jira, pas de commentaire Figma."

/**
 * A stand-in for the server. Its stream of events gives the states it was told to give,
 * then stays open and silent.
 * @param {object} input
 * @param {(number | { error: string } | "unreachable" | "not-json")[]} input.inboxAnswers
 *   per request to the inbox: the status of an answer that keeps the items, the
 *   server's refusal, a server that cannot be reached, or an answer that is not the
 *   server's own
 * @param {import("../scripts/lib/computeState.mjs").State[]} [input.states]
 */
function buildServerStandIn({ inboxAnswers, states = [] }) {
  /** @type {{ address: string, method: string, token: string, contentType: string, items: unknown }[]} */
  const inboxRequests = []
  /** @type {typeof fetch} */
  const fetchOfPage = async (address, options) => {
    if (String(address).endsWith("/events")) {
      const encoder = new TextEncoder()
      return new Response(
        new ReadableStream({
          start(controller) {
            for (const state of states)
              controller.enqueue(
                encoder.encode(
                  `event: state\ndata: ${JSON.stringify(state)}\n\n`,
                ),
              )
          },
        }),
      )
    }
    const headers = /** @type {Record<string, string>} */ (options?.headers)
    inboxRequests.push({
      address: String(address),
      method: String(options?.method),
      token: headers["X-Pr-Tree-Token"],
      contentType: headers["Content-Type"],
      items: JSON.parse(String(options?.body)),
    })
    const answer = inboxAnswers.shift()
    if (answer === "unreachable" || answer === undefined)
      throw new TypeError("fetch failed")
    if (answer === "not-json") return new Response("<html>", { status: 502 })
    return typeof answer === "number"
      ? Response.json({ ids: [] }, { status: answer })
      : Response.json(answer, { status: 409 })
  }
  return { inboxRequests, fetch: fetchOfPage }
}

/** @param {import("./support/pageDom.mjs").OpenedPage} page */
const letThePageRead = async (page) => {
  for (let turn = 0; turn < 20; turn += 1) await page.settle()
}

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
  page.fill(page.find('[data-setting="agentsPerWave"]'), "3", "change")
  const lines = [
    "Feuille 4.2 : Split the header out.",
    "Plan : One leaf per screen.",
    "Agents par vague : 3",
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
        { type: "plan-setting", setting: "agentsPerWave", value: 3 },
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
- setting agentsPerWave: 3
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

  // The approval was sent from another page, or before this one was loaded again.
  const approvalSent = await openPageThatReceives(
    /** @type {any} */ ({
      ...stateOfPlanShown,
      orchestratorQueue: [
        {
          type: "approve-plan",
          leaf: null,
          reason: "the developer approved the plan",
          action: "pr-tree plan approve NC-1499 --inbox an-item",
        },
      ],
    }),
  )
  assert.deepEqual(
    [
      approvalSent.get("approve-button").hidden,
      approvalSent.get("approval-status").textContent,
    ],
    [true, "Ton approbation est envoyée : l'orchestrateur l'enregistre."],
  )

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

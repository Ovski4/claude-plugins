// @ts-check
// The Follow view drawn in a document: the tabs, the summary, what waits for the
// developer, and the banner of a GitHub that could not be read.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildFollowedState,
  buildFollowPageData,
} from "./support/followPageFixtures.mjs"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { openPage, readTexts } from "./support/pageDom.mjs"
import { buildPlan } from "./support/planFixtures.mjs"

// The times the page writes are read in the reader's own zone: the tests' is fixed.
process.env.TZ = "UTC"

test("the page opens on the plan while it is a draft and on its follow-up once approved; the tabs and the address pick the view", async () => {
  const draft = await openPage({
    pageData: buildPageData({ plan: buildPlan({ approval: undefined }) }),
  })
  assert.deepEqual(
    [draft.get("plan-view").hidden, draft.get("follow-view").hidden],
    [false, true],
  )
  assert.deepEqual(
    [
      draft.get("tab-plan").getAttribute("aria-selected"),
      draft.get("tab-follow").getAttribute("aria-selected"),
      draft.get("tab-follow").textContent,
    ],
    ["true", "false", "Suivi"],
  )
  draft.get("tab-follow").click()
  assert.deepEqual(
    [
      draft.get("plan-view").hidden,
      draft.get("follow-view").hidden,
      location.hash,
    ],
    [true, false, "#follow"],
  )
  // Tab reaches the selected tab only; the arrows go from one tab to the other.
  assert.deepEqual(
    [draft.get("tab-plan").tabIndex, draft.get("tab-follow").tabIndex],
    [-1, 0],
  )
  /**
   * @param {string} tabId
   * @param {string} key
   */
  const pressOnTab = (tabId, key) =>
    draft
      .get(tabId)
      .dispatchEvent(new draft.window.KeyboardEvent("keydown", { key }))
  pressOnTab("tab-follow", "ArrowLeft")
  pressOnTab("tab-plan", "Enter")
  assert.deepEqual(
    [draft.get("plan-view").hidden, draft.document.activeElement?.id],
    [false, "tab-plan"],
  )
  pressOnTab("tab-plan", "ArrowRight")
  assert.equal(draft.get("follow-view").hidden, false)
  // The browser's "back".
  draft.goToAddressHash("#plan")
  assert.equal(draft.get("plan-view").hidden, false)
  draft.goToAddressHash("")
  assert.equal(draft.get("plan-view").hidden, false)

  const approved = await openPage({ pageData: buildFollowPageData() })
  assert.equal(approved.get("follow-view").hidden, false)
  const onItsPlan = await openPage({
    pageData: buildFollowPageData(),
    addressHash: "#plan",
  })
  assert.equal(onItsPlan.get("plan-view").hidden, false)
})

test("a page written as a file says it is not live, sums the plan up and lists what waits for the developer", async () => {
  const page = await openPage({ pageData: buildFollowPageData() })
  assert.deepEqual(
    [page.get("live-pill").className, page.get("live-text").textContent],
    ["live-pill snapshot", "Instantané · relevé le 27/11/2026 09:00:00"],
  )
  assert.equal(
    page.get("follow-summary").textContent,
    "1 agent au travail sur 2 · PR mergées : 0 sur 3 · 5 écarts avec le plan",
  )
  assert.equal(page.get("follow-banner").hidden, true)
  assert.equal(page.document.title, "(2) Arbre des PRs — NC-1499")
  assert.equal(page.get("queue-title").textContent, "À toi (2)")
  assert.equal(page.get("queue-empty").hidden, true)
  assert.deepEqual(
    page
      .findAll(".queue-item")
      .map((card) =>
        readTexts(/** @type {HTMLElement[]} */ ([...card.children])),
      ),
    [
      [
        "Merger",
        "2 · Seed serial selection",
        "#2102 · 129 lignes",
        "bloque 1 feuille",
      ],
      [
        "Relire",
        "3 · History leftovers",
        "#2103 · 129 lignes · rapide",
        "bloque 1 feuille",
      ],
    ],
  )
  // A card picks its node in the tree and brings its panel into view.
  page.findAll(".queue-item")[1].click()
  assert.equal(
    page.find("#follow-panel h2").textContent,
    "3 · History leftovers",
  )
  assert.deepEqual(page.scrolledIntoView, [page.get("follow-panel")])
  // A second click on the card shows the same panel again, and does not let go of it.
  page.findAll(".queue-item")[1].click()
  assert.equal(
    page.find("#follow-panel h2").textContent,
    "3 · History leftovers",
  )
  assert.deepEqual(readTexts(page.findAll("#follow-legend li")), [
    "✓fait",
    "•en cours",
    "en attente",
    "→à toi",
    "↻annulé, à relancer",
    "!en échec",
    "–sans objet",
    "✓rond : attesté par un modèle, et non observé par un script",
  ])
})

test("a GitHub that could not be read is said under the header, with what was read before and the next try", async () => {
  const readBefore = {
    readAt: "2026-11-27T08:55:00.000Z",
    error: "gh: HTTP 502: Bad Gateway",
    retryAt: "2026-11-27T09:01:00.000Z",
  }
  const page = await openPage({
    pageData: buildFollowPageData({
      state: buildFollowedState({ githubHealth: readBefore }),
    }),
  })
  assert.deepEqual(
    [page.get("follow-banner").hidden, page.get("follow-banner").textContent],
    [
      false,
      "GitHub n'a pas pu être lu (gh: HTTP 502: Bad Gateway). Ce qui est montré des PR a été lu le 27/11/2026 08:55:00 ; nouvel essai le 27/11/2026 09:01:00.",
    ],
  )
  const neverRead = await openPage({
    projectLanguage: "en",
    pageData: buildFollowPageData({
      state: buildFollowedState({
        githubHealth: { ...readBefore, readAt: null },
      }),
    }),
  })
  assert.equal(
    neverRead.get("follow-banner").textContent,
    "GitHub could not be read (gh: HTTP 502: Bad Gateway): nothing is known of the PRs. Next try 11/27/26, 9:01:00 AM.",
  )
})

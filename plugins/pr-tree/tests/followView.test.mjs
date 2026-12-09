// @ts-check
// The Follow view drawn in a document: the tabs, the summary, what waits for the
// developer, and the banner of a GitHub that could not be read.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildFollowedState,
  buildFollowPageData,
} from "./support/followPageFixtures.mjs"
import { buildCheckRun, buildPrFacts } from "./support/githubFixtures.mjs"
import { NC_1435_SETUP_RUN } from "./support/leafFactsFixtures.mjs"
import { buildInboxItem } from "./support/inboxFixtures.mjs"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { openPage, readTexts } from "./support/pageDom.mjs"
import { buildPlan } from "./support/planFixtures.mjs"
import {
  buildFactsOfReportedLeaf,
  FEATURE_BRANCH,
  LEAF_2_BRANCH,
  MARKED_READY,
} from "./support/stackedStory.mjs"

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

test("under what waits for the developer, each other open pull request is tagged with what it waits for, and the count leaves it out", async () => {
  const factsOfLeaf2 = buildFactsOfReportedLeaf("2")
  const page = await openPage({
    pageData: buildFollowPageData({
      state: buildFollowedState({
        factsOfLeaves: {
          2: {
            ...factsOfLeaf2,
            launches: [
              ...factsOfLeaf2.launches,
              {
                ...factsOfLeaf2.launches[0],
                kind: "follow-up",
                at: "2026-11-27T08:50:00.000Z",
              },
            ],
          },
          3: buildFactsOfReportedLeaf("3", {}, { check: null }),
          4: buildFactsOfReportedLeaf("4", {}, { check: null }),
        },
        factsOfFeatureBranches: {
          [FEATURE_BRANCH]: {
            isPushed: true,
            pr: buildPrFacts({ number: 2140, base: "main" }),
          },
        },
        inboxItems: [
          buildInboxItem("changes-requested", { leaf: "4", words: "Faster." }),
        ],
        reviewCommentsToHandle: [
          {
            leaf: "3",
            pr: 2103,
            threadUrl:
              "https://github.com/example-org/navixis/pull/2103#discussion_r1",
            file: "services/frontend/src/dayTimeline.tsx",
            line: 42,
            comment: {
              id: "PRRC_1",
              url: "https://github.com/example-org/navixis/pull/2103#discussion_r1",
              author: "dev-account",
              writtenAt: "2026-11-27T08:56:00Z",
              text: "Rename it.",
            },
            earlierComments: [],
          },
        ],
      }),
    }),
  })
  assert.equal(page.document.title, "Arbre des PRs — NC-1499")
  assert.equal(page.get("queue-title").textContent, "À toi (0)")
  assert.deepEqual(
    [page.get("queue-empty").hidden, page.get("queue-empty").textContent],
    [false, "Rien ne t'attend. 1 agent travaille."],
  )
  assert.deepEqual(page.findAll(".queue-item"), [])
  const readPullRequestsWaitingOnOthers = (/** @type {typeof page} */ opened) =>
    opened
      .findAll("#queue-waiting-on-others .pull-request-waiting")
      .map((card) => [
        card.getAttribute("data-waits-for"),
        ...readTexts(/** @type {HTMLElement[]} */ ([...card.children])),
      ])
  assert.deepEqual(readPullRequestsWaitingOnOthers(page), [
    [
      "agent-at-work",
      "Agent au travail",
      "2 · Seed serial selection",
      "#2102 · un agent y travaille depuis le 27/11/2026 08:50:00",
    ],
    [
      "review-comment-answer",
      "Commentaire en attente",
      "3 · History leftovers",
      "#2103 · ton commentaire de revue attend une réponse depuis le 27/11/2026 08:56:00",
    ],
    [
      "follow-up-launch",
      "Changements demandés",
      "4 · Seed report",
      "#2104 · les changements que tu as demandés attendent le lancement d'un agent depuis le 27/11/2026 08:45:00",
    ],
    [
      "leaf-merge",
      "Attend un merge",
      "feature/NC-1499",
      "#2140 · attend le merge de 2, 3, 4",
    ],
  ])
  // Such a card picks its node in the tree, as a card of the queue does.
  page.findAll(".pull-request-waiting")[1].click()
  assert.equal(
    page.find("#follow-panel h2").textContent,
    "3 · History leftovers",
  )

  // A pull request ready to merge on which the developer asked for changes waits for
  // them to be made; a reviewed one waits for the merge of a leaf it needs.
  const inEnglish = await openPage({
    projectLanguage: "en",
    pageData: buildFollowPageData({
      state: buildFollowedState({
        factsOfLeaves: {
          2: buildFactsOfReportedLeaf("2", MARKED_READY),
          3: {
            ...buildFactsOfReportedLeaf("3", {}, { check: null }),
            pr: buildPrFacts(
              { number: 2103, base: LEAF_2_BRANCH },
              "2026-11-27T08:28:00Z",
            ),
          },
          4: buildFactsOfReportedLeaf("4", MARKED_READY),
        },
        inboxItems: [
          buildInboxItem("changes-requested", { leaf: "2", words: "Faster." }),
        ],
      }),
    }),
  })
  assert.equal(inEnglish.get("queue-title").textContent, "Yours (0)")
  assert.deepEqual(inEnglish.findAll(".queue-item"), [])
  assert.deepEqual(readPullRequestsWaitingOnOthers(inEnglish), [
    [
      "follow-up-launch",
      "Changes requested",
      "2 · Seed serial selection",
      "#2102 · the changes you asked for wait for an agent to be launched since 11/27/26, 8:45:00 AM",
    ],
    [
      "orchestrator-check",
      "Check waiting",
      "3 · History leftovers",
      "#2103 · its last commits wait for the orchestrator's check since 11/27/26, 8:28:00 AM",
    ],
    [
      "leaf-merge",
      "Waits for a merge",
      "4 · Seed report",
      "#2104 · waits for 3 to be merged",
    ],
  ])
})

test("a card to merge lists the steps not done; a reviewed pull request whose CI failed is a card that says it cannot be merged as it is; one whose CI runs is greyed", async () => {
  const page = await openPage({
    pageData: buildFollowPageData({
      state: buildFollowedState({
        factsOfLeaves: {
          2: buildFactsOfReportedLeaf(
            "2",
            { ...MARKED_READY, checks: null },
            { runs: [NC_1435_SETUP_RUN] },
          ),
          3: {
            ...buildFactsOfReportedLeaf("3"),
            pr: buildPrFacts(
              {
                ...MARKED_READY,
                number: 2103,
                base: LEAF_2_BRANCH,
                checks: [buildCheckRun("e2e", "")],
              },
              "2026-11-27T09:50:00Z",
            ),
          },
          4: buildFactsOfReportedLeaf("4", {
            ...MARKED_READY,
            checks: [buildCheckRun("e2e", "FAILURE")],
          }),
        },
      }),
    }),
  })
  assert.equal(page.get("queue-title").textContent, "À toi (2)")
  assert.deepEqual(
    page
      .findAll(".queue-item")
      .map((card) =>
        readTexts(/** @type {HTMLElement[]} */ ([...card.children])),
      ),
    [
      [
        "CI en échec",
        "4 · Seed report",
        "#2104 · 129 lignes",
        "sa CI a échoué sur son dernier commit : elle ne peut pas être mergée telle quelle, demande des changements",
      ],
      [
        "Merger",
        "2 · Seed serial selection",
        "#2102 · 129 lignes",
        "étapes non faites : Code et tests, Vérifications, CI de la PR",
        "bloque 1 feuille",
      ],
    ],
  )
  assert.deepEqual(
    page
      .findAll("#queue-waiting-on-others .pull-request-waiting")
      .map((card) =>
        readTexts(/** @type {HTMLElement[]} */ ([...card.children])),
      ),
    [
      [
        "CI en cours",
        "3 · History leftovers",
        "#2103 · sa CI tourne depuis le 27/11/2026 09:50:00",
      ],
    ],
  )
  // Its panel opens the pull request on its failed CI and points at the request for
  // changes; the tree tells it among what waits for the developer.
  page.find('[data-queue="ci-failed"]').click()
  const panel = page.get("follow-panel")
  assert.deepEqual(
    [
      panel.querySelector(".node-status")?.textContent,
      panel.querySelector(".developers-move")?.textContent,
      panel.querySelector(".developers-move + p")?.textContent,
      Boolean(panel.querySelector(".changes-request")),
    ],
    [
      "Relue · CI en échec",
      "Ouvrir #2104 pour voir sa CI en échec",
      "Elle ne peut pas être mergée telle quelle : demande des changements ci-dessous pour qu'un agent corrige sa CI.",
      true,
    ],
  )
  page.find('#follow-filters label[data-filter="waiting"] input').click()
  assert.deepEqual(
    page
      .findAll("tr[data-followed-leaf]")
      .map((row) => [
        row.getAttribute("data-followed-leaf"),
        row.classList.contains("faded"),
      ]),
    [
      ["2", false],
      ["3", true],
      ["4", false],
    ],
  )
})

test("an open pull request no reason tells is tagged with the status of its leaf or of its feature branch; everything is said merged once none is left open", async () => {
  /**
   * @param {Parameters<typeof buildFactsOfReportedLeaf>[1]} pullRequestOfLeaf4
   * @param {Parameters<typeof buildPrFacts>[0]} changesOfFeatureBranchPullRequest
   * @returns {Promise<{ sentenceOfEmptyQueue: string | null, pullRequestsWaitingOnOthers: (string | null)[][] }>}
   */
  const readSectionYours = async (
    pullRequestOfLeaf4,
    changesOfFeatureBranchPullRequest,
  ) => {
    const page = await openPage({
      projectLanguage: "en",
      pageData: buildFollowPageData({
        state: buildFollowedState({
          factsOfLeaves: {
            2: buildFactsOfReportedLeaf("2", { state: "MERGED" }),
            3: buildFactsOfReportedLeaf("3", { state: "MERGED" }),
            4: buildFactsOfReportedLeaf("4", pullRequestOfLeaf4),
          },
          factsOfFeatureBranches: {
            [FEATURE_BRANCH]: {
              isPushed: true,
              pr: buildPrFacts({
                number: 2140,
                base: "main",
                ...changesOfFeatureBranchPullRequest,
              }),
            },
          },
        }),
      }),
    })
    return {
      sentenceOfEmptyQueue: page.get("queue-empty").hidden
        ? null
        : page.get("queue-empty").textContent,
      pullRequestsWaitingOnOthers: page
        .findAll("#queue-waiting-on-others .pull-request-waiting")
        .map((card) =>
          readTexts(/** @type {HTMLElement[]} */ ([...card.children])),
        ),
    }
  }
  // Reviewed, and it targets the main branch instead of the feature branch.
  assert.deepEqual(
    await readSectionYours({ ...MARKED_READY, base: "main" }, { checks: [] }),
    {
      sentenceOfEmptyQueue: "Nothing waits for you.",
      pullRequestsWaitingOnOthers: [
        ["Failed: Draft PR and self-review", "4 · Seed report", "#2104"],
        [
          "Waits for a merge",
          "feature/NC-1499",
          "#2140 · waits for 4 to be merged",
        ],
      ],
    },
  )
  // Every leaf merged, and the pull request of the feature branch, still open, has no
  // check yet: not everything is merged.
  assert.deepEqual(
    await readSectionYours({ state: "MERGED" }, { checks: null }),
    {
      sentenceOfEmptyQueue: "Nothing waits for you.",
      pullRequestsWaitingOnOthers: [["Waiting", "feature/NC-1499", "#2140"]],
    },
  )
  assert.deepEqual(
    await readSectionYours({ state: "MERGED" }, { state: "MERGED" }),
    {
      sentenceOfEmptyQueue: "Everything is merged.",
      pullRequestsWaitingOnOthers: [],
    },
  )
})

// @ts-check
// The panel of the node picked in the Follow view's tree, drawn in a document: a leaf's
// or a feature branch's.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildPrFacts } from "./support/githubFixtures.mjs"
import {
  buildFollowedState,
  buildFollowPageData,
} from "./support/followPageFixtures.mjs"
import { openPage, readTexts } from "./support/pageDom.mjs"
import {
  buildFactsOfReportedLeaf,
  FEATURE_BRANCH,
} from "./support/stackedStory.mjs"

// The times the page writes are read in the reader's own zone: the tests' is fixed.
process.env.TZ = "UTC"

test("the panel of a leaf gives its facts, the developer's move, each step with its proof, and its drift", async () => {
  const page = await openPage({ pageData: buildFollowPageData() })
  page.find('tr[data-followed-leaf="3"] .node-pick').click()
  const panel = page.get("follow-panel")
  assert.deepEqual(
    [
      panel.querySelector("h2")?.textContent,
      panel.querySelector(".node-status")?.textContent,
      panel.querySelector(".developers-move")?.textContent,
      panel.querySelector(".developers-move")?.getAttribute("href"),
      panel.querySelector(".developers-move + p")?.textContent,
    ],
    [
      "3 · History leftovers",
      "À relire",
      "Ouvrir #2103 sur GitHub",
      "https://github.com/example-org/navixis/pull/2103",
      "Marque-la « prête » quand tu es satisfait : c'est ce qui la compte comme relue.",
    ],
  )
  assert.deepEqual(
    readTexts(
      /** @type {HTMLElement[]} */ ([...panel.querySelectorAll("dl > *")]),
    ),
    [
      "Ticket",
      "NC-1435",
      "PR",
      "#2103 (brouillon)",
      "Branche",
      "NC-1435-history-leftovers → NC-1434-seed-serial-selection",
      "Worktree",
      "/home/dev/navixis/.claude/worktrees/NC-1394-1435",
      "Dépend de",
      "2 (là)",
      "Lancement",
      "agent lancé le 27/11/2026 08:02:11, rapport reçu",
    ],
  )
  assert.deepEqual(
    readTexts(/** @type {HTMLElement[]} */ ([...panel.querySelectorAll("h3")])),
    ["Étapes de l'agent", "Après l'agent", "Écarts avec le plan"],
  )
  assert.deepEqual(
    /** @type {HTMLElement[]} */ ([...panel.querySelectorAll("li[data-step]")])
      .filter((line) =>
        ["captures-before", "review", "ci"].includes(
          String(line.getAttribute("data-step")),
        ),
      )
      .map((line) =>
        readTexts(/** @type {HTMLElement[]} */ ([...line.children])),
      ),
    [
      ["–", "Captures « avant »", "sans objet"],
      [
        "✓",
        "Revue de code",
        "fait",
        "Preuve par fichier, attesté par l'agent · constats retenus : 2, un commit chacun · écartés : 2 · laissés en question : 1 · commits recoupés",
      ],
      [
        "•",
        "CI de la PR",
        "en cours",
        "Preuve par GitHub · en cours : e2e · réussis : 1, sautés : 0",
      ],
    ],
  )
  assert.deepEqual(
    readTexts(
      /** @type {HTMLElement[]} */ ([
        ...panel.querySelectorAll(".drift-list li"),
      ]),
    ),
    [
      "129 lignes, au-dessus de la cible de 120 et sous la limite de 400 · l'agent n'a pas donné de raison",
    ],
  )

  // A leaf to merge; a leaf at work, without a pull request.
  page.find('tr[data-followed-leaf="2"] .node-pick').click()
  assert.deepEqual(
    [
      panel.querySelector(".developers-move")?.textContent,
      panel.querySelector(".developers-move + p"),
      panel.querySelector("dd a")?.textContent,
    ],
    ["Ouvrir #2102 pour la merger", null, "#2102 (prête)"],
  )
  page.find('tr[data-followed-leaf="4"] .node-pick').click()
  assert.equal(panel.querySelector(".developers-move"), null)
  assert.deepEqual(
    readTexts(
      /** @type {HTMLElement[]} */ ([...panel.querySelectorAll("dd")]),
    ).filter((_, position) => [1, 4, 5].includes(position)),
    [
      "pas encore de PR",
      "3 (pas encore)",
      "agent au travail depuis le 27/11/2026 08:02:11, emplacement 0",
    ],
  )
})

test("the panel of a leaf the developer gave up shows why, and asks them nothing", async () => {
  const page = await openPage({
    pageData: buildFollowPageData({
      state: buildFollowedState({
        leafCancellations: [
          {
            leaf: "3",
            reason: "Covered by another story.",
            at: "2026-11-27T08:00:00.000Z",
          },
        ],
      }),
    }),
  })
  page.find('tr[data-followed-leaf="3"] .node-pick').click()
  const panel = page.get("follow-panel")
  assert.deepEqual(
    [
      panel.querySelector(".node-status + p")?.textContent,
      panel.querySelector(".developers-move"),
    ],
    ["Annulée, selon tes mots : « Covered by another story. »", null],
  )
})

test("the panel of a feature branch gives its pull request, its steps and the leaves it waits for", async () => {
  const page = await openPage({ pageData: buildFollowPageData() })
  page.find("tr[data-integration] .node-pick").click()
  const panel = page.get("follow-panel")
  assert.deepEqual(
    readTexts(/** @type {HTMLElement[]} */ ([...panel.children])).slice(0, 4),
    [
      "feature/NC-1499 → main",
      "En attente",
      "PRpas encore de PR",
      "Attend les feuilles : 2, 3, 4",
    ],
  )
  assert.deepEqual(
    readTexts(
      /** @type {HTMLElement[]} */ ([
        ...panel.querySelectorAll("li[data-step]"),
      ]),
    ),
    [
      "✓Branche de fonctionnalité pousséefaitPreuve par git",
      "Ses feuilles sont mergéesen attentePreuve par GitHub · 0 / 3",
      "PR vers la branche principaleen attentePreuve par GitHub",
      "CI de la PRen attentePreuve par GitHub",
      "Mergéeen attentePreuve par GitHub",
    ],
  )

  // Once its leaves are merged and its checks passed, it is the developer's to merge.
  const merged = /** @type {const} */ ({
    state: "MERGED",
    base: FEATURE_BRANCH,
  })
  const toMerge = await openPage({
    pageData: buildFollowPageData({
      state: buildFollowedState({
        factsOfLeaves: {
          2: buildFactsOfReportedLeaf("2", merged),
          3: buildFactsOfReportedLeaf("3", merged),
          4: buildFactsOfReportedLeaf("4", merged),
        },
        factsOfFeatureBranches: {
          [FEATURE_BRANCH]: {
            isPushed: true,
            pr: buildPrFacts({ number: 2140, base: "main", isDraft: false }),
          },
        },
      }),
    }),
  })
  assert.deepEqual(readTexts(toMerge.findAll(".queue-item > *")), [
    "Merger",
    "feature/NC-1499",
    "#2140",
  ])
  toMerge.find(".queue-item").click()
  assert.deepEqual(
    [
      toMerge.find("#follow-panel .developers-move").textContent,
      toMerge.find("#follow-panel .node-status").textContent,
      toMerge.findAll("#follow-panel p").length,
    ],
    ["Ouvrir #2140 pour la merger", "Prête à merger", 6],
  )
  assert.equal(
    toMerge.get("follow-summary").textContent,
    "0 agent au travail sur 2 · PR mergées : 3 sur 3 · 5 écarts avec le plan",
  )
})

test("the panel of a leaf links to its row of the plan, which the Plan view then shows picked", async () => {
  const page = await openPage({ pageData: buildFollowPageData() })
  page.find('tr[data-followed-leaf="3"] .node-pick').click()
  assert.equal(page.get("plan-view").hidden, true)
  assert.equal(page.find(".show-in-plan").textContent, "Voir dans le plan")
  page.find(".show-in-plan").click()
  assert.equal(page.get("plan-view").hidden, false)
  assert.equal(page.get("follow-view").hidden, true)
  assert.equal(
    page.find('tr[data-leaf="3"] .leaf-pick').getAttribute("aria-current"),
    "true",
  )
})

test("a leaf added to the plan since the page was drawn has no link to the plan", async () => {
  const pageData = buildFollowPageData()
  const page = await openPage({
    pageData: {
      ...pageData,
      leaves: pageData.leaves.filter((leaf) => leaf.id !== "3"),
    },
  })
  page.find('tr[data-followed-leaf="3"] .node-pick').click()
  assert.equal(page.findAll(".show-in-plan").length, 0)
})

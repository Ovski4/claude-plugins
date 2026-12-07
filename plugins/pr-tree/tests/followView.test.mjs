// @ts-check
// The Follow view drawn in a document: the tabs, what waits for the developer, the tree
// and the panel of the picked node.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildPrFacts } from "./support/githubFixtures.mjs"
import {
  buildFollowedState,
  buildFollowPageData,
} from "./support/followPageFixtures.mjs"
import { computeStateOfPlan } from "./support/leafFactsFixtures.mjs"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { openPage } from "./support/pageDom.mjs"
import { buildPlan } from "./support/planFixtures.mjs"
import {
  buildFactsOfReportedLeaf,
  FEATURE_BRANCH,
} from "./support/stackedStory.mjs"

// The times the page writes are read in the reader's own zone: the tests' is fixed.
process.env.TZ = "UTC"

/** @param {HTMLElement[]} elements */
const readTexts = (elements) => elements.map((element) => element.textContent)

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

test("the tree lists the leaves under their branch, each with its pull request, size, marks and status, then the branch's own pull request", async () => {
  const page = await openPage({ pageData: buildFollowPageData() })
  assert.deepEqual(readTexts(page.findAll("#follow-tree thead th")), [
    "Feuille",
    "PR",
    "Lignes",
    "Étapes",
    "État",
  ])
  assert.equal(
    page.find("#follow-tree .target-branch").textContent,
    "feature/NC-1499ticket NC-1499",
  )
  assert.deepEqual(
    page
      .findAll("#follow-tree tbody tr:not(.target-branch)")
      .map((row) => [
        ...readTexts(/** @type {HTMLElement[]} */ ([...row.children])).filter(
          (_, column) => column !== 3,
        ),
        [...row.querySelectorAll(".step-group")]
          .map((group) => group.textContent)
          .join(" "),
      ]),
    [
      [
        "2 · Seed serial selection2 écarts",
        "#2102",
        "129",
        "Prête à merger",
        "✓–✓✓–✓✓✓–✓ ✓✓✓→",
      ],
      [
        "3 · History leftoversempilée sur 21 écart",
        "#2103",
        "129",
        "À relire",
        "✓–✓✓–✓✓✓–✓ •✓→",
      ],
      [
        "4 · Seed report2 écarts",
        "—",
        "129",
        "En cours : PR brouillon et auto-relecture",
        "✓–✓✓–✓✓•– ",
      ],
      ["feature/NC-1499 → main", "—", "—", "En attente", "✓"],
    ],
  )
  const leaf3 = page.find('tr[data-followed-leaf="3"]')
  assert.deepEqual(
    [
      leaf3.querySelector("a")?.getAttribute("href"),
      leaf3.querySelector(".size")?.className,
      leaf3.querySelector(".size")?.getAttribute("title"),
      leaf3.querySelector(".node-status")?.className,
      leaf3.querySelector(".step-mark")?.getAttribute("title"),
      leaf3.querySelector(".step-mark")?.getAttribute("role"),
      leaf3.querySelector(".step-mark")?.getAttribute("aria-label"),
      leaf3.querySelectorAll(".step-mark.attested").length,
    ],
    [
      "https://github.com/example-org/navixis/pull/2103",
      "size over-target",
      "lignes pondérées · 176 brutes, dont 95 à 0,5",
      "node-status to-review",
      "Préparation du worktree : fait",
      "img",
      "Préparation du worktree : fait",
      4,
    ],
  )

  // A leaf never launched shows its estimate; a leaf to the main branch has no ticket row.
  const plan = buildPlan({ leaves: [buildPlan().leaves[0]] })
  const notLaunched = await openPage({
    projectLanguage: "en",
    pageData: buildPageData({
      plan: plan,
      state: computeStateOfPlan({
        plan: plan,
        factsOfLeaves: {
          4.1: buildFactsOfReportedLeaf("2", null, {
            launches: [],
            git: null,
            report: null,
            runs: [],
            findings: { simplify: null, review: null },
          }),
        },
      }),
    }),
  })
  assert.deepEqual(
    readTexts(notLaunched.findAll("#follow-tree tbody tr > *")).slice(0, 4),
    ["mainmain branch", "4.1 · Planning types", "—", "≈ 60"],
  )
  assert.equal(notLaunched.find(".node-status").textContent, "Ready to launch")
  // Its panel has neither a branch nor a worktree to name, and no drift.
  notLaunched.find(".node-pick").click()
  assert.deepEqual(
    readTexts(notLaunched.findAll("#follow-panel dl > *, #follow-panel h3")),
    [
      "Ticket",
      "NC-1520",
      "PR",
      "no PR yet",
      "Launch",
      "not launched",
      "Steps of the agent",
      "After the agent",
    ],
  )
  assert.equal(
    notLaunched.get("queue-empty").textContent,
    "Nothing waits for you.",
  )

  // A branch this clone lacks is measured by what its PR adds, and the cell says so.
  const measuredOnGithub = await openPage({
    projectLanguage: "en",
    pageData: buildPageData({
      plan: plan,
      state: computeStateOfPlan({
        plan: plan,
        factsOfLeaves: {
          4.1: buildFactsOfReportedLeaf(
            "2",
            { additions: 9 },
            {
              git: null,
            },
          ),
        },
      }),
    }),
  })
  const sizeCell = measuredOnGithub.findAll("#follow-tree tbody tr > td")[2]
  assert.deepEqual(
    [sizeCell.textContent, sizeCell.getAttribute("title")],
    [
      "9",
      "Lines the PR adds according to GitHub, excluded files included and counted 1: the branch has no commit of its own in this clone",
    ],
  )
})

test("a row is picked by a click and let go by a second one or by Escape; the arrows move from row to row", async () => {
  const page = await openPage({ pageData: buildFollowPageData() })
  assert.equal(
    page.get("follow-panel").textContent,
    "Clique sur une feuille de l'arbre pour voir ses étapes.",
  )
  const findPickButtons = () => page.findAll("#follow-tree .node-pick")
  findPickButtons()[0].click()
  assert.deepEqual(
    findPickButtons().map((button) => button.getAttribute("aria-pressed")),
    ["true", "false", "false", "false"],
  )
  findPickButtons()[0].click()
  assert.equal(findPickButtons()[0].getAttribute("aria-pressed"), "false")
  findPickButtons()[1].click()
  page.press("Escape")
  assert.equal(findPickButtons()[1].getAttribute("aria-pressed"), "false")
  // A click elsewhere on the row picks it too; a click on its PR link does not.
  const findSecondRow = () => {
    const row = /** @type {HTMLElement} */ (findPickButtons()[1].closest("tr"))
    return {
      marks: /** @type {HTMLElement} */ (row.querySelector(".step-marks")),
      link: /** @type {HTMLElement} */ (row.querySelector("a")),
    }
  }
  findSecondRow().marks.click()
  assert.equal(findPickButtons()[1].getAttribute("aria-pressed"), "true")
  page.press("Escape")
  findSecondRow().link.click()
  assert.equal(findPickButtons()[1].getAttribute("aria-pressed"), "false")

  /** @param {string} key */
  const pressInTree = (key) =>
    page.document.activeElement?.dispatchEvent(
      new page.window.KeyboardEvent("keydown", { key, bubbles: true }),
    )
  findPickButtons()[0].focus()
  pressInTree("ArrowDown")
  pressInTree("ArrowDown")
  assert.equal(page.document.activeElement, findPickButtons()[2])
  pressInTree("ArrowUp")
  assert.equal(page.document.activeElement, findPickButtons()[1])
  pressInTree("Enter")
  assert.equal(page.document.activeElement, findPickButtons()[1])
  // The row the keyboard is on is drawn again when it is picked: the keyboard stays there.
  findPickButtons()[1].click()
  assert.equal(page.document.activeElement, findPickButtons()[1])
  // Escape on the plan's side leaves the follow-up's pick alone.
  page.get("tab-plan").click()
  page.press("Escape")
  assert.equal(findPickButtons()[1].getAttribute("aria-pressed"), "true")
})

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

test("a pull request whose address is not a web address is named without a link", async () => {
  const state = buildFollowedState()
  const [group] = state.groups
  const leaf2 = group.leaves[0]
  const page = await openPage({
    pageData: buildFollowPageData({
      state: {
        ...state,
        groups: [
          {
            ...group,
            leaves: [
              {
                ...leaf2,
                pr: leaf2.pr && { ...leaf2.pr, url: "javascript:alert(1)" },
              },
              ...group.leaves.slice(1),
            ],
          },
        ],
      },
    }),
  })
  const pullRequestCell = page.find('tr[data-followed-leaf="2"] .pr-number')
  assert.deepEqual(
    [pullRequestCell.tagName, pullRequestCell.textContent],
    ["SPAN", "#2102"],
  )
  assert.equal(
    page.find('tr[data-followed-leaf="3"] .pr-number').getAttribute("rel"),
    "noopener noreferrer",
  )
})

test("the display choices fade what does not wait for the developer or has no drift, remove the merged leaves, and are kept by the browser", async () => {
  const state = buildFollowedState()
  // The leaf 2 is merged, and the leaf 3 has no drift.
  const [group] = state.groups
  group.leaves[0].status = "merged"
  state.drift = state.drift.filter((driftItem) => driftItem.leaf !== "3")
  const pageData = buildFollowPageData({ state })
  const page = await openPage({ pageData })
  /** @returns {(string | null)[]} the rows of the tree, faded ones in brackets */
  const readRows = () =>
    page.findAll("#follow-tree tbody tr:not(.target-branch)").map((row) => {
      const name =
        row.getAttribute("data-followed-leaf") ??
        row.getAttribute("data-integration")
      return row.classList.contains("faded") ? `(${name})` : name
    })
  /** @param {string} filter */
  const clickFilter = (filter) =>
    page.find(`#follow-filters label[data-filter="${filter}"] input`).click()
  assert.deepEqual(readTexts(page.findAll("#follow-filters label")), [
    "Seulement ce qui m'attend",
    "Sans les feuilles mergées",
    "Seulement les dérives",
  ])
  assert.deepEqual(readRows(), ["2", "3", "4", "feature/NC-1499"])

  clickFilter("waiting")
  assert.deepEqual(readRows(), ["2", "3", "(4)", "(feature/NC-1499)"])
  clickFilter("waiting")
  clickFilter("drift")
  assert.deepEqual(readRows(), ["2", "(3)", "4", "(feature/NC-1499)"])
  clickFilter("unmerged")
  assert.deepEqual(readRows(), ["(3)", "4", "(feature/NC-1499)"])
  // A merged leaf that is picked keeps its row, which the panel is about.
  clickFilter("unmerged")
  page.find('tr[data-followed-leaf="2"] .node-pick').click()
  clickFilter("unmerged")
  assert.deepEqual(readRows(), ["2", "(3)", "4", "(feature/NC-1499)"])
  page.find('tr[data-followed-leaf="2"] .node-pick').click()
  assert.deepEqual(readRows(), ["(3)", "4", "(feature/NC-1499)"])

  // The choices are found again at the next visit, and one the page does not know is left out.
  const keptFilters = page.window.localStorage.getItem(
    "pr-tree.followFilters.NC-1499",
  )
  assert.equal(keptFilters, '["unmerged","drift"]')
  const later = await openPage({
    pageData,
    kept: { "pr-tree.followFilters.NC-1499": '["unmerged","colours"]' },
  })
  assert.deepEqual(
    later
      .findAll("#follow-filters input")
      .map((box) => /** @type {HTMLInputElement} */ (box).checked),
    [false, true, false],
  )
})

// @ts-check
// The tree of the Follow view drawn in a document: its rows and their size, the row
// picked, and the display choices.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildFollowedState,
  buildFollowPageData,
} from "./support/followPageFixtures.mjs"
import { computeStateOfPlan } from "./support/leafFactsFixtures.mjs"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { openPage, readTexts } from "./support/pageDom.mjs"
import { buildPlan } from "./support/planFixtures.mjs"
import { NC_1435_COMMITS } from "./support/sessionFixtures.mjs"
import { buildFactsOfReportedLeaf } from "./support/stackedStory.mjs"

// The times the page writes are read in the reader's own zone: the tests' is fixed.
process.env.TZ = "UTC"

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

test("a size the developer accepted over the limit is coloured as a size over the target, and one past the accepted size as over the limit", async () => {
  const defaultPlan = buildPlan()
  // The fixture's branch weighs 129 lines: over this plan's limit of 125.
  const plan = buildPlan({
    settings: { ...defaultPlan.settings, lineTarget: 120, lineLimit: 125 },
    leaves: [defaultPlan.leaves[0]],
  })
  /** @param {number} acceptedLines */
  const readSizeCellWhenAccepted = async (acceptedLines) => {
    const page = await openPage({
      projectLanguage: "en",
      pageData: buildPageData({
        plan: plan,
        state: computeStateOfPlan({
          plan: plan,
          factsOfLeaves: {
            4.1: buildFactsOfReportedLeaf("2", null, {
              sizeAcceptance: {
                acceptedLines,
                lineKind: "weighted",
                words: "fine, keep the table in one PR",
                acceptedAt: "2026-12-04T09:00:00.000Z",
                head: NC_1435_COMMITS[4].sha,
              },
            }),
          },
        }),
      }),
    })
    const sizeCell = page.find('tr[data-followed-leaf="4.1"] .size')
    return [sizeCell.textContent, sizeCell.className]
  }
  assert.deepEqual(await readSizeCellWhenAccepted(129), [
    "129",
    "size over-target",
  ])
  assert.deepEqual(await readSizeCellWhenAccepted(127), [
    "129",
    "size over-limit",
  ])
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
    "Sans les feuilles mergées ou annulées",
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

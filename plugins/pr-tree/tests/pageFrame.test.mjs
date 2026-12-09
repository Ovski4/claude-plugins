// @ts-check
// The frame of the page: the shared look it copies, its texts in every language, the one
// file it is written as, and its header.
import assert from "node:assert/strict"
import fs from "node:fs"
import { test } from "node:test"
import { JSDOM, VirtualConsole } from "jsdom"
import { fileURLToPath } from "node:url"
import {
  buildPageScript,
  buildStandalonePage,
  turnModuleIntoPlainScript,
} from "../scripts/lib/standalonePage.mjs"
import {
  buildTranslate,
  fillText,
  PAGE_TEXTS,
} from "../scripts/page/pageTexts.mjs"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { openPage } from "./support/pageDom.mjs"
import { buildPlan } from "./support/planFixtures.mjs"

test("the copy of the shared stylesheet keeps the look's tokens, so that a drift is a decision", () => {
  const pageBase = fs.readFileSync(
    fileURLToPath(new URL("../scripts/page/pageBase.css", import.meta.url)),
    "utf8",
  )
  assert.match(
    pageBase,
    /^\/\* A copy of pageBase\.css of the plugin figma-component-inventory, version 0\.4\.1 /,
  )
  for (const token of [
    "--page-background: #f8fafc;",
    "--surface: #ffffff;",
    "--border: #e2e8f0;",
    "--text: #0f172a;",
    "--text-muted: #5b6676;",
    "--approval-given: #15803d;",
    "--approval-missing: #dc2626;",
    "14px/1.45 system-ui,",
  ])
    assert.ok(pageBase.includes(token), token)
})

test("every language has every text, with the same names in braces", () => {
  /** @param {string} text */
  const listNamesInBraces = (text) =>
    [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort()
  assert.deepEqual(
    Object.keys(PAGE_TEXTS.en).sort(),
    Object.keys(PAGE_TEXTS.fr).sort(),
  )
  for (const [name, frenchText] of Object.entries(PAGE_TEXTS.fr))
    assert.deepEqual(
      listNamesInBraces(PAGE_TEXTS.en[name]),
      listNamesInBraces(frenchText),
      name,
    )
})

test("a text is given in the page's language, its braces replaced, in the form its count asks for", () => {
  const translate = buildTranslate("fr")
  assert.equal(
    translate("approval.approved", { date: "2026-11-26" }),
    "Plan approuvé le 2026-11-26",
  )
  assert.equal(
    translate("page.subject", { key: "NC-1499" }),
    "NC-1499 — {title}",
  )
  assert.equal(translate("no.such.text"), "no.such.text")
  assert.equal(fillText("commit {commit}"), "commit {commit}")
  PAGE_TEXTS.fr["test.leaves.one"] = "{count} feuille"
  PAGE_TEXTS.fr["test.leaves.several"] = "{count} feuilles"
  PAGE_TEXTS.en["test.leaves.one"] = "{count} leaf"
  PAGE_TEXTS.en["test.leaves.several"] = "{count} leaves"
  assert.deepEqual(
    [0, 1, 2].map((count) => translate("test.leaves", { count })),
    ["0 feuille", "1 feuille", "2 feuilles"],
  )
  assert.equal(buildTranslate("en")("test.leaves", { count: 0 }), "0 leaves")
  for (const texts of Object.values(PAGE_TEXTS)) {
    delete texts["test.leaves.one"]
    delete texts["test.leaves.several"]
  }
})

test("the page is one file: its scripts are pasted without their imports and exports, and its data cannot close a script", () => {
  assert.equal(
    turnModuleIntoPlainScript(
      'import { a } from "./a.mjs"\nimport {\n  b,\n  c,\n} from "../b.mjs"\n\nexport const d = a + b\nexport function e() {}\nconst important = 1\n',
    ),
    "\nconst d = a + b\nfunction e() {}\nconst important = 1\n",
  )
  const page = buildStandalonePage({
    projectLanguage: "en",
    pageData: { note: "</script><script>alert(1)</script>" },
  })
  assert.match(page, /^<!doctype html>\n<html lang="en">/)
  assert.ok(
    page.includes(
      '{"note":"\\u003c/script>\\u003cscript>alert(1)\\u003c/script>"}',
    ),
  )
  const pageScript = page.slice(page.lastIndexOf("<script>"))
  assert.doesNotMatch(pageScript, /^(import|export) /m)
  assert.match(pageScript, /\nstartPage\(\)\n/)
  assert.doesNotMatch(page, /\/\*PAGE_|<!--PAGE_/)
  assert.ok(
    page.includes(
      '<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg',
    ),
  )
  for (const moduleText of [
    'import { a as b } from "./a.mjs"\n',
    'import "./a.mjs"\n',
    "export default function a() {}\n",
    "const a = 1\nexport { a }\n",
    'export * from "./a.mjs"\n',
  ])
    assert.throws(
      () => turnModuleIntoPlainScript(moduleText),
      /imports and exports by name only/,
    )
})

test("the scripts pasted one after the other run as the page's one script: no name declared twice, each declared before it is used", () => {
  // In one script, a function declared a second time silently takes the place of the
  // first; a constant declared twice keeps the script from running at all.
  const declaredNames = [
    ...buildPageScript().matchAll(
      /^(?:async )?(?:function|const|let|class) (\w+)/gm,
    ),
  ].map(([, name]) => name)
  assert.deepEqual(
    declaredNames.filter(
      (name, position) => declaredNames.indexOf(name) !== position,
    ),
    [],
  )
  /** @type {string[]} */
  const scriptErrors = []
  const virtualConsole = new VirtualConsole()
  virtualConsole.on("jsdomError", (error) => scriptErrors.push(error.message))
  const { window } = new JSDOM(
    buildStandalonePage({
      projectLanguage: "fr",
      pageData: buildPageData(),
    }),
    {
      runScripts: "dangerously",
      virtualConsole,
      beforeParse(pageWindow) {
        // What jsdom does not have.
        pageWindow.ResizeObserver = class {
          observe() {}
        }
      },
    },
  )
  assert.deepEqual(scriptErrors, [])
  assert.equal(window.document.title, "Arbre des PRs — NC-1499")
  assert.equal(
    window.document.querySelectorAll("#breakdown tr[data-leaf]").length,
    2,
  )
})

test("the header names the story, says where the approval stands and what the plan is built on", async () => {
  const page = await openPage({ pageData: buildPageData() })
  const { document } = page
  assert.equal(document.title, "Arbre des PRs — NC-1499")
  assert.equal(document.documentElement.lang, "fr")
  assert.equal(document.querySelector("h1")?.textContent, "Arbre des PRs")
  assert.equal(
    page.get("story").textContent,
    "NC-1499 — FLOW regulation editor: planning mode",
  )
  const approval = page.get("approval")
  assert.equal(approval.textContent, "Plan approuvé le 2026-11-26")
  assert.equal(approval.classList.contains("approved"), true)
  assert.equal(
    page.get("fingerprint").textContent,
    "commit 34ee98aa6 · specs sources/specs/editor-modes.md, approuvées le 2026-11-26 · outil claude-code",
  )
  assert.equal(
    document.querySelector(".info-bubble")?.getAttribute("aria-label"),
    "Sur quoi le plan est construit",
  )
})

test("a draft says so, and a plan changed since its approval says when it was approved", async () => {
  const draft = await openPage({
    pageData: buildPageData({ plan: buildPlan({ approval: undefined }) }),
  })
  const approval = draft.get("approval")
  assert.equal(approval.textContent, "Brouillon")
  assert.equal(approval.classList.contains("approved"), false)
  assert.match(
    draft.get("fingerprint").textContent ?? "",
    /^pas encore approuvé : aucun commit de référence · /,
  )

  const changed = await openPage({
    pageData: buildPageData({
      plan: { ...buildPlan(), developerDecisions: ["The header comes later."] },
    }),
  })
  assert.equal(
    changed.get("approval").textContent,
    "Brouillon — modifié depuis son approbation du 2026-11-26",
  )
})

test("the settings open on the cog and close on Escape or a click elsewhere; the language picked there is kept and the page drawn again", async () => {
  const page = await openPage({
    pageData: buildPageData(),
    kept: { "pr-tree.language": "en" },
  })
  const { document, window } = page
  // The language the developer picked on an earlier visit wins over the repo's.
  assert.equal(document.documentElement.lang, "en")
  assert.equal(page.find("h1").textContent, "PR tree")

  const cog = page.get("settings-button")
  const settings = page.get("page-settings")
  assert.equal(settings.hidden, true)
  cog.click()
  assert.deepEqual(
    [settings.hidden, cog.getAttribute("aria-expanded")],
    [false, "true"],
  )
  cog.click()
  assert.equal(settings.hidden, true)
  cog.click()
  page.press("a")
  assert.equal(settings.hidden, false)
  // Escape closes the settings alone: the leaf picked behind them stays picked.
  page.find(".leaf-pick").click()
  cog.click()
  page.press("Escape")
  assert.equal(settings.hidden, true)
  assert.equal(page.findAll("#breakdown [aria-current]").length, 1)
  cog.click()
  page.find("#page-settings h2").click()
  assert.equal(settings.hidden, false)
  page.find("h1").click()
  assert.equal(settings.hidden, true)

  const languageChoice = /** @type {HTMLSelectElement} */ (
    page.get("language-choice")
  )
  assert.deepEqual(
    [...languageChoice.options].map((option) => [
      option.value,
      option.text,
      option.selected,
    ]),
    [
      ["fr", "Français", false],
      ["en", "English", true],
    ],
  )
  page.fill(languageChoice, "fr", "change")
  assert.equal(window.localStorage.getItem("pr-tree.language"), "fr")
  assert.equal(page.reloads.count, 1)
})

test("a browser that keeps nothing for the page, or kept a language the page does not have, leaves it in the repo's language", async () => {
  const { document, window } = await openPage({
    pageData: buildPageData(),
    projectLanguage: "en",
    kept: { "pr-tree.language": "de" },
  })
  assert.equal(document.documentElement.lang, "en")
  Object.assign(globalThis, {
    localStorage: {
      getItem() {
        throw new Error("storage is denied")
      },
      setItem() {
        throw new Error("storage is denied")
      },
    },
  })
  const { readKept, keep } =
    await import("../scripts/page/scripts/browserMemory.mjs")
  assert.equal(readKept("pr-tree.language"), null)
  keep("pr-tree.language", "fr")
  assert.equal(window.localStorage.getItem("pr-tree.language"), "de")
})

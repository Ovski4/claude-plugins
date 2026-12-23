// @ts-check
// End to end: render.mjs run as the model runs it, in a throwaway Git repo. The page is drawn
// first, then approved, since an approval is refused unless the page was drawn from the same
// verdicts.
import assert from "node:assert/strict"
import { spawnSync, execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { test } from "node:test"
import { fileURLToPath } from "node:url"

const RENDER_SCRIPT = fileURLToPath(
  new URL("../scripts/render.mjs", import.meta.url),
)
const MAP_PATH = "docs/figma-map.md"
const BUTTON_PATH = "src/components/ui/button.tsx"
const OUT_DIR = "out/checkout"

/**
 * A repo with one screen whose only component, "Button", is reused: what an approval needs.
 * @param {{ hasMap: boolean }} options false: the settings name a map the repo lacks
 * @returns {string} the repo's folder
 */
function buildRepoWithOneReusedButton({ hasMap }) {
  const repoRoot = fs.mkdtempSync(path.join(os.tmpdir(), "inventory-render-"))
  execFileSync("git", ["init", "-q"], { cwd: repoRoot })
  const writeFile = (
    /** @type {string} */ file,
    /** @type {string} */ text,
  ) => {
    fs.mkdirSync(path.dirname(path.join(repoRoot, file)), { recursive: true })
    fs.writeFileSync(path.join(repoRoot, file), text)
  }
  writeFile(
    ".claude/figma-component-inventory.json",
    JSON.stringify({
      componentsFolder: "src/components",
      componentFileExtensions: [".tsx"],
      figmaToCodeMap: MAP_PATH,
    }),
  )
  writeFile(BUTTON_PATH, "export const Button = () => null\n")
  if (hasMap)
    writeFile(
      MAP_PATH,
      "# Figma to code\n\n## Components\n\n| Figma | Code | Approval |\n| ----- | ---- | -------- |\n| Divider · 8:56 · UI | `src/components/ui/separator.tsx` | — |\n",
    )
  writeFile(
    `${OUT_DIR}/candidates.json`,
    JSON.stringify({
      fingerprint: {
        createdAt: "2026-11-23",
        figma: {
          fileKey: "AbCdEfGhIjKlMnOpQrStUv",
          version: "1",
          lastModified: "2026-11-20T10:18:35Z",
        },
        gitCommit: "34ee98aa6",
      },
      screens: [
        {
          number: 1,
          nodeId: "1:1",
          name: "Checkout",
          width: 200,
          height: 100,
          capture: {
            file: "screen-1-1.png",
            x: 0,
            y: 0,
            width: 200,
            height: 100,
          },
          backdrop: null,
          texts: [],
        },
      ],
      candidates: [
        {
          number: 1,
          kind: "instance",
          mustBeJudged: true,
          figmaName: "Button",
          componentKey: "1:2",
          instances: [
            {
              letter: "a",
              nodeId: "1:3",
              variant: "Style=Primary",
              level: 1,
              box: { x: 10, y: 10, width: 80, height: 36 },
              parent: null,
              icons: [],
              screen: 1,
            },
          ],
          icons: [],
          contentsThatDiffer: [],
        },
      ],
    }),
  )
  writeFile(
    `${OUT_DIR}/verdicts.json`,
    JSON.stringify({
      figmaVersion: "1",
      verdicts: [
        {
          number: 1,
          figmaName: "Button",
          codeComponent: "Button",
          codePath: BUTTON_PATH,
          verdict: "reused",
          note: "36 px = 8 + 20 + 8 (.primary)",
        },
      ],
    }),
  )
  // The capture is only embedded in the page, never decoded: any bytes do.
  writeFile(`${OUT_DIR}/screen-1-1.png`, "not a real PNG")
  return repoRoot
}

/**
 * @param {string} repoRoot
 * @param {string[]} extraArguments
 */
const runRender = (repoRoot, ...extraArguments) =>
  spawnSync("node", [RENDER_SCRIPT, OUT_DIR, ...extraArguments], {
    cwd: repoRoot,
    encoding: "utf8",
  })

/** @param {string} repoRoot */
const readVerdictsFile = (repoRoot) =>
  JSON.parse(
    fs.readFileSync(path.join(repoRoot, OUT_DIR, "verdicts.json"), "utf8"),
  )

test("an approval lists the map lines of reused components in inventory.md and leaves the map untouched", (t) => {
  const repoRoot = buildRepoWithOneReusedButton({ hasMap: true })
  t.after(() => fs.rmSync(repoRoot, { recursive: true, force: true }))
  const mapBefore = fs.readFileSync(path.join(repoRoot, MAP_PATH), "utf8")

  assert.equal(runRender(repoRoot).status, 0)
  const approval = runRender(repoRoot, "--approve")

  assert.equal(approval.status, 0, approval.stderr)
  assert.equal(
    fs.readFileSync(path.join(repoRoot, MAP_PATH), "utf8"),
    mapBefore,
  )
  assert.ok(readVerdictsFile(repoRoot).approval)
  const summary = fs.readFileSync(
    path.join(repoRoot, OUT_DIR, "inventory.md"),
    "utf8",
  )
  assert.match(summary, /## Lines to add to docs\/figma-map\.md/)
  assert.match(
    summary,
    /\| Button \| `src\/components\/ui\/button\.tsx` · `Button` \| approved by the developer, \d{4}-\d{2}-\d{2} \(figma-component-inventory\) \|/,
  )
})

test("an approval whose map is missing stops with nothing written: no stamp, no inventory.md", (t) => {
  const repoRoot = buildRepoWithOneReusedButton({ hasMap: false })
  t.after(() => fs.rmSync(repoRoot, { recursive: true, force: true }))

  assert.equal(runRender(repoRoot).status, 0)
  const approval = runRender(repoRoot, "--approve")

  assert.notEqual(approval.status, 0)
  assert.match(
    approval.stderr,
    /The Figma-to-code map docs\/figma-map\.md does not exist/,
  )
  assert.equal(readVerdictsFile(repoRoot).approval, undefined)
  assert.equal(
    fs.existsSync(path.join(repoRoot, OUT_DIR, "inventory.md")),
    false,
  )
})

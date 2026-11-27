// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildPortPlaceholders,
  fillPlaceholders,
  findTestFilesOfTouchedArea,
  listUnknownPlaceholders,
  quoteForShell,
} from "../scripts/lib/commandPlaceholders.mjs"

test("a command's placeholders are replaced, and those that resolve to nothing are named", () => {
  const placeholderValues = {
    mainCheckout: "/home/dev/navixis",
    package: "frontend",
    files: quoteForShell(["src/day header.tsx", "src/it's.ts"]),
    testFiles: "",
    slot: "1",
    ...buildPortPlaceholders({ storybook: 6008, vite: 5173 }, 1),
  }
  assert.deepEqual(
    fillPlaceholders(
      "cp {mainCheckout}/next-env.d.ts . && PORT={port.storybook} VITE={port.vite} pnpm --filter {package} lint {files} # slot {slot}, ${HOME}, {a,b}",
      placeholderValues,
    ),
    {
      command:
        "cp /home/dev/navixis/next-env.d.ts . && PORT=6009 VITE=5174 pnpm --filter frontend lint 'src/day header.tsx' 'src/it'\\''s.ts' # slot 1, ${HOME}, {a,b}",
      emptyPlaceholders: [],
    },
  )
  assert.deepEqual(
    fillPlaceholders("pnpm vitest run {testFiles}", placeholderValues),
    { command: "pnpm vitest run ", emptyPlaceholders: ["testFiles"] },
  )
})

test("a placeholder nothing replaces is unknown: a misspelt name, a port the settings do not declare", () => {
  assert.deepEqual(
    listUnknownPlaceholders(
      "PORT={port.storybook} OTHER={port.vite} pnpm test {files} {testfiles} ${HOME}",
      ["storybook"],
    ),
    ["port.vite", "testfiles"],
  )
})

test("the test files of the touched area are the changed tests and the tests beside a changed file", () => {
  assert.deepEqual(
    findTestFilesOfTouchedArea(
      [
        { path: "src/dayTimeline.tsx", change: "modified", addedLines: 12 },
        { path: "src/week.spec.ts", change: "added", addedLines: 30 },
        { path: "src/gone.ts", change: "deleted", addedLines: 0 },
        { path: "src/removed.test.ts", change: "deleted", addedLines: 0 },
        { path: "README.md", change: "modified", addedLines: 1 },
      ],
      [
        "README.md",
        "src/dayTimeline.tsx",
        "src/dayTimeline.test.tsx",
        "src/dayTimeline.stories.tsx",
        "src/gone.test.ts",
        "src/week.spec.ts",
        "src/month.test.ts",
        "other/dayTimeline.test.tsx",
      ],
    ),
    ["src/dayTimeline.test.tsx", "src/week.spec.ts"],
  )
})

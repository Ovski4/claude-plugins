// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildPortPlaceholders,
  fillPlaceholders,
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

// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildPlanBrief } from "../scripts/lib/planBrief.mjs"
import { PLAN_RULES } from "../scripts/lib/planRules/ruleCatalog.mjs"
import { buildSettings } from "./support/leafFactsFixtures.mjs"
import { buildPlan } from "./support/planFixtures.mjs"

test("the brief of a plan lists every rule once, and says so when the repo offers nothing yet", () => {
  const brief = buildPlanBrief({
    story: { key: "week-view", title: "Week view" },
    specsSources: [
      {
        file: "sources/specs/week-view.md",
        approvedOn: "2026-11-27",
        sha256: "2d90",
        components: [],
      },
    ],
    settings: buildSettings({ lineCap: { weights: [] } }),
    planSettings: buildPlan().settings,
    otherStories: [],
  })
  const [beforeRules, rulesAndAfter] = brief.split(
    "## The rules `pr-tree plan render` checks\n\n",
  )
  assert.match(
    beforeRules,
    /\n### sources\/specs\/week-view\.md — approved on 2026-11-27\n\n- no component section\n/,
  )
  assert.match(
    beforeRules,
    /\n## Packages of the repo\n\n- none: the settings must declare the package of each leaf before the plan renders\n\nExclusive resources, that one agent at a time may use: none\.\n/,
  )
  assert.match(
    beforeRules,
    /\n- a leaf's estimate counts its added or modified lines the way `pr-tree lines` will count them: no file left out; every line counts 1\n/,
  )
  const ruleLines = rulesAndAfter
    .slice(0, rulesAndAfter.indexOf("\n\n"))
    .split("\n")
  assert.equal(ruleLines.length, 21)
  assert.equal(
    ruleLines[7],
    "- **F1** No path is created by two leaves, nor listed twice by one leaf.",
  )
  assert.deepEqual(
    ruleLines.map((line) => line.slice(4, 6)),
    PLAN_RULES.map((rule) => rule.id),
  )
  assert.match(brief, /\n## Other plans of this clone\n\n- none\n$/)
})

test("the brief of a plan names the files left out of a leaf's size and the weight of each glob", () => {
  const brief = buildPlanBrief({
    story: { key: "week-view", title: "Week view" },
    specsSources: [],
    settings: buildSettings({
      lineCap: {
        excluded: ["**/*.css", "**/*.snap"],
        weights: [{ glob: "**/*.test.*", weight: 0.5 }],
      },
    }),
    planSettings: buildPlan().settings,
    otherStories: [],
  })
  assert.match(
    brief,
    /\n- a leaf's estimate counts its added or modified lines the way `pr-tree lines` will count them: \*\*\/\*\.css, \*\*\/\*\.snap left out; each line of the files these globs match counts its weight: \*\*\/\*\.test\.\* at 0\.5 \(the first glob that matches decides\); every other line counts 1\n/,
  )
})

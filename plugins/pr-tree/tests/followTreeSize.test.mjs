// @ts-check
// The size cell of a leaf's row in the Follow view's tree: its zone colour and its title.
import assert from "node:assert/strict"
import { test } from "node:test"
import { computeStateOfPlan } from "./support/leafFactsFixtures.mjs"
import { buildPageData } from "./support/pageDataFixtures.mjs"
import { openPage } from "./support/pageDom.mjs"
import { buildPlan } from "./support/planFixtures.mjs"
import { NC_1435_COMMITS } from "./support/sessionFixtures.mjs"
import { buildFactsOfReportedLeaf } from "./support/stackedStory.mjs"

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

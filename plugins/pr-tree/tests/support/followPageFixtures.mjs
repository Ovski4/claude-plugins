// @ts-check
// A page that holds the state of the story of three leaves in a row (stackedStory.mjs),
// at a moment where every part of the Follow view has something to show: the leaf 2
// reviewed and to merge, the leaf 3 to review with a size over the target, the leaf 4
// at work.
import { buildCheckRun } from "./githubFixtures.mjs"
import { computeStateOfPlan } from "./leafFactsFixtures.mjs"
import { buildPageData } from "./pageDataFixtures.mjs"
import {
  buildFactsOfReportedLeaf,
  buildStackedPlan,
  FEATURE_BRANCH,
  MARKED_READY,
} from "./stackedStory.mjs"

/**
 * @param {Partial<Parameters<typeof computeStateOfPlan>[0]>} [facts] what differs from
 *   the moment described above
 * @returns {import("../../scripts/lib/computeState.mjs").State}
 */
export function buildFollowedState(facts = {}) {
  const plan = buildStackedPlan()
  return computeStateOfPlan({
    plan: {
      ...plan,
      settings: { ...plan.settings, lineTarget: 120, quickReviewUnder: 200 },
    },
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", MARKED_READY),
      3: buildFactsOfReportedLeaf("3", {
        checks: [buildCheckRun("lint", "SUCCESS"), buildCheckRun("e2e", "")],
      }),
      4: buildFactsOfReportedLeaf("4", null, { report: null }),
    },
    factsOfFeatureBranches: {
      [FEATURE_BRANCH]: { isPushed: true, pr: null },
    },
    ...facts,
  })
}

/**
 * The followed story, its leaves 3 and 4 reported with questions.
 * @param {Record<"3" | "4", import("../../scripts/lib/questions.mjs").Question[]>} questionsOfLeaves
 * @param {Partial<Parameters<typeof computeStateOfPlan>[0]>} [facts] what else differs
 * @returns {import("../../scripts/lib/computeState.mjs").State}
 */
export const buildFollowedStateWithQuestions = (
  questionsOfLeaves,
  facts = {},
) =>
  buildFollowedState({
    factsOfLeaves: {
      2: buildFactsOfReportedLeaf("2", { isDraft: false }),
      3: buildFactsOfReportedLeaf("3", {}, { questions: questionsOfLeaves[3] }),
      4: buildFactsOfReportedLeaf("4", {}, { questions: questionsOfLeaves[4] }),
    },
    ...facts,
  })

/**
 * The page of the followed story.
 * @param {object} [options]
 * @param {import("../../scripts/lib/computeState.mjs").State | null} [options.state]
 * @param {string | null} [options.token]
 */
export const buildFollowPageData = ({
  state = buildFollowedState(),
  token = null,
} = {}) => buildPageData({ plan: buildStackedPlan(), state, token })

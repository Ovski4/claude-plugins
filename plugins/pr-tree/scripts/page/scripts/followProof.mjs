// @ts-check
// The proof line of a step in the Follow view: how the step is proven, then what was
// seen, composed from the facts of the state in the developer's language. Pure: no
// document here.

/** @typedef {import("../pageTexts.mjs").Translate} Translate */
/** @typedef {import("../../lib/computeState.mjs").StepState} StepState */
/**
 * @typedef {object} ProofWords what composes a text from facts
 * @property {Translate} translate
 * @property {(isoTime: string) => string} formatTime a time as the developer reads it
 * @property {(value: number) => string} formatNumber a number as the developer's
 *   language writes it: "0,5" in French
 */

/**
 * The lines counted with a weight other than 1, for the code step and the tree.
 * @param {import("../../lib/countLeafLines.mjs").WeightedShare[]} weightedShares
 * @param {ProofWords} words
 * @returns {string} "223 à 0,5, 12 à 0"
 */
export const describeWeightedShares = (weightedShares, words) =>
  weightedShares
    .map(({ rawLines, weight }) =>
      words.translate("seen.code.share", {
        lines: rawLines,
        weight: words.formatNumber(weight),
      }),
    )
    .join(", ")
/**
 * @typedef {(facts: any, state: import("../../lib/computeState.mjs").StepStateName, words: ProofWords) => string[]} DescribeSeen
 * What was seen for a step, as the parts of one line. Each step's facts are those its
 * module of scripts/lib/steps declares.
 */

/**
 * @param {string} isoTime
 * @param {string} language "fr", "en"
 * @returns {string} the day and the time, as that language writes them
 */
export const formatTimeForReader = (isoTime, language) =>
  new Date(isoTime).toLocaleString(language, {
    dateStyle: "short",
    timeStyle: "medium",
  })

/**
 * @param {{ prState: "open" | "closed" | "merged", isDraft: boolean }} pullRequest
 * @returns {"draft" | "ready" | "merged" | "closed"} how the page names where a pull
 *   request stands
 */
export const findPullRequestStateName = ({ prState, isDraft }) =>
  prState === "open" ? (isDraft ? "draft" : "ready") : prState

/**
 * @param {{ number: number, base: string, prState: "open" | "closed" | "merged", isDraft: boolean }} pullRequest
 * @param {Translate} translate
 * @returns {string} "#2105 brouillon, vers feature/NC-1520"
 */
const describePullRequestAndBase = (pullRequest, translate) =>
  translate("seen.pr", {
    number: pullRequest.number,
    state: translate(`node.prState.${findPullRequestStateName(pullRequest)}`),
    base: pullRequest.base,
  })

/** @type {DescribeSeen} */
function describeCommandStepSeen(facts, state, { translate }) {
  if (state === "failed")
    return [translate("seen.command.failed", { command: facts.failedCommand })]
  if (state === "waiting")
    return [
      facts.commitsSince
        ? translate("seen.command.stale", { count: facts.commitsSince })
        : translate("seen.command.allSkipped"),
    ]
  return [
    translate("seen.command.passed", {
      count: facts.commands.length,
      seconds: Math.round(facts.seconds),
    }),
    ...(facts.skippedCommands.length
      ? [
          translate("seen.command.skipped", {
            count: facts.skippedCommands.length,
          }),
        ]
      : []),
  ]
}

/** @type {DescribeSeen} */
const describeFindingsSeen = (facts, _state, { translate }) =>
  // The problems of a findings file are written by the script that checks it.
  facts.problems ?? [translate("seen.findings", facts)]

/** @type {DescribeSeen} */
function describePullRequestSeen(facts, state, { translate }) {
  const pullRequest = describePullRequestAndBase(facts, translate)
  if (state === "done")
    return [
      pullRequest,
      translate("seen.pr.reviews", {
        selfReviews: facts.selfReviews,
        resolved: facts.resolvedThreads,
        open: facts.openThreadUrls.length,
      }),
    ]
  return [
    pullRequest,
    ...(facts.expectedBases.includes(facts.base)
      ? []
      : [
          translate("seen.pr.mustTarget", {
            bases: facts.expectedBases.join(translate("seen.or")),
          }),
        ]),
    ...(facts.wasOpenedAsDraft ? [] : [translate("seen.pr.notOpenedAsDraft")]),
    ...(facts.isSelfReviewRequired && facts.selfReviews === 0
      ? [translate("seen.pr.notSelfReviewed")]
      : []),
  ]
}

/** @type {DescribeSeen} */
const describeChecksSeen = (facts, state, { translate }) =>
  state === "waiting"
    ? [translate("seen.ci.none")]
    : [
        ...(facts.failed.length
          ? [translate("seen.ci.failed", { checks: facts.failed.join(", ") })]
          : []),
        ...(facts.cancelled.length
          ? [
              translate(
                state === "cancelled"
                  ? "seen.ci.cancelledOnly"
                  : "seen.ci.cancelled",
                { checks: facts.cancelled.join(", ") },
              ),
            ]
          : []),
        ...(facts.running.length
          ? [translate("seen.ci.running", { checks: facts.running.join(", ") })]
          : []),
        translate("seen.ci.passed", {
          passed: facts.passed.length,
          skipped: facts.skipped.length,
        }),
      ]

/** @type {DescribeSeen} */
function describeDeveloperReviewSeen(facts, state, { translate, formatTime }) {
  // The texts of a label as the sign of review end in ".label".
  const signKey = facts.reviewedLabel === undefined ? "" : ".label"
  const label = facts.reviewedLabel ?? ""
  if (facts.wasPushedAfterReview)
    return [translate(`seen.review.pushedAfterReview${signKey}`, { label })]
  if (state === "done")
    return [
      facts.reviewedAt
        ? translate(`seen.review.reviewed${signKey}`, {
            label,
            time: formatTime(facts.reviewedAt),
          })
        : facts.isReviewed
          ? translate("seen.review.labelled", { label })
          : translate(`seen.review.mergedWithoutReview${signKey}`, { label }),
      ...(facts.isLastPushKnown
        ? []
        : [translate("seen.review.pushesUnknown")]),
    ]
  return [
    signKey
      ? translate("seen.review.noLabel", { label })
      : translate(
          facts.isDraft ? "seen.review.draft" : "seen.review.openedReady",
        ),
    ...(state === "yours"
      ? [translate(`seen.review.yours${signKey}`, { label })]
      : []),
  ]
}

/** @type {DescribeSeen} */
function describeMergedSeen(facts, state, { translate, formatTime }) {
  if (state === "done")
    return [translate("seen.merged.done", { time: formatTime(facts.mergedAt) })]
  if (state === "yours") return [translate("seen.merged.yours")]
  return [
    ...(facts.waitsForLeaves.length
      ? [
          translate("seen.merged.waitsForLeaves", {
            leaves: facts.waitsForLeaves.join(", "),
          }),
        ]
      : []),
    ...(facts.waitsForNewBase
      ? [translate("seen.merged.waitsForNewBase")]
      : []),
    translate("seen.merged.notYet"),
  ]
}

/**
 * What was seen for each step of a leaf.
 * @type {Record<string, DescribeSeen>}
 */
const SEEN_OF_LEAF_STEP = {
  setup: describeCommandStepSeen,
  checks: describeCommandStepSeen,
  smoke: describeCommandStepSeen,
  "captures-before": (facts, _state, { translate }) => [
    translate("seen.capturesBefore", { count: facts.captures.length }),
  ],
  code: (facts, _state, words) => [
    facts.weightedShares.length
      ? words.translate("seen.code.weighted", {
          ...facts,
          count: facts.lines,
          raw: facts.rawLines,
          shares: describeWeightedShares(facts.weightedShares, words),
        })
      : words.translate("seen.code", { ...facts, count: facts.lines }),
    ...(facts.movedLines
      ? [words.translate("seen.code.moved", { count: facts.movedLines })]
      : []),
    ...(facts.acceptedWords === undefined
      ? []
      : [
          words.translate(
            `${
              facts.isWithinAcceptedSize
                ? "seen.code.accepted"
                : "seen.code.acceptanceOutgrown"
            }${facts.acceptedLineKind === "raw" ? ".raw" : ""}`,
            facts,
          ),
        ]),
    ...(facts.excluded.length
      ? [
          words.translate("seen.code.excluded", {
            globs: facts.excluded.join(", "),
          }),
        ]
      : []),
  ],
  simplify: describeFindingsSeen,
  review: describeFindingsSeen,
  pr: describePullRequestSeen,
  "captures-pr": (facts, _state, { translate }) => [
    translate("seen.capturesPr", { count: facts.images }),
    ...(facts.isRegressionProofRequired
      ? [
          facts.regressionPairs === undefined
            ? translate("seen.capturesPr.noRegressionProof")
            : translate("seen.capturesPr.regressionProof", {
                pairs: facts.regressionPairs,
                pixels: facts.differingPixels,
              }),
        ]
      : []),
  ],
  report: (facts, _state, { translate }) => [
    translate("seen.report", {
      questions: facts.questions,
      count: facts.diffLines,
    }),
  ],
  "orchestrator-check": (facts, state, { translate }) => [
    translate("seen.check", {
      diffs: facts.riskyDiffsRead,
      departures: facts.drawingDepartures,
    }),
    ...(state === "done" ? [] : [translate("seen.check.stale")]),
    ...(facts.note ? [facts.note] : []),
  ],
  ci: describeChecksSeen,
  "developer-review": describeDeveloperReviewSeen,
  merged: describeMergedSeen,
}

/**
 * What was seen for each step of a feature branch.
 * @type {Record<string, DescribeSeen>}
 */
const SEEN_OF_INTEGRATION_STEP = {
  "leaves-merged": (facts, _state, { translate }) => [
    translate("seen.leavesMerged", facts),
  ],
  pr: (facts, _state, { translate }) => [
    describePullRequestAndBase(facts, translate),
    ...(facts.base === facts.mainBranch
      ? []
      : [translate("seen.integrationPr.mustTarget", facts)]),
  ],
  ci: describeChecksSeen,
  merged: (facts, _state, { translate, formatTime }) => [
    translate("seen.merged.done", { time: formatTime(facts.mergedAt) }),
  ],
}

/**
 * The proof line of a step: "Preuve par fichier, attesté par l'agent · constats
 * retenus : 2…". A step nothing was seen for says only how it is proven.
 * @param {StepState} step
 * @param {object} context
 * @param {"leaf" | "integration"} context.checklist which checklist the step belongs to
 * @param {string} context.doneBy who does the step: "agent", "orchestrator"…
 * @param {ProofWords} context.words
 * @returns {string}
 */
export function describeProofLine(step, { checklist, doneBy, words }) {
  const { translate } = words
  const seenOfStep =
    checklist === "leaf" ? SEEN_OF_LEAF_STEP : SEEN_OF_INTEGRATION_STEP
  const howItIsProven = [
    translate(`proof.${step.proof}`),
    ...(step.level === "attested"
      ? [translate(`proof.attested.${doneBy}`)]
      : []),
  ].join(", ")
  return [
    howItIsProven,
    ...(Object.keys(step.facts).length
      ? seenOfStep[step.id](step.facts, step.state, words)
      : []),
  ].join(" · ")
}

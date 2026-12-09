// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  checkFindingsText,
  countFindingsByDecision,
  listCommitsNoReviewSaw,
} from "../scripts/lib/findings.mjs"
import {
  buildReviewFindingsOfNc1435,
  buildSimplifyFindingsOfNc1435,
  NC_1435_COMMITS,
  NC_1435_GIT_FACTS,
} from "./support/sessionFixtures.mjs"

/**
 * @param {object} findingsFile
 * @param {import("../scripts/lib/findings.mjs").FindingsStep} step
 * @param {import("../scripts/lib/gitFacts.mjs").LeafGitFacts} [git]
 */
const listProblems = (findingsFile, step, git = NC_1435_GIT_FACTS) =>
  checkFindingsText(JSON.stringify(findingsFile), step, git).problems

test("the findings of a real leaf are accepted, and counted by decision", () => {
  const simplify = buildSimplifyFindingsOfNc1435()
  const review = buildReviewFindingsOfNc1435()
  assert.deepEqual(
    checkFindingsText(JSON.stringify(simplify), "simplify", NC_1435_GIT_FACTS),
    { problems: [], findingsFile: simplify },
  )
  assert.deepEqual(listProblems(review, "review"), [])
  assert.deepEqual(countFindingsByDecision(simplify), {
    kept: 2,
    skipped: 2,
    questions: 0,
  })
  assert.deepEqual(countFindingsByDecision(review), {
    kept: 2,
    skipped: 2,
    questions: 1,
  })
  // A commit quoted by a finding that is not kept is not held to the rules of a kept one.
  assert.deepEqual(
    listProblems(
      {
        ...simplify,
        findings: [
          ...simplify.findings,
          {
            title: "Already covered by the first finding.",
            decision: "skipped",
            reason: "Same change.",
            commit: simplify.findings[0].commit,
          },
        ],
      },
      "simplify",
    ),
    [],
  )
  // A review that found nothing is a valid review.
  assert.deepEqual(listProblems({ ...simplify, findings: [] }, "simplify"), [])
})

test("a findings file of the wrong shape gives its problems and no file", () => {
  assert.deepEqual(
    checkFindingsText(
      '{"step": "lint", "target": {"base": "c7cffd9c4"}, "findings": [{"decision": "maybe"}]}',
      "review",
      NC_1435_GIT_FACTS,
    ),
    {
      problems: [
        '"step" must be one of simplify, review',
        '"target.head" is missing',
        '"findings[0].title" is missing',
        '"findings[0].decision" must be one of kept, skipped, question',
      ],
      findingsFile: null,
    },
  )
})

test("the reviewed diff must be the leaf's own: from where its work starts to one of its commits", () => {
  const simplify = buildSimplifyFindingsOfNc1435()
  assert.deepEqual(
    listProblems(
      { ...simplify, target: { base: "2ed4e1b85", head: "0123456789" } },
      "review",
    ),
    [
      '"step" is simplify, and the file is registered for review',
      "\"target.base\" must be the commit the leaf's work starts from, c7cffd9c4e650a08be8a6f68a339b70bcf0e2ed4: the review is run from the worktree, on the leaf's own diff",
      '"target.head" must be a commit of the leaf\'s branch',
    ],
  )
  // A hash cut too short names too many commits to be taken for one.
  assert.deepEqual(
    listProblems(
      { ...simplify, target: { base: "c7cffd", head: "4bafb6" } },
      "simplify",
    ),
    [
      "\"target.base\" must be the commit the leaf's work starts from, c7cffd9c4e650a08be8a6f68a339b70bcf0e2ed4: the review is run from the worktree, on the leaf's own diff",
      '"target.head" must be a commit of the leaf\'s branch',
    ],
  )
})

test("each decision needs its field: a commit when kept, a reason when skipped, a question when asked", () => {
  const simplify = buildSimplifyFindingsOfNc1435()
  assert.deepEqual(
    listProblems(
      {
        ...simplify,
        findings: [
          { title: "Reuse the helper.", decision: "kept" },
          { title: "Inline the constant.", decision: "skipped" },
          {
            title: "Rename the table.",
            decision: "skipped",
            decidedInBrief: false,
          },
          { title: "Drop the table?", decision: "question" },
          {
            title: "Decided by the brief.",
            decision: "skipped",
            decidedInBrief: true,
          },
        ],
      },
      "simplify",
    ),
    [
      '"findings[0]": "commit" is required when the decision is kept',
      '"findings[1]": "reason" is required when the decision is skipped, unless "decidedInBrief" is true',
      '"findings[2]": "reason" is required when the decision is skipped, unless "decidedInBrief" is true',
      '"findings[3]": "questionId" is required when the decision is question',
    ],
  )
})

test("a kept finding names its own commit of the branch, found by its subject once its hash changed", () => {
  const review = buildReviewFindingsOfNc1435()
  const [docsFinding, , fixFinding] = review.findings
  assert.deepEqual(
    listProblems(
      {
        ...review,
        findings: [
          docsFinding,
          { ...fixFinding, commit: docsFinding.commit },
          {
            title: "A commit made elsewhere.",
            decision: "kept",
            commit: {
              sha: "0f0f0f0f0",
              subject: "fix(e2e): elsewhere | NC-1435",
            },
          },
        ],
      },
      "review",
    ),
    [
      '"findings[1].commit" is already the commit of "findings[0]": one commit per kept finding',
      '"findings[2].commit" is not on the leaf\'s branch: 0f0f0f0f0 "fix(e2e): elsewhere | NC-1435"',
    ],
  )

  // The branch was brought up to date with its base: every hash changed, no subject did.
  const commitsAfterRebase = NC_1435_COMMITS.map((commit, index) => ({
    ...commit,
    sha: `${index}`.repeat(40),
  }))
  assert.deepEqual(
    listProblems(
      { ...review, target: { base: "c7cffd9c4", head: "2222222" } },
      "review",
      { ...NC_1435_GIT_FACTS, commits: commitsAfterRebase },
    ),
    [],
  )
})

test("two commits of a leaf with one subject are refused: the subject could no longer find one", () => {
  const simplify = buildSimplifyFindingsOfNc1435()
  assert.deepEqual(
    listProblems(simplify, "simplify", {
      ...NC_1435_GIT_FACTS,
      commits: [
        ...NC_1435_COMMITS,
        { ...NC_1435_COMMITS[0], sha: "f".repeat(40) },
      ],
    }),
    [
      'two commits of the leaf share the subject "feat(e2e): erase the history rows of deleted seeded devices | NC-1435": a commit is found by its subject once its hash changed',
    ],
  )
})

test("a commit kept by one findings step cannot be kept again by the other", () => {
  const simplify = buildSimplifyFindingsOfNc1435()
  const review = buildReviewFindingsOfNc1435()
  const check = (
    /** @type {import("../scripts/lib/findings.mjs").FindingsFile} */ reviewFile,
  ) =>
    checkFindingsText(
      JSON.stringify(reviewFile),
      "review",
      NC_1435_GIT_FACTS,
      simplify,
    ).problems
  assert.deepEqual(check(review), [])
  assert.deepEqual(
    check({
      ...review,
      findings: [
        review.findings[0],
        { ...review.findings[2], commit: simplify.findings[2].commit },
      ],
    }),
    [
      '"findings[1].commit" is already the commit of a kept finding of simplify: one commit per kept finding',
    ],
  )
})

test("a commit that came after the last reviewed one, and that no kept finding names, was seen by no review", () => {
  const simplify = buildSimplifyFindingsOfNc1435()
  const review = buildReviewFindingsOfNc1435()
  // The review's diff ended on the third commit; the two after it are its kept findings.
  assert.deepEqual(
    listCommitsNoReviewSaw(NC_1435_COMMITS, [simplify, review]),
    [],
  )
  const lateCommit = {
    sha: "f".repeat(40),
    subject: "feat(e2e): one more table | NC-1435",
  }
  assert.deepEqual(
    listCommitsNoReviewSaw(
      [...NC_1435_COMMITS, lateCommit],
      [simplify, review],
    ),
    [lateCommit],
  )
  // With the simplify step alone, the review's two commits were reviewed by nobody.
  assert.deepEqual(
    listCommitsNoReviewSaw(NC_1435_COMMITS, [simplify]).map(
      (commit) => commit.sha,
    ),
    [NC_1435_COMMITS[3].sha, NC_1435_COMMITS[4].sha],
  )
  // Nothing tells what was reviewed: no accepted file, or a branch whose hashes changed.
  assert.deepEqual(listCommitsNoReviewSaw(NC_1435_COMMITS, []), [])
  assert.deepEqual(listCommitsNoReviewSaw([lateCommit], [simplify, review]), [])
})

test("a review of what came since the last accepted one adds its findings to the earlier ones", () => {
  const simplify = buildSimplifyFindingsOfNc1435()
  const review = buildReviewFindingsOfNc1435()
  const followUpCommit = {
    sha: "f".repeat(40),
    subject: "fix(e2e): the seed keeps its order | NC-1435",
    trailers: [],
  }
  const git = {
    ...NC_1435_GIT_FACTS,
    head: followUpCommit.sha,
    commits: [...NC_1435_GIT_FACTS.commits, followUpCommit],
  }
  const reviewOfFollowUp = {
    step: "review",
    target: { base: review.target.head, head: followUpCommit.sha },
    findings: [
      {
        title: "The order could be a constant.",
        decision: "skipped",
        reason: "One use.",
      },
    ],
  }
  const { problems, findingsFile } = checkFindingsText(
    JSON.stringify(reviewOfFollowUp),
    "review",
    git,
    simplify,
    review,
  )
  assert.deepEqual(problems, [])
  assert.deepEqual(findingsFile, {
    step: "review",
    target: { base: review.target.base, head: followUpCommit.sha },
    findings: [...review.findings, ...reviewOfFollowUp.findings],
    earlierReviews: [
      { head: review.target.head, findings: review.findings.length },
    ],
  })
  // Registered again with one more finding, the follow-up's file replaces its own
  // findings and leaves the leaf's earlier ones.
  const reviewOfFollowUpAgain = {
    ...reviewOfFollowUp,
    findings: [
      ...reviewOfFollowUp.findings,
      { title: "A test name is vague.", decision: "skipped", reason: "Kept." },
    ],
  }
  assert.deepEqual(
    checkFindingsText(
      JSON.stringify(reviewOfFollowUpAgain),
      "review",
      git,
      simplify,
      findingsFile,
    ),
    {
      problems: [],
      findingsFile: {
        .../** @type {object} */ (findingsFile),
        findings: [...review.findings, ...reviewOfFollowUpAgain.findings],
      },
    },
  )
  assert.deepEqual(
    listCommitsNoReviewSaw(git.commits, [
      simplify,
      /** @type {import("../scripts/lib/findings.mjs").FindingsFile} */ (
        findingsFile
      ),
    ]),
    [],
  )
  // Any other start than the leaf's own or the earlier review's end is refused.
  assert.deepEqual(
    checkFindingsText(
      JSON.stringify({
        ...reviewOfFollowUp,
        target: { ...reviewOfFollowUp.target, base: NC_1435_COMMITS[0].sha },
      }),
      "review",
      git,
      simplify,
      review,
    ).problems,
    [
      `"target.base" must be the commit the leaf's work starts from, ${NC_1435_GIT_FACTS.mergeBase}, or the commit an accepted review ended on, ${git.commits.find((commit) => commit.sha.startsWith(review.target.head))?.sha}, for a review of what came since: the review is run from the worktree, on the leaf's own diff`,
    ],
  )
  // An earlier review whose last commit left the branch (a rebase) cannot be added to.
  const problemsAfterRebase = checkFindingsText(
    JSON.stringify(reviewOfFollowUp),
    "review",
    git,
    simplify,
    { ...review, target: { ...review.target, head: "e".repeat(40) } },
  ).problems
  assert.equal(problemsAfterRebase.length, 1)
  assert.match(
    problemsAfterRebase[0],
    /^"target\.base" must be the commit the leaf's work starts from, /,
  )
})

// @ts-check
import assert from "node:assert/strict"
import { test } from "node:test"
import { checkReportText } from "../scripts/lib/report.mjs"
import { buildLeaf } from "./support/planFixtures.mjs"
import { EVIDENCE_OF_SCREEN_QUESTION } from "./support/questionFixtures.mjs"
import {
  buildReportOfNc1435,
  buildReviewFindingsOfNc1435,
  buildSimplifyFindingsOfNc1435,
  NC_1435_GIT_FACTS,
  NC_1435_OWNED_FILES,
} from "./support/sessionFixtures.mjs"

/** @returns {import("../scripts/lib/report.mjs").FactsToCheckReportAgainst} */
const buildReportCheckFactsOfNc1435 = () => ({
  leaf: buildLeaf({ id: "3", kind: "logic", owns: [...NC_1435_OWNED_FILES] }),
  changedFiles: NC_1435_GIT_FACTS.changedFiles,
  lineCount: 176,
  declaredMovedLines: 0,
  sizeAcceptanceWords: null,
  pullRequestUrl: "https://github.com/example-org/navixis/pull/2105",
  acceptedFindings: {
    simplify: buildSimplifyFindingsOfNc1435(),
    review: buildReviewFindingsOfNc1435(),
  },
  registeredQuestionImages: [],
})

/**
 * @param {object} report
 * @param {Partial<import("../scripts/lib/report.mjs").FactsToCheckReportAgainst>} [factChanges]
 */
const listProblems = (report, factChanges = {}) =>
  checkReportText(JSON.stringify(report), {
    ...buildReportCheckFactsOfNc1435(),
    ...factChanges,
  }).problems

test("the report of a real leaf is accepted", () => {
  const report = buildReportOfNc1435()
  assert.deepEqual(
    checkReportText(JSON.stringify(report), buildReportCheckFactsOfNc1435()),
    { problems: [], report },
  )
  // A repo that turned the reviews off has no findings file to compare the counts with.
  assert.deepEqual(listProblems(report, { acceptedFindings: {} }), [])
})

test("a report of the wrong shape gives its problems and no report", () => {
  assert.deepEqual(
    checkReportText(
      JSON.stringify({
        ...buildReportOfNc1435(),
        prUrl: "",
        questions: [
          { id: "q1", text: "Keep it?", title: "", options: ["yes"] },
        ],
        regression: { pairs: 34 },
        summary: "all good",
      }),
      buildReportCheckFactsOfNc1435(),
    ),
    {
      problems: [
        '"summary" is not a known field',
        '"prUrl" must be a non-empty text',
        '"questions[0].title" must be a non-empty text',
        '"questions[0].options" must hold 2 to 4 item(s), it holds 1',
        '"regression.differingPixels" is missing',
      ],
      report: null,
    },
  )
})

test("what a script can compute is compared with what the report says", () => {
  const report = buildReportOfNc1435()
  assert.deepEqual(
    listProblems(
      {
        ...report,
        prUrl: "https://github.com/example-org/navixis/issues/2105",
        diffLines: 170,
        movedLines: 171,
        findings: {
          simplify: { kept: 2, skipped: 1 },
          review: { kept: 3, skipped: 2 },
        },
        questions: [
          { ...report.questions[0], recommended: 3 },
          { ...report.questions[0], recommended: 2 },
        ],
        filesTouched: ["e2e/src/seed/historyLeftovers.ts", "e2e/package.json"],
      },
      {
        changedFiles: [
          ...NC_1435_GIT_FACTS.changedFiles,
          { path: "e2e/src/seed/index.ts", change: "modified", addedLines: 2 },
          { path: "e2e/src/seed/old.ts", change: "deleted", addedLines: 0 },
        ],
      },
    ),
    [
      '"prUrl" is https://github.com/example-org/navixis/issues/2105, and the pull request of the leaf\'s branch is https://github.com/example-org/navixis/pull/2105',
      '"movedLines" is 171, and 0 line(s) were declared as only moved before the gate (pr-tree lines --moved <n>)',
      '"diffLines" is 170, and the leaf\'s diff counts 176 weighted added or modified lines (pr-tree lines)',
      '"findings.simplify" says 2 kept and 1 skipped, and the accepted findings file holds 2 kept and 2 skipped',
      '"findings.review" says 3 kept and 2 skipped, and the accepted findings file holds 2 kept and 2 skipped',
      'the review finding "countHistoryRowsBySeedSerialNumber has no test." is left to the question "q2", which "questions" does not hold',
      'two questions share the id "q1"',
      'the question "q1" recommends the option 3, and its options are numbered from 0 to 2',
      '"filesTouched" lacks a file of the diff: e2e/tests/guards/historyLeftovers.test.ts',
      '"filesTouched" lacks a file of the diff: e2e/src/seed/index.ts',
      '"filesTouched" lacks a file of the diff: e2e/src/seed/old.ts',
      '"filesTouched" names a file the diff does not change: e2e/package.json',
      '"sharedFilesTouched" lacks an existing file the plan does not give to the leaf: e2e/src/seed/index.ts',
      '"sharedFilesTouched" lacks an existing file the plan does not give to the leaf: e2e/src/seed/old.ts',
    ],
  )
})

test("the report names the pull request GitHub has for the leaf's branch", () => {
  const report = buildReportOfNc1435()
  assert.deepEqual(listProblems(report, { pullRequestUrl: null }), [
    `the leaf's branch has no pull request on GitHub: open the draft PR before the report, or, when you cannot open it, say why in "stoppedBeforePr" and ask the developer what to do in "questions"`,
  ])
  const { prUrl: _prUrl, ...reportWithoutPrUrl } = report
  assert.deepEqual(listProblems(reportWithoutPrUrl), [
    '"prUrl" is absent, and the pull request of the leaf\'s branch is https://github.com/example-org/navixis/pull/2105',
  ])
  assert.deepEqual(
    listProblems(report, {
      pullRequestUrl: "https://github.com/example-org/navixis/pull/2104",
    }),
    [
      '"prUrl" is https://github.com/example-org/navixis/pull/2105, and the pull request of the leaf\'s branch is https://github.com/example-org/navixis/pull/2104',
    ],
  )
})

test("an agent that cannot open its pull request reports why, with a question and without the findings of the steps it did not reach", () => {
  const { prUrl, ...reportWithoutPrUrl } = buildReportOfNc1435()
  const reportStoppedBeforePr = {
    ...reportWithoutPrUrl,
    stoppedBeforePr:
      "pr-tree gate refuses: the lint of e2e runs on a file of another package",
    questions: [
      {
        id: "q1",
        text: "The gate lints a file of another package with e2e's rules. Open the PR anyway?",
        options: ["Open it on the hand-run lint", "Leave that file out"],
        excerpts: [
          {
            label: "What the gate prints",
            text: "lint: 2 errors in packages/pure/src/units.ts",
          },
        ],
      },
    ],
  }
  assert.deepEqual(
    listProblems(reportStoppedBeforePr, {
      pullRequestUrl: null,
      acceptedFindings: { simplify: null, review: null },
    }),
    [],
  )
  assert.deepEqual(
    listProblems({ ...reportStoppedBeforePr, prUrl, questions: [] }),
    [
      '"prUrl" and "stoppedBeforePr" are both given: a report names its pull request, or says why it has none',
      '"stoppedBeforePr" is given, and the leaf\'s branch has a pull request: https://github.com/example-org/navixis/pull/2105',
      '"stoppedBeforePr" is given without a question: ask the developer what to do in "questions"',
      'the review finding "countHistoryRowsBySeedSerialNumber has no test." is left to the question "q2", which "questions" does not hold',
    ],
  )
})

test("a report may name a moved file under its old path too", () => {
  const report = buildReportOfNc1435()
  const movedFile = {
    path: "e2e/src/seed/history/leftovers.ts",
    previousPath: "e2e/src/seed/leftovers.ts",
    change: /** @type {const} */ ("renamed"),
    addedLines: 0,
  }
  const listProblemsOfMove = (/** @type {string[]} */ pathsNamed) =>
    listProblems(
      {
        ...report,
        filesTouched: [...report.filesTouched, ...pathsNamed],
        sharedFilesTouched: [
          ...report.sharedFilesTouched,
          { path: movedFile.path, why: "moved beside the history seed" },
        ],
      },
      { changedFiles: [...NC_1435_GIT_FACTS.changedFiles, movedFile] },
    )
  assert.deepEqual(
    listProblemsOfMove([movedFile.path, movedFile.previousPath]),
    [],
  )
  assert.deepEqual(listProblemsOfMove([movedFile.path]), [])
  assert.deepEqual(listProblemsOfMove([movedFile.previousPath]), [
    '"filesTouched" lacks a file of the diff: e2e/src/seed/history/leftovers.ts',
  ])
})

test("the report waits for the findings files, names the existing files it touched outside the plan, and gives the moved lines the agent declared and the developer's acceptance of its size", () => {
  const report = buildReportOfNc1435()
  assert.deepEqual(
    listProblems(report, {
      acceptedFindings: { simplify: null, review: null },
    }),
    [
      "no findings file was accepted for simplify: register it first (pr-tree findings simplify <file>)",
      "no findings file was accepted for review: register it first (pr-tree findings review <file>)",
    ],
  )
  const sharedFile = "e2e/src/seed/index.ts"
  assert.deepEqual(
    listProblems(
      {
        ...report,
        filesTouched: [...report.filesTouched, sharedFile],
        sharedFilesTouched: [
          { path: sharedFile, why: "Exports the new module." },
        ],
        movedLines: 60,
      },
      {
        declaredMovedLines: 60,
        changedFiles: [
          ...NC_1435_GIT_FACTS.changedFiles,
          { path: sharedFile, change: "modified", addedLines: 0 },
        ],
      },
    ),
    [],
  )
  // Lines declared as moved before the gate, and left out of the report.
  assert.deepEqual(listProblems(report, { declaredMovedLines: 60 }), [
    '"movedLines" is absent, and 60 line(s) were declared as only moved before the gate (pr-tree lines --moved <n>)',
  ])

  // A size over the limit the developer accepted: the report repeats their words.
  const sizeAcceptanceWords = "ok for 442, the fix belongs here"
  assert.deepEqual(
    listProblems(
      { ...report, overLimitAcceptance: sizeAcceptanceWords },
      { sizeAcceptanceWords },
    ),
    [],
  )
  assert.deepEqual(
    listProblems(
      { ...report, overLimitAcceptance: "ok for 442" },
      { sizeAcceptanceWords },
    ),
    [
      '"overLimitAcceptance" must repeat the developer\'s words recorded before the gate (pr-tree lines --accepted), as they are: "ok for 442, the fix belongs here"',
    ],
  )
  assert.equal(listProblems(report, { sizeAcceptanceWords }).length, 1)
  assert.deepEqual(
    listProblems({ ...report, overLimitAcceptance: sizeAcceptanceWords }),
    [
      '"overLimitAcceptance" is given, and no acceptance of the size over the limit was recorded before the gate (pr-tree lines --accepted "<the developer\'s words>")',
    ],
  )
})

test("a question shows what its leaf's kind asks for, names registered images, and ties what it shows to options it has", () => {
  const report = buildReportOfNc1435()
  const [question] = report.questions
  const { excerpts: _excerpts, ...questionWithoutEvidence } = question
  assert.deepEqual(
    listProblems({
      ...report,
      questions: [questionWithoutEvidence, report.questions[1]],
    }),
    [
      `the question "q1" quotes nothing: its leaf has no screen, so give in "excerpts", without "option", the text that lets the developer decide: the code concerned, a route's answer before and after, the output of a test or of a command`,
    ],
  )

  const screenLeaf = buildLeaf({
    id: "3",
    kind: "ui",
    owns: [...NC_1435_OWNED_FILES],
  })
  /** @param {object} evidence what the first question shows */
  const listProblemsOfScreenQuestion = (evidence) =>
    listProblems(
      {
        ...report,
        questions: [
          { ...questionWithoutEvidence, ...evidence },
          { ...report.questions[1], ...EVIDENCE_OF_SCREEN_QUESTION },
        ],
      },
      { leaf: screenLeaf, registeredQuestionImages: ["week-on-phone.png"] },
    )
  assert.deepEqual(
    listProblemsOfScreenQuestion(EVIDENCE_OF_SCREEN_QUESTION),
    [],
  )
  // What illustrates an option, and a link that is not to the design, do not show the
  // situation.
  assert.deepEqual(
    listProblemsOfScreenQuestion({
      excerpts: question.excerpts,
      images: [
        { label: "With 12 columns", file: "week-on-phone.png", option: 1 },
        { label: "With 6 columns", file: "six-columns.png", option: 3 },
      ],
      links: [
        {
          label: "The thread",
          url: "https://github.com/example-org/navixis/pull/2105#discussion_r1",
        },
      ],
    }),
    [
      'the question "q1" shows no image of the screen as it is today: its leaf has a screen, so register one (pr-tree capture question <image>) and name it in "images", without "option"',
      'the question "q1" has no link to the design it is about: its leaf has a screen, so give one in "links", with "kind": "design"',
      'the question "q1" shows the image "six-columns.png", which is not registered for the leaf: register it first (pr-tree capture question <image>), then name it by its file name',
      'the question "q1" ties "With 6 columns" to the option 3, and its options are numbered from 0 to 2',
    ],
  )
  // The page makes a link of each address: only a web address is taken.
  assert.deepEqual(
    listProblemsOfScreenQuestion({
      links: [{ label: "Design", url: "javascript:alert(1)", kind: "drawing" }],
      excerpts: [{ label: "The grid", text: "", option: -1 }],
      images: [{ file: "week-on-phone.png" }],
    }),
    [
      '"questions[0].links[0].url" must be a web address that starts with http:// or https://',
      '"questions[0].links[0].kind" must be one of design',
      '"questions[0].excerpts[0].text" must be a non-empty text',
      '"questions[0].excerpts[0].option" must be a whole number',
      '"questions[0].images[0].label" is missing',
    ],
  )
})

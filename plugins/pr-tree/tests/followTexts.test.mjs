// @ts-check
// What the Follow view says of a step, of a leaf and of a drift, composed from the facts
// of the state in the reader's language.
import assert from "node:assert/strict"
import { test } from "node:test"
import { buildTranslate } from "../scripts/page/pageTexts.mjs"
import {
  describeDrift,
  describeEmptyQueue,
  describeLeafStatus,
  findIntegrationStatus,
  findNodeInState,
} from "../scripts/page/scripts/followCompose.mjs"
import {
  describeProofLine,
  formatTimeForReader,
} from "../scripts/page/scripts/followProof.mjs"
import { buildFollowedState } from "./support/followPageFixtures.mjs"

process.env.TZ = "UTC"

const FRENCH = buildTranslate("fr")
const ENGLISH = buildTranslate("en")
const LABEL_OF_STEP = {
  code: "Code et tests",
  review: "Revue de code",
  pr: "PR",
}

/**
 * The proof line of a step of a leaf, in French, without how it is proven.
 * @param {string} stepId
 * @param {import("../scripts/lib/computeState.mjs").StepStateName} state
 * @param {object} facts
 * @param {"leaf" | "integration"} [checklist]
 */
const describeSeen = (stepId, state, facts, checklist = "leaf") =>
  describeProofLine(
    {
      id: stepId,
      state,
      proof: "github",
      level: "observed",
      at: null,
      facts: /** @type {any} */ (facts),
    },
    {
      checklist,
      doneBy: "agent",
      words: {
        translate: FRENCH,
        formatTime: (isoTime) => formatTimeForReader(isoTime, "fr"),
        formatNumber: (value) => value.toLocaleString("fr"),
      },
    },
  ).replace("Preuve par GitHub · ", "")

test("a proof line says how the step is proven, who attested it, and nothing more while nothing was seen", () => {
  /** @type {import("../scripts/lib/computeState.mjs").StepState} */
  const waiting = {
    id: "orchestrator-check",
    state: "waiting",
    proof: "file",
    level: "attested",
    at: null,
    facts: {},
  }
  const words = {
    translate: ENGLISH,
    formatTime: () => "",
    formatNumber: String,
  }
  assert.equal(
    describeProofLine(waiting, {
      checklist: "leaf",
      doneBy: "orchestrator",
      words,
    }),
    "Proof by file, attested by the orchestrator",
  )
  assert.equal(
    describeProofLine(
      { ...waiting, id: "branch", proof: "git", level: "observed" },
      { checklist: "integration", doneBy: "", words },
    ),
    "Proof by git",
  )
})

test("a command step says what passed, what failed, what is to run again and what was skipped", () => {
  const run = {
    commands: ["pnpm test", "pnpm lint"],
    skippedCommands: [],
    seconds: 41.6,
  }
  assert.deepEqual(
    [
      describeSeen("checks", "done", run),
      describeSeen("setup", "done", { ...run, skippedCommands: ["oxlint"] }),
      describeSeen("smoke", "failed", { ...run, failedCommand: "pnpm seed" }),
      describeSeen("checks", "waiting", { ...run, commitsSince: 2 }),
      describeSeen("checks", "waiting", { ...run, commitsSince: 0 }),
    ],
    [
      "commandes réussies : 2, en 42 s",
      "commandes réussies : 2, en 42 s · sautées : 1",
      "en échec : pnpm seed",
      "à relancer · commits depuis le dernier passage : 2",
      "aucune commande lancée : toutes sautées, ce qui n'est pas un succès",
    ],
  )
})

test("the steps an agent proves by its files and its branch say what was counted", () => {
  const code = {
    commits: 3,
    lines: 162,
    rawLines: 162,
    weightedShares: [],
    movedLines: 0,
    target: 300,
    limit: 400,
    excluded: [],
  }
  const sizeAccepted = {
    acceptedLines: 442,
    acceptedLineKind: "weighted",
    acceptedWords: "ok pour 442, le correctif va dans cette PR",
    acceptedAt: "2026-12-04T09:00:00.000Z",
  }
  assert.deepEqual(
    [
      describeSeen("captures-before", "done", { captures: ["week.png"] }),
      describeSeen("code", "done", code),
      describeSeen("code", "done", {
        ...code,
        movedLines: 60,
        excluded: ["**/*.css"],
      }),
      describeSeen("code", "done", {
        ...code,
        lines: 442,
        ...sizeAccepted,
        isWithinAcceptedSize: true,
      }),
      describeSeen("code", "failed", {
        ...code,
        lines: 450,
        ...sizeAccepted,
        isWithinAcceptedSize: false,
      }),
      describeSeen("code", "done", {
        ...code,
        lines: 335,
        rawLines: 445,
        weightedShares: [
          { weight: 0.5, rawLines: 220 },
          { weight: 0, rawLines: 3 },
        ],
      }),
      describeSeen("code", "failed", {
        ...code,
        lines: 450,
        ...sizeAccepted,
        acceptedLineKind: "raw",
        isWithinAcceptedSize: false,
      }),
      describeSeen("simplify", "done", { kept: 1, skipped: 0, questions: 2 }),
      describeSeen("review", "failed", { problems: ["a commit is gone"] }),
      describeSeen("report", "done", { questions: 2, diffLines: 162 }),
      describeSeen("captures-pr", "done", {
        images: 2,
        isRegressionProofRequired: false,
      }),
      describeSeen("captures-pr", "waiting", {
        images: 0,
        isRegressionProofRequired: true,
      }),
      describeSeen("captures-pr", "done", {
        images: 2,
        isRegressionProofRequired: true,
        regressionPairs: 3,
        differingPixels: 0,
      }),
    ],
    [
      "captures : 1, prises avant le premier fichier modifié",
      "commits : 3 · 162 lignes sur 300 (limite 400)",
      "commits : 3 · 162 lignes sur 300 (limite 400) · dont 60 déplacées · sans **/*.css",
      "commits : 3 · 442 lignes sur 300 (limite 400) · au-dessus de la limite, accepté par toi jusqu'à 442 lignes : « ok pour 442, le correctif va dans cette PR »",
      "commits : 3 · 450 lignes sur 300 (limite 400) · a dépassé les 442 lignes que tu avais acceptées",
      "commits : 3 · 335 lignes pondérées sur 300 (limite 400) · 445 brutes, dont 220 à 0,5, 3 à 0",
      "commits : 3 · 450 lignes sur 300 (limite 400) · a dépassé les 442 lignes brutes que tu avais acceptées",
      "constats retenus : 1, un commit chacun · écartés : 0 · laissés en question : 2 · commits recoupés",
      "a commit is gone",
      "questions pour toi : 2 · 162 lignes",
      "images dans la description : 2",
      "images dans la description : 0 · la preuve de non-régression demandée par le plan n'est pas dans le rapport",
      "images dans la description : 2 · paires avant / après : 3, pixels différents : 0, selon l'agent",
    ],
  )
})

test("one line of code is counted in the singular, in both languages", () => {
  /** @param {import("../scripts/page/pageTexts.mjs").Translate} translate */
  const describeOneLine = (translate) =>
    [
      {
        id: "code",
        facts: {
          commits: 1,
          lines: 1,
          rawLines: 1,
          weightedShares: [],
          movedLines: 1,
          target: 300,
          limit: 400,
          excluded: [],
        },
      },
      { id: "report", facts: { questions: 0, diffLines: 1 } },
    ].map(({ id, facts }) =>
      describeProofLine(
        {
          id,
          state: "done",
          proof: "github",
          level: "observed",
          at: null,
          facts: /** @type {any} */ (facts),
        },
        {
          checklist: "leaf",
          doneBy: "agent",
          words: {
            translate,
            formatTime: (isoTime) => isoTime,
            formatNumber: String,
          },
        },
      ).replace(/^[^·]+· /, ""),
    )
  assert.deepEqual(describeOneLine(FRENCH), [
    "commits : 1 · 1 ligne sur 300 (limite 400) · dont 1 déplacée",
    "questions pour toi : 0 · 1 ligne",
  ])
  assert.deepEqual(describeOneLine(ENGLISH), [
    "commits: 1 · 1 line of 300 (limit 400) · of which 1 moved",
    "questions for you: 0 · 1 line",
  ])
})

test("the pull request step says where the pull request stands, and what keeps it from being done", () => {
  const draft = {
    number: 2105,
    prState: "open",
    isDraft: true,
    base: "feature/NC-1520",
    expectedBases: ["feature/NC-1520", "NC-1520-types"],
    wasOpenedAsDraft: true,
    selfReviews: 1,
    isSelfReviewRequired: true,
    resolvedThreads: 5,
    openThreadUrls: ["https://example.com/1"],
  }
  assert.deepEqual(
    [
      describeSeen("pr", "done", draft),
      describeSeen("pr", "waiting", { ...draft, selfReviews: 0 }),
      describeSeen("pr", "waiting", {
        ...draft,
        selfReviews: 0,
        isSelfReviewRequired: false,
        wasOpenedAsDraft: false,
        isDraft: false,
      }),
      describeSeen("pr", "failed", {
        ...draft,
        base: "main",
        prState: "closed",
      }),
      describeSeen("pr", "done", { ...draft, prState: "merged" }).split(
        " · ",
      )[0],
    ],
    [
      "#2105 brouillon, vers feature/NC-1520 · auto-relectures : 1 · fils résolus : 5, ouverts : 1",
      "#2105 brouillon, vers feature/NC-1520 · son auteur ne l'a pas relue",
      "#2105 prête, vers feature/NC-1520 · elle n'a pas été ouverte en brouillon",
      "#2105 fermée sans être mergée, vers main · elle doit viser feature/NC-1520 ou NC-1520-types",
      "#2105 mergée, vers feature/NC-1520",
    ],
  )
})

test("the checks, the review and the merge say what GitHub shows of each", () => {
  const checks = {
    passed: ["lint"],
    skipped: ["deploy"],
    running: [],
    cancelled: [],
    failed: [],
  }
  const review = {
    isDraft: true,
    isLastPushKnown: false,
    wasPushedAfterReview: false,
  }
  const ready = {
    ...review,
    isDraft: false,
    reviewedAt: "2026-11-26T14:28:02Z",
  }
  const merge = { waitsForLeaves: [], waitsForNewBase: false }
  assert.deepEqual(
    [
      describeSeen("ci", "waiting", { ...checks, passed: [], skipped: [] }),
      describeSeen("ci", "done", checks),
      describeSeen("ci", "cancelled", { ...checks, cancelled: ["storybook"] }),
      describeSeen("ci", "failed", {
        ...checks,
        failed: ["tests", "build"],
        cancelled: ["storybook"],
        running: ["e2e"],
      }),
      describeSeen("developer-review", "waiting", review),
      describeSeen("developer-review", "yours", { ...review, isDraft: false }),
      describeSeen("developer-review", "done", ready),
      describeSeen("developer-review", "done", {
        ...review,
        isLastPushKnown: true,
      }),
      describeSeen("developer-review", "yours", {
        ...ready,
        wasPushedAfterReview: true,
      }),
      describeSeen("merged", "done", {
        ...merge,
        mergedAt: "2026-11-26T15:00:00Z",
      }),
      describeSeen("merged", "yours", merge),
      describeSeen("merged", "waiting", merge),
      describeSeen("merged", "waiting", {
        waitsForLeaves: ["4.1", "4.3"],
        waitsForNewBase: true,
      }),
    ],
    [
      "aucun check sur le dernier commit de la PR",
      "réussis : 1, sautés : 1",
      "annulés : storybook (rien n'a échoué : à relancer) · réussis : 1, sautés : 1",
      "en échec : tests, build · annulés : storybook · en cours : e2e · réussis : 1, sautés : 1",
      "la PR est en brouillon",
      "la PR a été ouverte prête, ce qui n'est pas une relecture : repasse-la en brouillon · l'agent a rendu son rapport : relis-la sur GitHub, puis marque-la prête",
      "marquée prête le 26/11/2026 14:28:02 · les pushes qui ont suivi n'ont pas pu être lus",
      "mergée sans avoir été marquée prête",
      "un push est arrivé après qu'elle a été marquée prête : repasse-la en brouillon, puis marque-la prête une fois relue",
      "mergée le 26/11/2026 15:00:00",
      "peut être mergée maintenant",
      "pas mergée",
      "attend les feuilles 4.1, 4.3 · sa PR vise encore la branche de la feuille sur laquelle elle est empilée · pas mergée",
    ],
  )
})

test("with a label as the sign of review, the review step names the label", () => {
  const review = {
    isDraft: true,
    reviewedLabel: "reviewed",
    isReviewed: false,
    isLastPushKnown: true,
    wasPushedAfterReview: false,
  }
  assert.deepEqual(
    [
      describeSeen("developer-review", "yours", review),
      describeSeen("developer-review", "done", {
        ...review,
        reviewedAt: "2026-11-26T14:28:02Z",
      }),
      describeSeen("developer-review", "done", review),
      describeSeen("developer-review", "done", { ...review, isReviewed: true }),
      describeSeen("developer-review", "yours", {
        ...review,
        wasPushedAfterReview: true,
      }),
    ],
    [
      "la PR n'a pas l'étiquette « reviewed » · l'agent a rendu son rapport : relis-la sur GitHub, puis pose l'étiquette « reviewed »",
      "étiquette « reviewed » posée le 26/11/2026 14:28:02",
      "mergée sans l'étiquette « reviewed »",
      "étiquette « reviewed » posée",
      "un push est arrivé après la pose de l'étiquette « reviewed » : retire-la, puis remets-la une fois relue",
    ],
  )
})

test("the steps of a feature branch say its leaves, its pull request, its checks and its merge", () => {
  const pullRequest = {
    number: 2140,
    prState: "open",
    isDraft: false,
    base: "main",
    mainBranch: "main",
  }
  assert.deepEqual(
    [
      describeSeen(
        "leaves-merged",
        "waiting",
        { merged: 3, total: 5 },
        "integration",
      ),
      describeSeen("pr", "done", pullRequest, "integration"),
      describeSeen(
        "pr",
        "failed",
        { ...pullRequest, base: "develop" },
        "integration",
      ),
      describeSeen(
        "ci",
        "running",
        {
          passed: [],
          skipped: [],
          running: ["tests"],
          cancelled: [],
          failed: [],
        },
        "integration",
      ),
      describeSeen(
        "merged",
        "done",
        { mergedAt: "2026-11-28T09:30:00Z" },
        "integration",
      ),
    ],
    [
      "3 / 5",
      "#2140 prête, vers main",
      "#2140 prête, vers develop · elle doit viser main",
      "en cours : tests · réussis : 0, sautés : 0",
      "mergée le 28/11/2026 09:30:00",
    ],
  )
})

test("each kind of drift is said in one line", () => {
  /**
   * @param {import("../scripts/lib/drift.mjs").DriftKind} kind
   * @param {object} facts
   */
  const describe = (kind, facts) =>
    describeDrift(
      { leaf: "4.2", kind, facts: /** @type {any} */ (facts) },
      LABEL_OF_STEP,
      FRENCH,
    )
  const size = { lines: 320, target: 300, limit: 400 }
  assert.deepEqual(
    [
      describe("file-outside-plan", { paths: ["a.ts", "b.ts"] }),
      describe("file-of-another-leaf", {
        paths: ["a.ts"],
        ownerLeafIds: ["4.1"],
      }),
      describe("over-estimate", { lines: 176, estimate: 100 }),
      describe("over-target", size),
      describe("over-target", { ...size, reason: "one table" }),
      describe("over-limit", { lines: 420, limit: 400 }),
      describe("over-limit", {
        lines: 420,
        limit: 400,
        acceptedLines: 420,
        acceptedLineKind: "weighted",
        acceptedWords: "ok pour 420",
      }),
      describe("over-limit", {
        lines: 420,
        limit: 400,
        acceptedLines: 480,
        acceptedLineKind: "raw",
        acceptedWords: "ok pour 480",
      }),
      describe("wrong-base", {
        base: "main",
        expectedBases: ["feature/NC-1520", "NC-1520-types"],
      }),
      describe("not-a-draft", {}),
      describe("step-out-of-order", {
        laterDoneStep: "pr",
        skippedSteps: ["code", "review"],
      }),
      describe("commit-format", {
        commitPattern: "^feat",
        subjectsOffPattern: ["wip"],
        forbiddenTrailers: [],
        subjectsWithForbiddenTrailer: [],
      }),
      describe("commit-format", {
        subjectsOffPattern: [],
        forbiddenTrailers: ["Co-Authored-By"],
        subjectsWithForbiddenTrailer: ["feat: a", "feat: b"],
      }),
      describe("changed-after-ready", {}),
      describe("plan-changed", {
        changedFields: ["owns", "needs"],
        isNewLeaf: false,
      }),
      describe("plan-changed", { changedFields: [], isNewLeaf: true }),
      describe("stack-too-deep", { base: "NC-1520-day", stackedLeafId: "4.3" }),
    ],
    [
      "fichiers que le plan ne donne à aucune feuille : a.ts, b.ts",
      "fichiers d'une autre feuille : a.ts (feuille 4.1)",
      "176 lignes, plus de 1,5 fois les 100 estimées par le plan",
      "320 lignes, au-dessus de la cible de 300 et sous la limite de 400 · l'agent n'a pas donné de raison",
      "320 lignes, au-dessus de la cible de 300 et sous la limite de 400 · raison de l'agent : one table",
      "420 lignes, au-dessus de la limite de 400",
      "420 lignes, au-dessus de la limite de 400 · accepté par toi jusqu'à 420 lignes : « ok pour 420 »",
      "420 lignes, au-dessus de la limite de 400 · accepté par toi jusqu'à 480 lignes brutes : « ok pour 480 »",
      "sa PR vise main ; elle doit viser feature/NC-1520 ou NC-1520-types",
      "sa PR a été ouverte prête, pas en brouillon",
      "« PR » est faite alors qu'une étape précédente ne l'est pas : Code et tests, Revue de code",
      'sujets de commit qui ne suivent pas ^feat : "wip"',
      'commits avec une mention interdite (Co-Authored-By) : "feat: a", "feat: b"',
      "un push est arrivé sur sa PR après ta relecture",
      "sa fiche dans le plan a changé depuis l'approbation : owns, needs",
      "le plan n'avait pas cette feuille quand il a été approuvé",
      "sa PR vise NC-1520-day, la branche de la feuille 4.3, elle-même empilée",
    ],
  )
})

test("a leaf's status is said in words, with the step that fails or runs and the leaves it needs", () => {
  /**
   * @param {string} status
   * @param {object} [leaf]
   */
  const describe = (status, leaf = {}) =>
    describeLeafStatus(
      /** @type {any} */ ({ status, steps: [], needs: [], ...leaf }),
      LABEL_OF_STEP,
      ENGLISH,
    )
  assert.deepEqual(
    [
      ...[
        "merged",
        "mergeable",
        "to-review",
        "ready",
        "reported",
        "launchable",
        "planned",
      ].map((status) => describe(status)),
      describe("failed", { steps: [{ id: "code", state: "failed" }] }),
      describe("running", {
        steps: [
          { id: "code", state: "done" },
          { id: "review", state: "running" },
        ],
      }),
      describe("running", { steps: [{ id: "code", state: "waiting" }] }),
      describe("blocked", {
        needs: [
          { leaf: "4.1", met: false },
          { leaf: "4.2", met: true },
          { leaf: "4.3", met: false },
        ],
      }),
    ],
    [
      "Merged",
      "Ready to merge",
      "To review",
      "Reviewed",
      "Report received",
      "Ready to launch",
      "Planned",
      "Failed: Code et tests",
      "Running: Revue de code",
      "Agent at work",
      "Needs 4.1, 4.3",
    ],
  )
})

test("a feature branch is merged, to merge, failed or waiting; an empty queue says why; a node is found in the state", () => {
  /** @param {string[]} states of the five steps */
  const findStatus = (...states) =>
    findIntegrationStatus(
      /** @type {any} */ (states.map((state) => ({ state }))),
    )
  assert.deepEqual(
    [
      findStatus("done", "done", "done", "done", "done"),
      findStatus("done", "done", "done", "done", "yours"),
      findStatus("done", "done", "failed", "done", "waiting"),
      findStatus("done", "waiting", "waiting", "waiting", "waiting"),
    ],
    ["merged", "mergeable", "failed", "waiting"],
  )
  /** @param {object} counts */
  const describeQueue = (counts) =>
    describeEmptyQueue(/** @type {any} */ ({ counts }), FRENCH)
  assert.deepEqual(
    [
      describeQueue({ leaves: 3, merged: 3, running: 0 }),
      describeQueue({ leaves: 3, merged: 1, running: 1 }),
      describeQueue({ leaves: 3, merged: 1, running: 2 }),
      describeQueue({ leaves: 3, merged: 1, running: 0 }),
      describeQueue({ leaves: 0, merged: 0, running: 0 }),
    ],
    [
      "Tout est mergé.",
      "Rien ne t'attend. 1 agent travaille.",
      "Rien ne t'attend. 2 agents travaillent.",
      "Rien ne t'attend.",
      "Rien ne t'attend.",
    ],
  )

  const state = buildFollowedState()
  const [group] = state.groups
  assert.deepEqual(
    [
      findNodeInState(state, { kind: "leaf", id: "3" }),
      findNodeInState(state, { kind: "integration", branch: group.branch }),
      findNodeInState(state, { kind: "leaf", id: "9" }),
      findNodeInState(state, { kind: "integration", branch: "feature/gone" }),
      findNodeInState(state, null),
      findNodeInState(
        { ...state, groups: [{ ...group, kind: "main", integration: null }] },
        { kind: "integration", branch: group.branch },
      ),
    ],
    [{ leaf: group.leaves[1], group }, { group }, null, null, null, null],
  )
})

test("the orchestrator's check shows what it read, and the note it left", () => {
  const seen = describeSeen("orchestrator-check", "done", {
    riskyDiffsRead: 1,
    drawingDepartures: 0,
    note: "The lockfile is untouched.",
  })
  assert.ok(seen.endsWith(" · The lockfile is untouched."), seen)
})

// @ts-check
// pr-tree wait run as a process, the developer's review comments it wakes on, those of
// one submitted review together, and the remote read again with each poll of GitHub.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import {
  buildReviewComment,
  buildThreadOfComments,
  writeReviewThreadAnswers,
} from "./support/githubFixtures.mjs"
import { createRepoWithLeafReadyForItsPullRequest } from "./support/reportedLeaf.mjs"

test("wait ends as soon as the queue holds an item the orchestrator was not shown, and on a timeout while it holds none", async (testContext) => {
  const { repo } = createRepoWithLeafReadyForItsPullRequest(testContext)
  /** @param {string[]} words what follows "pr-tree wait NC-1499" */
  const wait = (...words) => {
    const { exitCode, output, errorOutput } = repo.runPrTree(
      "",
      "wait",
      "NC-1499",
      ...words,
    )
    return `${exitCode} ${output}${errorOutput}`
  }
  const waitForAnInstant = () => wait("--timeout", "0.3", "--poll", "0.1")
  assert.deepEqual(
    [wait("--timeout", "soon"), wait("--poll", "0"), wait("--poll", " ")],
    [
      '2 --timeout takes a number of seconds from 0 to 86400: "soon" is none.\n',
      '2 --poll takes a number of seconds from 0.1 to 86400: "0" is none.\n',
      '2 --poll takes a number of seconds from 0.1 to 86400: " " is none.\n',
    ],
  )
  // No queue was printed yet: the wave to offer is new, and ends the wait at once.
  const waveToOffer =
    "offer-wave: free slots: 1 of 2, and nothing is picked; leaves that can be launched: 4.1\n   Do: ask the developer which to launch, 1 at most, or wait for their pick in the page; for a pick given in the chat: pr-tree inbox add NC-1499 --type wave-picked --leaves <leaf>,<leaf>\n"
  const queueHeading =
    "What waits for the orchestrator on NC-1499, in the order to do it:\n"
  assert.equal(
    wait("--timeout", "30", "--poll", "0.1"),
    `0 ${queueHeading}1. ${waveToOffer}`,
  )
  // Shown once, it waits for the developer's pick: it ends no other wait, and the
  // timeout reminds of it.
  const nothingNew =
    "0 Nothing new waits for the orchestrator on NC-1499 after 0.3 seconds."
  const shownAlready =
    "You were shown these already. Do what you can of them now, leave what waits for the developer, then run pr-tree wait NC-1499 again.\n"
  assert.equal(
    waitForAnInstant(),
    `${nothingNew}\n${queueHeading}1. ${waveToOffer}${shownAlready}`,
  )

  const waiting = repo.startPrTree(
    "",
    "wait",
    "NC-1499",
    "--timeout",
    "30",
    "--poll",
    "0.1",
  )
  /** @param {string} words the developer's */
  const correctPlan = (words) => {
    const added = repo.runPrTree(
      "",
      "inbox",
      "add",
      "NC-1499",
      "--type",
      "plan-correction",
      "--words",
      words,
    )
    assert.equal(added.exitCode, 0, added.errorOutput)
  }
  correctPlan("Split the leaf 4.1.")
  const { exitCode, output } = await waiting
  assert.equal(exitCode, 0)
  const correction =
    /^What waits for the orchestrator on NC-1499, in the order to do it:\n1\. apply-correction: the developer corrects the plan: « Split the leaf 4\.1\. »\n.*\n2\. offer-wave: /
  assert.match(output, correction)
  // A correction the orchestrator keeps for later ends no other wait either.
  assert.match(
    waitForAnInstant(),
    /^0 Nothing new waits .*\n.*\n1\. apply-correction: /,
  )

  // What `next` printed is shown too, and an item that left the queue is forgotten.
  correctPlan("Rename the leaf 4.2.")
  const [, itemOfFirstCorrection] =
    repo
      .runPrTree("", "next", "NC-1499")
      .output.match(/pr-tree inbox done NC-1499 (\S+)\n2\. apply-correction/) ??
    []
  assert.equal(
    repo.runPrTree("", "inbox", "done", "NC-1499", itemOfFirstCorrection)
      .exitCode,
    0,
  )
  assert.match(
    waitForAnInstant(),
    /^0 Nothing new waits .*\n.*\n1\. apply-correction: the developer corrects the plan: « Rename the leaf 4\.2\. »\n/,
  )

  // With nothing in the queue, the timeout says so in one line.
  assert.equal(repo.runPrTree("", "agents", "1").exitCode, 0)
  const [, itemOfSecondCorrection] =
    repo
      .runPrTree("", "next", "NC-1499")
      .output.match(/pr-tree inbox done NC-1499 (\S+)\n$/) ?? []
  assert.equal(
    repo.runPrTree("", "inbox", "done", "NC-1499", itemOfSecondCorrection)
      .exitCode,
    0,
  )
  assert.equal(
    waitForAnInstant(),
    `${nothingNew} Run pr-tree wait NC-1499 again.\n`,
  )
})

test("a reading of the state that asks GitHub reads the remote again", (testContext) => {
  const { repo } = createRepoWithLeafReadyForItsPullRequest(testContext)
  const remote = path.join(path.dirname(repo.root), "remote.git")
  repo.git("", "clone", "--quiet", "--bare", repo.root, remote)
  repo.git("", "remote", "add", "origin", remote)
  // A branch pushed from another clone.
  repo.git(remote, "branch", "NC-1521-from-elsewhere", "main")
  const hasFetchedBranch = () =>
    repo
      .git("", "branch", "--remotes", "--list", "origin/NC-1521-from-elsewhere")
      .includes("NC-1521-from-elsewhere")
  assert.equal(hasFetchedBranch(), false)
  assert.equal(repo.runPrTree("", "status", "NC-1499").exitCode, 0)
  assert.equal(hasFetchedBranch(), true)
})

test("wait ends on the developer's submitted review comments, all of a pull request in one item, until they are marked handled or an agent replies", async (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  // The review threads are asked at every reading of the state.
  const settingsFile = path.join(repo.root, ".pr-tree/settings.json")
  const settings = JSON.parse(fs.readFileSync(settingsFile, "utf8"))
  repo.write(".pr-tree/settings.json", {
    ...settings,
    github: { ...settings.github, reviewCommentPollSeconds: 0 },
  })
  repo.commitAll("", "chore: read the review threads at every reading")
  // A finding of the developer's own review, written before the threads were watched.
  const oldFinding = buildReviewComment({
    id: "PRRC_1",
    text: "The hours overflow on a phone.",
    at: "2026-12-01T08:00:00Z",
  })
  writeReviewThreadAnswers(repo, {
    2105: [buildThreadOfComments([oldFinding])],
  })
  openPullRequestAndReport()
  assert.doesNotMatch(
    repo.runPrTree("", "next", "NC-1499").output,
    /review-comment/,
  )
  const question = buildReviewComment({
    id: "PRRC_2",
    text: "> 🤖 _AI-generated_\n\nTwo ways:\n1. Wrap the hours\n2. Hide them",
    at: "2026-12-01T08:05:00Z",
  })
  // The developer writes their review: until they submit it, nothing waits.
  /** @param {"PENDING" | "SUBMITTED"} state of the review the two comments are of */
  const buildCommentsOfReview = (state) => ({
    answer: buildReviewComment({
      id: "PRRC_3",
      text: "1",
      at: new Date().toISOString(),
      state,
    }),
    request: buildReviewComment({
      id: "PRRC_6",
      text: "Rename it to DayTimeline.",
      at: new Date().toISOString(),
      state,
    }),
  })
  /** @param {ReturnType<typeof buildCommentsOfReview>} commentsOfReview */
  const writeThreadsWithReview = ({ answer, request }) =>
    writeReviewThreadAnswers(repo, {
      2105: [
        buildThreadOfComments([oldFinding, question, answer]),
        buildThreadOfComments([request], false, {
          path: "services/frontend/src/dayTimeline.tsx",
          line: null,
          originalLine: null,
        }),
      ],
    })
  writeThreadsWithReview(buildCommentsOfReview("PENDING"))
  assert.doesNotMatch(
    repo.runPrTree("", "next", "NC-1499").output,
    /review-comment/,
  )

  const waiting = repo.startPrTree(
    "",
    "wait",
    "NC-1499",
    "--timeout",
    "30",
    "--poll",
    "0.1",
  )
  const { answer, request } = buildCommentsOfReview("SUBMITTED")
  writeThreadsWithReview({ answer, request })
  const { exitCode, output } = await waiting
  assert.equal(exitCode, 0)
  assert.match(
    output,
    new RegExp(
      [
        "^What waits for the orchestrator on NC-1499, in the order to do it:",
        "1\\. review-comment: the developer wrote 2 review comments on the pull request #2105 of the leaf 4\\.2",
        "   In services/frontend/src/dayTimeline\\.tsx, line 42: https://github\\.com/example-org/navixis/pull/2077#discussion_PRRC_1",
        "   Before: dev-account, 2026-12-01T08:00:00Z: « The hours overflow on a phone\\. »",
        "   Before: dev-account, 2026-12-01T08:05:00Z: « > 🤖 _AI-generated_",
        "     ",
        "     Two ways:",
        "     1\\. Wrap the hours",
        "     2\\. Hide them »",
        `   Comment PRRC_3: dev-account, ${answer.createdAt.replaceAll(".", "\\.")}: « 1 »`,
        "   In services/frontend/src/dayTimeline\\.tsx: https://github\\.com/example-org/navixis/pull/2077#discussion_PRRC_6",
        `   Comment PRRC_6: dev-account, ${request.createdAt.replaceAll(".", "\\.")}: « Rename it to DayTimeline\\. »`,
        '   Do: act on the 2 together\\. A question: answer it in its thread, with a comment that starts with « 🤖 »\\. The changes asked: give them all to ONE follow-up agent, never one agent per comment \\(one commit per comment is fine\\): pr-tree launch 4\\.2 --story NC-1499 --follow-up "<each change asked, with its thread>"\\. Then mark handled the comments you did not answer in their thread \\(those answered are left out by themselves\\): pr-tree review-comment done NC-1499 PRRC_3 PRRC_6',
        "2\\. offer-wave: ",
      ].join("\n"),
    ),
  )

  /** @param {string[]} commentIds */
  const markHandled = (...commentIds) => {
    const { exitCode, output, errorOutput } = repo.runPrTree(
      "",
      "review-comment",
      "done",
      "NC-1499",
      ...commentIds,
    )
    return `${exitCode} ${output}${errorOutput}`
  }
  assert.match(
    markHandled("PRRC_1", "PRRC_2"),
    /^2 No review comment PRRC_1, PRRC_2 waits for the orchestrator on NC-1499: /,
  )
  // The ids of the item, with one that does not wait: the others are marked.
  assert.equal(
    markHandled("PRRC_3", "PRRC_6", "PRRC_1"),
    "0 The review comments PRRC_3, PRRC_6 are handled.\nNot waiting, so left as they are (answered, resolved or handled already): PRRC_1.\n",
  )
  assert.match(
    markHandled("PRRC_3"),
    /^2 No review comment PRRC_3 waits for the orchestrator on NC-1499: /,
  )
  assert.doesNotMatch(
    repo.runPrTree("", "next", "NC-1499").output,
    /review-comment/,
  )

  // A second answer waits too, until the orchestrator replies in the thread.
  const secondAnswer = buildReviewComment({
    id: "PRRC_4",
    text: "Actually 2.",
    at: new Date().toISOString(),
  })
  const threadWithSecondAnswer = [oldFinding, question, answer, secondAnswer]
  writeReviewThreadAnswers(repo, {
    2105: [buildThreadOfComments(threadWithSecondAnswer)],
  })
  assert.match(
    repo.runPrTree("", "next", "NC-1499").output,
    /review-comment: the developer wrote a review comment on the pull request #2105 of the leaf 4\.2\n(.*\n)+ {3}Do: act on it\. .* pr-tree review-comment done NC-1499 PRRC_4\n/,
  )
  const reply = buildReviewComment({
    id: "PRRC_5",
    text: "🤖 Hidden in 4d5e6f7.",
    at: new Date().toISOString(),
  })
  const threadWithReply = [...threadWithSecondAnswer, reply]
  writeReviewThreadAnswers(repo, {
    2105: [buildThreadOfComments(threadWithReply)],
  })
  assert.doesNotMatch(
    repo.runPrTree("", "next", "NC-1499").output,
    /review-comment/,
  )

  // A comment that asks for nothing is marked handled alone.
  const thanks = buildReviewComment({
    id: "PRRC_7",
    text: "Thanks.",
    at: new Date().toISOString(),
  })
  writeReviewThreadAnswers(repo, {
    2105: [buildThreadOfComments([...threadWithReply, thanks])],
  })
  assert.equal(
    markHandled("PRRC_7"),
    "0 The review comment PRRC_7 is handled.\n",
  )
})

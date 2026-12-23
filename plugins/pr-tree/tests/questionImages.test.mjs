// @ts-check
// The images an agent shows with its questions: registered from the leaf's worktree,
// kept with the question once its report is accepted, and served to the page.
import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import { test } from "node:test"
import { listQuestionImages } from "../scripts/lib/captures.mjs"
import { readQuestions } from "../scripts/lib/questions.mjs"
import { createRepoWithLaunchedLeaf } from "./support/launchedLeaf.mjs"
import {
  ASKED_QUESTION,
  EVIDENCE_OF_SCREEN_QUESTION,
} from "./support/questionFixtures.mjs"
import { createRepoWithLeafReadyForItsPullRequest } from "./support/reportedLeaf.mjs"
import { startServerOfRepo } from "./support/runningServer.mjs"

test("capture question copies the images into the leaf's folder, beside those registered earlier", (testContext) => {
  const { repo, worktree, leafFolder } = createRepoWithLaunchedLeaf(testContext)
  const images = path.join(path.dirname(repo.root), "images")
  repo.write(path.join(images, "week.png"), "the week today")
  repo.write(path.join(images, "options/twelve.jpg"), "with 12 columns")
  repo.write(path.join(images, "notes.txt"), "not an image")
  assert.deepEqual(listQuestionImages(leafFolder), [])
  assert.deepEqual(repo.runPrTree(worktree, "capture", "question"), {
    exitCode: 2,
    output: "",
    errorOutput: "Usage: pr-tree capture question <folder or image>…\n",
  })
  assert.deepEqual(
    repo.runPrTree(
      worktree,
      "capture",
      "question",
      path.join(images, "notes.txt"),
      "missing.png",
    ),
    {
      exitCode: 2,
      output: "",
      errorOutput: `The images of questions are refused:\n- ${images}/notes.txt is not an image (.png, .jpg, .jpeg, .webp, .gif)\n- ${worktree}/missing.png does not exist\n`,
    },
  )
  assert.deepEqual(listQuestionImages(leafFolder), [])

  assert.deepEqual(repo.runPrTree(worktree, "capture", "question", images), {
    exitCode: 0,
    output:
      '2 image(s) registered for the questions of the leaf 4.2: twelve.jpg, week.png. In the report, a question shows one by naming it in its "images", by this file name.\n',
    errorOutput: "",
  })
  // An image registered again takes the place of the one of its name; the others stay.
  repo.write(path.join(worktree, "week.png"), "the week today, taken again")
  const imagesFolder = path.join(leafFolder, "captures/questions")
  assert.equal(
    repo.runPrTree(
      worktree,
      "capture",
      "question",
      "week.png",
      path.join(imagesFolder, "twelve.jpg"),
    ).exitCode,
    0,
  )
  assert.deepEqual(
    listQuestionImages(leafFolder).map((file) => [
      file,
      fs.readFileSync(path.join(imagesFolder, file), "utf8"),
    ]),
    [
      ["twelve.jpg", "with 12 columns"],
      ["week.png", "the week today, taken again"],
    ],
  )
})

test("an image registered for a leaf's questions is served to who carries the token, in a header or in the image's address", async (testContext) => {
  const { repo, worktree } = createRepoWithLaunchedLeaf(testContext)
  repo.write(path.join(worktree, "week.png"), "the week today")
  repo.write(path.join(worktree, "before.png"), "the week before")
  repo.runPrTree(worktree, "capture", "before", "before.png")
  repo.runPrTree(worktree, "capture", "question", "week.png")
  const server = await startServerOfRepo(testContext, repo)
  const address = "/api/plans/NC-1499/captures/4.2/questions/week.png"
  const image = {
    status: 200,
    contentType: "image/png",
    body: "the week today",
  }
  assert.deepEqual(await server.ask(address), image)
  // An <img> and a tab of its own send no header: the address carries the token.
  assert.deepEqual(
    await server.ask(`${address}?t=${server.token}`, { token: null }),
    image,
  )
  /** @param {Parameters<typeof server.ask>} request */
  const askForStatus = async (...request) =>
    (await server.ask(...request)).status
  assert.deepEqual(
    [
      await askForStatus(`${address}?t=another`, { token: null }),
      await askForStatus(address, { token: null }),
      await askForStatus(`${address}?t=${server.token}`, { token: "another" }),
      // Only an image's address may carry the token.
      await askForStatus(`/api/plans?t=${server.token}`, { token: null }),
    ],
    [401, 401, 401, 401],
  )
  assert.deepEqual(
    [
      await askForStatus("/api/plans/NC-1499/captures/4.2/questions/day.png"),
      // A "before" capture is not an image of the questions, nor the other way round.
      await askForStatus(
        "/api/plans/NC-1499/captures/4.2/questions/before.png",
      ),
      await askForStatus("/api/plans/NC-1499/captures/4.2/week.png"),
      await askForStatus("/api/plans/NC-1499/captures/4.2/before.png"),
      await askForStatus("/api/plans/NC-1499/captures/4.2/drafts/week.png"),
      await askForStatus(
        "/api/plans/NC-1499/captures/4.2/questions/week.png/more",
      ),
      await askForStatus(
        "/api/plans/NC-1499/captures/4.2/questions/..%2F..%2Fplan.json",
      ),
      await askForStatus("/api/plans/NC-1499/captures/4.1/questions/week.png"),
      await askForStatus("/api/plans/NC-1499/captures/9.9/questions/week.png"),
    ],
    [404, 404, 404, 200, 404, 404, 404, 404, 404],
  )
})

test("an accepted report's questions are kept with what they show", (testContext) => {
  const { repo, openPullRequestAndReport } =
    createRepoWithLeafReadyForItsPullRequest(testContext)
  const whatOptionsGive = {
    excerpts: [{ label: "With 12 columns", text: "12 columns", option: 1 }],
  }
  openPullRequestAndReport({
    questions: [{ ...ASKED_QUESTION, ...whatOptionsGive }],
  })
  const [{ images, links, excerpts }] = readQuestions(
    path.join(repo.root, ".pr-tree/local/plans/NC-1499"),
  )
  assert.deepEqual(
    { images, links, excerpts },
    { ...EVIDENCE_OF_SCREEN_QUESTION, ...whatOptionsGive },
  )
})

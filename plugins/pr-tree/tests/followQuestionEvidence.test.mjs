// @ts-check
// What an agent shows with a question, in the dialog of a leaf's questions: the images,
// the excerpts and the links under the question, and what each option gives in its card.
import assert from "node:assert/strict"
import { test } from "node:test"
import {
  buildFollowedStateWithQuestions,
  buildFollowPageData,
} from "./support/followPageFixtures.mjs"
import { openPage, readTexts } from "./support/pageDom.mjs"
import { buildQuestion } from "./support/questionFixtures.mjs"
import { buildServerStandIn, letThePageRead } from "./support/serverStandIn.mjs"

process.env.TZ = "UTC"

/** @typedef {import("../scripts/lib/questions.mjs").Question} Question */
/** @typedef {import("./support/pageDom.mjs").OpenedPage} OpenedPage */

/** @satisfies {Question} */
const QUESTION_OF_SCREEN = {
  ...buildQuestion("3/1", "open"),
  context: "The drawing shows the desktop only.",
  images: [
    { label: "Today, on a phone", file: "week on phone.png" },
    { label: "The drawing", file: "drawing.png" },
    { label: "With 12 columns", file: "twelve.png", option: 1 },
  ],
  excerpts: [
    { label: "The grid's columns", text: "const COLUMNS = 24\n" },
    { label: "The test, with 24", text: "✖ fits a phone", option: 0 },
  ],
  links: [
    {
      label: "Design of the week",
      url: "https://design.example.com/week",
      kind: "design",
    },
    {
      label: "Thread of the PR",
      url: "https://github.com/example-org/navixis/pull/2105#discussion_r1",
    },
  ],
}
const QUESTION_WITHOUT_EVIDENCE = {
  ...buildQuestion("3/2", "open"),
  text: "Where does the legend go?",
}

/**
 * @param {Element} container
 * @returns what each image of the container shows: where it is fetched from, what opens
 *   it whole, and its label
 */
const readImages = (container) =>
  [...container.querySelectorAll(".evidence-image")].map((figure) => {
    const link = figure.querySelector("a")
    return {
      label: figure.querySelector("figcaption")?.textContent,
      image: figure.querySelector("img")?.getAttribute("src") ?? null,
      alt: figure.querySelector("img")?.getAttribute("alt") ?? null,
      opens: link && [
        link.getAttribute("href"),
        link.getAttribute("target"),
        link.getAttribute("rel"),
      ],
      unseen: figure.querySelector(".evidence-image-unseen")?.textContent,
    }
  })

/** @param {Element} container */
const readExcerpts = (container) =>
  [...container.querySelectorAll(".evidence-excerpt")].map((figure) =>
    readTexts([...figure.children]),
  )

/**
 * @param {OpenedPage} page
 * @returns per option of the question shown, what its card shows of the agent's trial
 */
const readEvidenceOfOptions = (page) =>
  page.findAll(".answer-choice").map((choice) => ({
    images: readImages(choice).map(({ label }) => label),
    excerpts: readExcerpts(choice),
  }))

/** @param {string} file as an address names it */
const locateImage = (file) =>
  `/api/plans/NC-1499/captures/3/questions/${file}?t=the%20token`

test("the dialog shows, under a question, what its agent shows: images, excerpts and links; and in each option's card, what the agent's trial of it gave", async () => {
  const state = buildFollowedStateWithQuestions({
    3: [QUESTION_OF_SCREEN, QUESTION_WITHOUT_EVIDENCE],
    4: [],
  })
  const server = buildServerStandIn({ inboxAnswers: [] })
  const page = await openPage({
    pageData: buildFollowPageData({ state, token: "the token" }),
    fetch: server.fetch,
  })
  page.find('#queue [data-queue="answer"] button').click()
  const evidence = page.find(".question-evidence")
  assert.deepEqual(
    [
      // Between why the agent asks and the options.
      evidence.previousElementSibling?.className,
      evidence.nextElementSibling?.className,
      evidence.querySelector("h3")?.textContent,
      readImages(page.find(".evidence-images")),
      readExcerpts(evidence),
      evidence.querySelector("pre")?.getAttribute("tabindex"),
      page
        .findAll(".evidence-links a")
        .map((link) => [
          link.textContent,
          link.getAttribute("href"),
          link.getAttribute("target"),
          link.getAttribute("rel"),
        ]),
    ],
    [
      "question-context",
      "answer-choices",
      "Ce que l'agent te montre",
      [
        {
          label: "Today, on a phone",
          image: locateImage("week%20on%20phone.png"),
          alt: "Today, on a phone",
          opens: [locateImage("week%20on%20phone.png"), "_blank", "noopener"],
          unseen: undefined,
        },
        {
          label: "The drawing",
          image: locateImage("drawing.png"),
          alt: "The drawing",
          opens: [locateImage("drawing.png"), "_blank", "noopener"],
          unseen: undefined,
        },
      ],
      [["The grid's columns", "const COLUMNS = 24\n"]],
      "0",
      [
        [
          "Design of the week ↗",
          "https://design.example.com/week",
          "_blank",
          "noopener",
        ],
        [
          "Thread of the PR ↗",
          "https://github.com/example-org/navixis/pull/2105#discussion_r1",
          "_blank",
          "noopener",
        ],
      ],
    ],
  )
  assert.deepEqual(
    [
      readEvidenceOfOptions(page),
      page.find(".answer-choices > .evidence-trials-note").textContent,
    ],
    [
      [
        { images: [], excerpts: [["The test, with 24", "✖ fits a phone"]] },
        { images: ["With 12 columns"], excerpts: [] },
      ],
      "Ce qu'une option montre est un essai de l'agent sur sa branche : ce que ce choix donnerait, pas du code livré.",
    ],
  )

  // A state received draws the dialog again: the images it shows are put back, not
  // fetched again.
  const imagesShown = page.findAll("#questions-view img")
  server.sendState(state)
  await letThePageRead(page)
  assert.deepEqual(page.findAll("#questions-view img"), imagesShown)
  assert.equal(imagesShown.length, 3)

  // A question that shows nothing has no such block, and its options no trial.
  page.find('[data-question-step="3/2"]').click()
  assert.deepEqual(
    [
      page.findAll(".question-evidence, .answer-images, .evidence-trials-note")
        .length,
      readEvidenceOfOptions(page),
    ],
    [
      0,
      [
        { images: [], excerpts: [] },
        { images: [], excerpts: [] },
      ],
    ],
  )
})

test("a page written as a file names the images it cannot show", async () => {
  const page = await openPage({
    projectLanguage: "en",
    pageData: buildFollowPageData({
      state: buildFollowedStateWithQuestions({
        3: [
          {
            ...buildQuestion("3/1", "open"),
            images: [
              { label: "Today, on a phone", file: "week.png" },
              { label: "With 12 columns", file: "twelve.png", option: 1 },
            ],
          },
          {
            ...QUESTION_WITHOUT_EVIDENCE,
            links: [QUESTION_OF_SCREEN.links[0]],
          },
        ],
        4: [],
      }),
    }),
  })
  page.find('#queue [data-queue="answer"] button').click()
  const imageUnseen = {
    image: null,
    alt: null,
    opens: null,
    unseen: "Image shown in the page pr-tree serve gives",
  }
  assert.deepEqual(
    [
      readTexts([...page.find(".question-evidence").children]),
      readImages(page.find(".question-shown")),
      page.find(".evidence-trials-note").textContent,
    ],
    [
      [
        "What the agent shows you",
        "Image shown in the page pr-tree serve givesToday, on a phone",
      ],
      [
        { label: "Today, on a phone", ...imageUnseen },
        { label: "With 12 columns", ...imageUnseen },
      ],
      "What an option shows is a trial of the agent on its branch: what that choice would give, not delivered code.",
    ],
  )

  // Links alone are shown too.
  page.find('[data-question-step="3/2"]').click()
  assert.deepEqual(readTexts([...page.find(".question-evidence").children]), [
    "What the agent shows you",
    "Design of the week ↗",
  ])
})

// @ts-check
// A question a leaf's agent asked in its report, and the same once it is kept.
import path from "node:path"

/** As the agent writes it in its report. */
export const ASKED_QUESTION = {
  id: "q1",
  text: "Keep the 24 columns on a phone?",
  options: ["Yes", "No, 12"],
  recommended: 1,
}

/**
 * @param {string} id the leaf's id and the question's rank: "4.2/1"
 * @param {import("../../scripts/lib/questions.mjs").Question["status"]} status
 * @returns {import("../../scripts/lib/questions.mjs").Question} the question as it is
 *   kept, without an answer
 */
export const buildQuestion = (id, status) => ({
  id,
  leaf: id.split("/")[0],
  launchAt: "2026-11-27T08:02:11.000Z",
  askedAt: "2026-11-27T08:30:00.000Z",
  text: ASKED_QUESTION.text,
  options: ASKED_QUESTION.options,
  recommended: 1,
  status,
})

/** What a question of a leaf with a screen shows, as `pr-tree report` requires it. */
export const EVIDENCE_OF_SCREEN_QUESTION = {
  images: [{ label: "The week today, on a phone", file: "week-on-phone.png" }],
  links: [
    {
      label: "Design of the week",
      url: "https://design.example.com/week",
      kind: /** @type {const} */ ("design"),
    },
  ],
}

/**
 * Plays the agent of a leaf with a screen before it reports a question: registers the
 * image EVIDENCE_OF_SCREEN_QUESTION names.
 * @param {import("./temporaryRepo.mjs").TemporaryRepo} repo
 * @param {string} worktree the leaf's worktree
 */
export function registerImageOfScreenQuestion(repo, worktree) {
  const image = path.join(
    path.dirname(repo.root),
    EVIDENCE_OF_SCREEN_QUESTION.images[0].file,
  )
  repo.write(image, "the week on a phone")
  repo.runPrTree(worktree, "capture", "question", image)
}

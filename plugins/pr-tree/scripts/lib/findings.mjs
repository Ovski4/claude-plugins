// @ts-check
// The findings file of the steps "simplify" and "review": what the agent's review found,
// and what the agent did with each finding. A model writes it, so the step it proves is
// attested, not observed; what a script can cross-check is checked here: the reviewed
// diff is the leaf's own, and every kept finding has its own commit on the branch.
import path from "node:path"
import { keepProblems } from "./commandFailure.mjs"
import { keepAcceptedFile, readAcceptedFile } from "./jsonFiles.mjs"
import {
  checkJsonText,
  filledText,
  listOf,
  listRepeatedValues,
  objectOf,
  oneOf,
  optional,
  trueOrFalse,
  wholeNumber,
} from "./shape.mjs"

/** @typedef {"simplify" | "review"} FindingsStep */
/** @type {readonly FindingsStep[]} */
export const FINDINGS_STEPS = ["simplify", "review"]

/**
 * @typedef {object} Finding
 * @property {string} title one sentence
 * @property {"kept" | "skipped" | "question"} decision `kept`: applied, in a commit of
 *   its own. `skipped`: not applied. `question`: left to the developer.
 * @property {{ sha: string, subject: string }} [commit] required when kept: the commit
 *   that applies it
 * @property {string} [reason] required when skipped, unless `decidedInBrief`
 * @property {boolean} [decidedInBrief] skipped because the brief already decided the point
 * @property {string} [questionId] required when question: the id of a question of the
 *   agent's report, "q1"
 */
/**
 * @typedef {object} FindingsFile
 * @property {FindingsStep} step
 * @property {{ base: string, head: string }} target the diff that was reviewed, as two commits
 * @property {Finding[]} findings may be empty: a review that found nothing
 * @property {string} [note] e.g. "review angles merged for a 19-line diff"
 * @property {string} [reviewModel] the model the agent says its reviewers ran on, "opus";
 *   no script can see it
 * @property {{ head: string, findings: number }[]} [earlierReviews] written by the CLI
 *   only, in the file it keeps: for each review a later one was added to, the commit it
 *   ended on and how many findings the file held by then
 */

const FINDINGS_SHAPE = objectOf({
  step: oneOf(FINDINGS_STEPS),
  target: objectOf({ base: filledText, head: filledText }),
  findings: listOf(
    objectOf({
      title: filledText,
      decision: oneOf(["kept", "skipped", "question"]),
      commit: optional(objectOf({ sha: filledText, subject: filledText })),
      reason: optional(filledText),
      decidedInBrief: optional(trueOrFalse),
      questionId: optional(filledText),
    }),
  ),
  note: optional(filledText),
  reviewModel: optional(filledText),
  earlierReviews: optional(
    listOf(objectOf({ head: filledText, findings: wholeNumber })),
  ),
})

// Under this length a hash names too many commits to be trusted.
const SHORTEST_HASH_LENGTH = 7

/**
 * @param {string} fullHash
 * @param {string} givenHash whole or shortened, as a model copies it from `git log`
 */
const isSameCommit = (fullHash, givenHash) =>
  givenHash.length >= SHORTEST_HASH_LENGTH && fullHash.startsWith(givenHash)

/**
 * The commit of the leaf's branch a file names: by its hash, and by its subject when the
 * hash is gone, since a branch brought up to date with its base gets new hashes and
 * keeps its subjects.
 * @param {{ sha: string, subject: string }[]} branchCommits
 * @param {{ sha: string, subject: string }} namedCommit
 */
const findCommitOfBranch = (branchCommits, namedCommit) =>
  branchCommits.find((commit) => isSameCommit(commit.sha, namedCommit.sha)) ??
  branchCommits.find((commit) => commit.subject === namedCommit.subject)

/**
 * What a kept finding's commit does not hold: it must be on the leaf's branch, and no
 * other finding may name it.
 * @param {FindingsFile} findingsFile
 * @param {{ sha: string, subject: string }[]} branchCommits
 * @returns {string[]}
 */
export function listKeptCommitProblems(findingsFile, branchCommits) {
  /** @type {Map<string, number>} */
  const findingIndexByCommit = new Map()
  return findingsFile.findings.flatMap((finding, findingIndex) => {
    if (finding.decision !== "kept" || !finding.commit) return []
    const commit = findCommitOfBranch(branchCommits, finding.commit)
    if (!commit)
      return [
        `"findings[${findingIndex}].commit" is not on the leaf's branch: ${finding.commit.sha} "${finding.commit.subject}"`,
      ]
    const earlierFindingIndex = findingIndexByCommit.get(commit.sha)
    if (earlierFindingIndex !== undefined)
      return [
        `"findings[${findingIndex}].commit" is already the commit of "findings[${earlierFindingIndex}]": one commit per kept finding`,
      ]
    findingIndexByCommit.set(commit.sha, findingIndex)
    return []
  })
}

/**
 * The commits of the branch that the kept findings of a file name.
 * @param {FindingsFile} findingsFile
 * @param {{ sha: string, subject: string }[]} branchCommits
 * @returns {(string | undefined)[]} per finding, the hash of its commit; undefined for a
 *   finding that is not kept or whose commit is not on the branch
 */
const listCommitOfEachKeptFinding = (findingsFile, branchCommits) =>
  findingsFile.findings.map((finding) =>
    finding.decision === "kept" && finding.commit
      ? findCommitOfBranch(branchCommits, finding.commit)?.sha
      : undefined,
  )

/**
 * The commits of a leaf that no review saw: those that came after the last commit a
 * review had in its diff, and that are not the commit of a kept finding.
 * @param {{ sha: string, subject: string }[]} branchCommits oldest first
 * @param {FindingsFile[]} acceptedFindingsFiles those of the leaf's findings steps
 * @returns {{ sha: string, subject: string }[]} [] too when no accepted file names a
 *   commit of the branch as the end of its diff: nothing then tells what was reviewed
 */
export function listCommitsNoReviewSaw(branchCommits, acceptedFindingsFiles) {
  const lastReviewedIndex = Math.max(
    -1,
    ...acceptedFindingsFiles.map(({ target }) =>
      branchCommits.findIndex((commit) =>
        isSameCommit(commit.sha, target.head),
      ),
    ),
  )
  if (lastReviewedIndex === -1) return []
  const commitsOfKeptFindings = acceptedFindingsFiles.flatMap((findingsFile) =>
    listCommitOfEachKeptFinding(findingsFile, branchCommits),
  )
  return branchCommits
    .slice(lastReviewedIndex + 1)
    .filter((commit) => !commitsOfKeptFindings.includes(commit.sha))
}

/** @type {Record<Finding["decision"], (finding: Finding) => string | false>} */
const MISSING_FIELD_OF_DECISION = {
  kept: (finding) =>
    !finding.commit && '"commit" is required when the decision is kept',
  skipped: (finding) =>
    !finding.reason &&
    !finding.decidedInBrief &&
    '"reason" is required when the decision is skipped, unless "decidedInBrief" is true',
  question: (finding) =>
    !finding.questionId &&
    '"questionId" is required when the decision is question',
}

/**
 * @param {string} fileText what the agent wrote
 * @param {FindingsStep} registeredStep the step the agent registers the file for
 * @param {import("./gitFacts.mjs").LeafGitFacts} git
 * @param {FindingsFile | null} [findingsOfOtherStep] what was accepted for the other
 *   findings step of the leaf, whose kept commits this file may not name again
 * @param {FindingsFile | null} [findingsAcceptedBefore] what was accepted before for
 *   this step. A file whose `target.base` is the commit a review kept in it ended on is
 *   a review of what came since (a follow-up reviews its own commits): its findings are
 *   added to those the file held by that commit, so that the same file registered again
 *   replaces its own findings only
 * @returns {{ problems: string[], findingsFile: FindingsFile | null }} `findingsFile`:
 *   what to keep for the step, the earlier findings included when the file adds to
 *   them; null when the shape is wrong
 */
export function checkFindingsText(
  fileText,
  registeredStep,
  git,
  findingsOfOtherStep = null,
  findingsAcceptedBefore = null,
) {
  const { problems, content } = checkJsonText(fileText, FINDINGS_SHAPE)
  if (problems.length) return { problems, findingsFile: null }
  const writtenFile = /** @type {FindingsFile} */ (content)
  // The reviews the accepted file holds, oldest first, each with the commit of the
  // branch it ended on; one whose commit left the branch cannot be added to.
  const reviewsKept = (
    findingsAcceptedBefore
      ? [
          ...(findingsAcceptedBefore.earlierReviews ?? []),
          {
            head: findingsAcceptedBefore.target.head,
            findings: findingsAcceptedBefore.findings.length,
          },
        ].map((review) => ({ ...review, fileAddedTo: findingsAcceptedBefore }))
      : []
  ).flatMap((review) => {
    const endedOn = git.commits.find((commit) =>
      isSameCommit(commit.sha, review.head),
    )?.sha
    return endedOn === undefined ? [] : [{ ...review, endedOn }]
  })
  const reviewAddedTo = reviewsKept.findLast((review) =>
    isSameCommit(review.endedOn, writtenFile.target.base),
  )
  /** @type {FindingsFile} */
  const findingsFile = reviewAddedTo
    ? {
        ...writtenFile,
        target: {
          base: reviewAddedTo.fileAddedTo.target.base,
          head: writtenFile.target.head,
        },
        findings: [
          ...reviewAddedTo.fileAddedTo.findings.slice(
            0,
            reviewAddedTo.findings,
          ),
          ...writtenFile.findings,
        ],
        earlierReviews: reviewsKept
          .slice(0, reviewsKept.indexOf(reviewAddedTo) + 1)
          .map(({ head, findings }) => ({ head, findings })),
      }
    : writtenFile
  const commitsKeptByOtherStep = findingsOfOtherStep
    ? listCommitOfEachKeptFinding(findingsOfOtherStep, git.commits)
    : []
  return {
    findingsFile,
    problems: [
      ...keepProblems([
        findingsFile.step !== registeredStep &&
          `"step" is ${findingsFile.step}, and the file is registered for ${registeredStep}`,
        !isSameCommit(git.mergeBase, findingsFile.target.base) &&
          `"target.base" must be the commit the leaf's work starts from, ${git.mergeBase}${
            reviewsKept.length
              ? `, or the commit an accepted ${registeredStep} ended on, ${reviewsKept.map((review) => review.endedOn).join(" or ")}, for a review of what came since`
              : ""
          }: the review is run from the worktree, on the leaf's own diff`,
        !git.commits.some((commit) =>
          isSameCommit(commit.sha, findingsFile.target.head),
        ) && '"target.head" must be a commit of the leaf\'s branch',
        ...findingsFile.findings.map((finding, findingIndex) => {
          const missingField =
            MISSING_FIELD_OF_DECISION[finding.decision](finding)
          return missingField && `"findings[${findingIndex}]": ${missingField}`
        }),
      ]),
      ...listKeptCommitProblems(findingsFile, git.commits),
      ...keepProblems(
        listCommitOfEachKeptFinding(findingsFile, git.commits).map(
          (commit, findingIndex) =>
            commit !== undefined &&
            commitsKeptByOtherStep.includes(commit) &&
            `"findings[${findingIndex}].commit" is already the commit of a kept finding of ${/** @type {FindingsFile} */ (findingsOfOtherStep).step}: one commit per kept finding`,
        ),
      ),
      ...listRepeatedValues(git.commits.map((commit) => commit.subject)).map(
        (subject) =>
          `two commits of the leaf share the subject "${subject}": a commit is found by its subject once its hash changed`,
      ),
    ],
  }
}

/**
 * @param {FindingsFile} findingsFile
 * @returns {{ kept: number, skipped: number, questions: number }}
 */
export function countFindingsByDecision(findingsFile) {
  /** @param {Finding["decision"]} decision */
  const count = (decision) =>
    findingsFile.findings.filter((finding) => finding.decision === decision)
      .length
  return {
    kept: count("kept"),
    skipped: count("skipped"),
    questions: count("question"),
  }
}

/**
 * @param {{ kept: number, skipped: number, questions: number }} counts
 */
export const describeFindingsCounts = ({ kept, skipped, questions }) =>
  `${kept} kept${kept ? ", one commit each" : ""}; ${skipped} skipped; ${questions} left as a question`

/** @param {string} leafFolder @param {FindingsStep} step */
const locateAcceptedFindings = (leafFolder, step) =>
  path.join(leafFolder, `findings-${step}.json`)

/**
 * Keeps a findings file that passed the checks as the proof of its step.
 * @param {string} leafFolder
 * @param {FindingsStep} step
 * @param {string} fileText
 */
export const acceptFindings = (leafFolder, step, fileText) =>
  keepAcceptedFile(locateAcceptedFindings(leafFolder, step), fileText)

/**
 * @typedef {object} AcceptedFindings
 * @property {FindingsFile} findingsFile
 * @property {string} acceptedAt when the CLI accepted it, ISO 8601 in UTC
 */

/**
 * @param {string} leafFolder
 * @param {FindingsStep} step
 * @returns {AcceptedFindings | null} null when no file was accepted for the step
 */
export function readAcceptedFindings(leafFolder, step) {
  const accepted = readAcceptedFile(locateAcceptedFindings(leafFolder, step))
  return (
    accepted && {
      findingsFile: accepted.content,
      acceptedAt: accepted.acceptedAt,
    }
  )
}

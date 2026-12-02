// @ts-check
// pr-tree question: the questions the leaves' agents asked the developer.
// - question answer <story> <id> (--option <position from 0> | --words "<words>"):
//   records an answer the developer gave in the chat, as the page does when they answer
//   there.
// - question apply <story> <id> --how <how> [--ref <ref>] [--leaf <leaf>]: records how
//   the orchestrator acted on an answer, and consumes the answer in the inbox.
import {
  CommandFailure,
  EXIT_CODE_NOT_USABLE,
  failOnProblems,
  keepProblems,
} from "../lib/commandFailure.mjs"
import { buildStateReader } from "../lib/factsOfPlan.mjs"
import {
  consumeInboxItem,
  keepGivenItems,
  readInboxItems,
} from "../lib/inbox.mjs"
import { readLaunches } from "../lib/launches.mjs"
import { openStoryPlan } from "../lib/mainCheckout.mjs"
import { applyAnswer, HOWS_APPLIED, readQuestions } from "../lib/questions.mjs"

/** @type {import("../cli.mjs").Command} */
export const questionAnswerCommand = {
  usage:
    'pr-tree question answer <story> <question> (--option <position from 0> | --words "<the developer\'s words>")',
  argumentCount: 2,
  options: ["option", "words"],
  async run([story, question], { currentFolder, print, options }) {
    const { mainCheckout, settings, planFolder, plan } = openStoryPlan(
      currentFolder,
      story,
    )
    const { option, words } = options
    if (option !== undefined && !/^\d+$/.test(option))
      throw new CommandFailure(
        `An option is named by its position, from 0: "${option}" is none.`,
        EXIT_CODE_NOT_USABLE,
      )
    await keepGivenItems({
      itemsAsGiven: [
        {
          type: "answer",
          question,
          ...(option !== undefined && { option: Number(option) }),
          ...(words !== undefined && { words }),
        },
      ],
      via: "chat",
      settings,
      planFolder,
      plan,
      readState: buildStateReader({ mainCheckout, planFolder, plan, settings }),
    })
    print(
      `The answer to the question ${question} is kept. Next: act on it, then say how with pr-tree question apply ${story} ${question} --how <how>.`,
    )
  },
}

/** What each way of applying an answer says was done, after "The answer to … is applied: ". */
const WHAT_WAS_DONE = {
  commit: (/** @type {string} */ ref) => `by the commit ${ref}`,
  "no-change": () => "it asks for no change",
  "new-leaf": (/** @type {string} */ leaf) =>
    `its work goes to the leaf ${leaf}, added to the plan`,
  "designer-asked": () =>
    "the designer is asked, and the question is open again for the answer that will come back",
  "brief-note": (/** @type {string} */ leaf) =>
    `the brief of the leaf ${leaf} will carry it at its launch`,
}

/** @type {import("../cli.mjs").Command} */
export const questionApplyCommand = {
  usage: `pr-tree question apply <story> <question> --how <${HOWS_APPLIED.join("|")}> [--ref <commit>] [--leaf <leaf>]`,
  argumentCount: 2,
  options: ["how", "ref", "leaf"],
  run([story, questionId], { currentFolder, print, options }) {
    const { planFolder, plan } = openStoryPlan(currentFolder, story)
    const how = /** @type {import("../lib/questions.mjs").HowApplied} */ (
      options.how
    )
    const { ref, leaf: leafId } = options
    const question = readQuestions(planFolder).find(
      (each) => each.id === questionId,
    )
    const needsLeaf = how === "new-leaf" || how === "brief-note"
    failOnProblems(
      `Nothing is recorded for the question ${questionId} of ${story}`,
      keepProblems([
        !question && "no leaf asked it",
        question !== undefined &&
          question.status !== "answered" &&
          `it is ${question.status === "open" ? "not answered yet" : "applied already"}`,
        !HOWS_APPLIED.includes(how) &&
          `--how says how the answer was applied: ${HOWS_APPLIED.join(", ")}`,
        how === "commit" && !ref && "--ref names the commit that applied it",
        needsLeaf &&
          !plan.leaves.some((each) => each.id === leafId) &&
          "--leaf names a leaf of the plan",
        how === "brief-note" &&
          readLaunches(planFolder).some((launch) => launch.leaf === leafId) &&
          `the leaf ${leafId} is launched already: its agent has its brief`,
      ]),
      EXIT_CODE_NOT_USABLE,
    )
    const now = new Date().toISOString()
    applyAnswer(planFolder, questionId, {
      at: now,
      how,
      ...(ref !== undefined && { ref }),
      ...(needsLeaf && { leaf: leafId }),
    })
    // The answer no longer waits in the inbox.
    for (const item of readInboxItems(planFolder))
      if (
        item.type === "answer" &&
        item.question === questionId &&
        item.consumedAt === undefined
      )
        consumeInboxItem(planFolder, item.id, now)
    print(
      `The answer to the question ${questionId} is applied: ${WHAT_WAS_DONE[how](/** @type {string} */ (how === "commit" ? ref : leafId))}.`,
    )
  },
}

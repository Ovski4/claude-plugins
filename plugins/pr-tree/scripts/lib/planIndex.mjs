// @ts-check
// index.md: one line per plan of this clone, so that a person or an orchestrator sees
// which stories are planned and where each stands without opening every folder.
import fs from "node:fs"
import path from "node:path"
import { findApprovalState } from "./approval.mjs"
import {
  listStoriesWithPlan,
  locatePlanFolder,
  readPlanIfUsable,
} from "./plan.mjs"
import { LOCAL_FOLDER } from "./settings.mjs"

const INDEX_PATH = `${LOCAL_FOLDER}/index.md`

/** @type {Record<ReturnType<typeof findApprovalState>, (plan: import("./plan.mjs").Plan) => string>} */
const STATUS_TEXT = {
  "never-approved": () => "draft",
  approved: (plan) =>
    `approved on ${plan.approval?.at}, built on commit ${plan.approval?.fingerprint.gitCommit}`,
  "changed-since-approval": (plan) =>
    `changed since its approval on ${plan.approval?.at}: a draft again`,
}

/**
 * Rewrites the index from the plan folders.
 * @param {string} mainCheckout
 */
export function writePlanIndex(mainCheckout) {
  const lines = listStoriesWithPlan(mainCheckout).map((story) => {
    // One plan that cannot be read must not keep the others out of the index.
    const plan = readPlanIfUsable(locatePlanFolder(mainCheckout, story))
    return plan
      ? `- ${story} — ${plan.story.title}: ${plan.leaves.length} leaf or leaves, ${STATUS_TEXT[findApprovalState(plan)](plan)}`
      : `- ${story}: its plan.json is missing or refused (pr-tree status ${story} says why)`
  })
  fs.writeFileSync(
    path.join(mainCheckout, INDEX_PATH),
    ["# Plans of this clone", "", ...lines, ""].join("\n"),
  )
}

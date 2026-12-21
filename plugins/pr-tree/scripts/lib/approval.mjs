// @ts-check
// The approval of a plan: the stamp `plan approve` writes, and whether it still stands.
// An approval is given for the plan as it was: any change of the plan afterwards makes
// it a draft again, told by a hash of everything the plan holds but the stamp itself.
// The developer then approves the change alone, and the authorization they gave stays.
import crypto from "node:crypto"

/**
 * @param {unknown} value a JSON value
 * @returns {unknown} the same value with the keys of every object in alphabetical order,
 *   so that two plans that say the same thing have the same text
 */
const sortKeys = (value) =>
  Array.isArray(value)
    ? value.map(sortKeys)
    : typeof value === "object" && value !== null
      ? Object.fromEntries(
          Object.entries(value)
            .filter(([, fieldValue]) => fieldValue !== undefined)
            .sort(([key], [otherKey]) => (key < otherKey ? -1 : 1))
            .map(([key, fieldValue]) => [key, sortKeys(fieldValue)]),
        )
      : value

/**
 * @param {unknown} value a JSON value
 * @returns {string} its SHA-256, the same for two values that say the same thing
 *   whatever the order of their keys
 */
export const hashJsonValue = (value) =>
  crypto
    .createHash("sha256")
    .update(JSON.stringify(sortKeys(value)))
    .digest("hex")

/**
 * @param {import("./plan.mjs").Plan} plan
 * @returns {string} the SHA-256 of everything in the plan except its approval
 */
export const hashPlan = ({ approval: _approval, ...planWithoutApproval }) =>
  hashJsonValue(planWithoutApproval)

/**
 * @param {import("./plan.mjs").Plan} plan
 * @returns {"never-approved" | "approved" | "changed-since-approval"} `approved`: the
 *   plan is the one the developer approved. `changed-since-approval`: it was approved,
 *   then changed: a draft again, while the agents already at work go on.
 */
export function findApprovalState(plan) {
  if (!plan.approval) return "never-approved"
  return plan.approval.hash === hashPlan(plan)
    ? "approved"
    : "changed-since-approval"
}

/**
 * @param {object} facts
 * @param {import("./plan.mjs").Plan} facts.plan the plan the developer approves
 * @param {"page" | "chat"} facts.via
 * @param {string} facts.authorization the developer's own words
 * @param {string} facts.today "2026-11-26"
 * @param {string} facts.gitCommit the commit the plan was built on
 * @param {{ file: string, sha256: string }[]} facts.specsSources
 * @returns {import("./plan.mjs").Approval}
 */
export const buildApproval = ({
  plan,
  via,
  authorization,
  today,
  gitCommit,
  specsSources,
}) => ({
  at: today,
  hash: hashPlan(plan),
  via,
  authorization,
  fingerprint: {
    gitCommit,
    // TODO: the Jira tickets the plan was built on are missing: they come with the
    // reading of Jira.
    jira: [],
    specs: specsSources.map(({ file, sha256 }) => ({ file, sha256 })),
  },
})

/**
 * The stamp of a plan whose change the developer approves: the authorization and its
 * day stay those of the approval before, the hash and what the plan is built on become
 * those of the plan as it is.
 * @param {object} facts
 * @param {import("./plan.mjs").Plan & { approval: import("./plan.mjs").Approval }} facts.plan
 *   the plan, approved before and changed since
 * @param {import("./plan.mjs").ApprovedChange} facts.change the change they approve
 * @param {string} facts.gitCommit the commit the plan is built on, now
 * @param {{ file: string, sha256: string }[]} facts.specsSources
 * @returns {import("./plan.mjs").Approval}
 */
export const buildApprovalOfChange = ({
  plan,
  change,
  gitCommit,
  specsSources,
}) => ({
  ...plan.approval,
  hash: hashPlan(plan),
  fingerprint: {
    ...plan.approval.fingerprint,
    gitCommit,
    specs: specsSources.map(({ file, sha256 }) => ({ file, sha256 })),
  },
  changes: [...(plan.approval.changes ?? []), change],
})

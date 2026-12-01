// @ts-check
// The rules a leaf holds by itself: its names, its package and its ticket, its size, its
// specs when it has a screen, its tests, its smoke command, the resources it uses, who
// writes it.
import { keepProblems } from "../commandFailure.mjs"
import { listUnknownPlaceholders } from "../commandPlaceholders.mjs"
import { listRepeatedValues } from "../shape.mjs"

const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/

/**
 * @param {import("../plan.mjs").Leaf[]} leaves
 * @param {"id" | "slug"} field
 * @returns {import("../planRules.mjs").PlanProblem[]} one per value several leaves share
 */
const listSharedNames = (leaves, field) =>
  listRepeatedValues(leaves.map((leaf) => leaf[field])).map((name) => ({
    rule: "L1",
    leafIds: leaves
      .filter((leaf) => leaf[field] === name)
      .map((leaf) => leaf.id),
    subject: name,
    text: `the leaf ${field} "${name}" is used by several leaves: each leaf has its own`,
  }))

/**
 * @param {import("../planRules.mjs").PlanContext} context
 * @returns {import("../planRules.mjs").PlanProblem[]}
 */
export function listLeafProblems({ plan, facts }) {
  const { settings, specsSources, knownTickets } = facts
  const packageNames = Object.keys(settings.packages)
  const portNames = Object.keys(settings.agentSlots.ports)
  const nameOrNone = (/** @type {string[]} */ names) =>
    names.join(", ") || "none"
  return [
    ...listSharedNames(plan.leaves, "id"),
    ...listSharedNames(plan.leaves, "slug"),
    ...plan.leaves.flatMap((leaf) => {
      /**
       * @param {string} rule
       * @param {string} subject
       * @param {string} text what follows "the leaf 4.2 "
       */
      const problem = (rule, subject, text) => ({
        rule,
        leafIds: [leaf.id],
        subject,
        text: `the leaf ${leaf.id} ${text}`,
      })
      const { specs } = leaf
      const specsSource = specsSources.find(
        (source) => source.file === specs?.file,
      )
      const isTicketOfStory =
        knownTickets === null ||
        leaf.ticket === plan.story.key ||
        knownTickets.includes(leaf.ticket)
      return keepProblems([
        !SLUG_PATTERN.test(leaf.slug) &&
          problem(
            "L1",
            leaf.slug,
            `has the slug "${leaf.slug}": a slug is made of lowercase letters and digits, in words joined by hyphens`,
          ),
        leaf.purpose.includes("\n") &&
          problem(
            "L2",
            "purpose",
            "has a purpose of several lines: one sentence says the one purpose of a leaf",
          ),
        !packageNames.includes(leaf.package) &&
          problem(
            "L2",
            leaf.package,
            `is of the package "${leaf.package}", which the settings do not declare (packages: ${nameOrNone(packageNames)})`,
          ),
        !isTicketOfStory &&
          problem(
            "L2",
            leaf.ticket,
            `has the ticket ${leaf.ticket}, which is neither the story nor one of its sub-tasks`,
          ),
        leaf.estimateLines > plan.settings.lineTarget &&
          problem(
            "L3",
            String(leaf.estimateLines),
            `is estimated at ${leaf.estimateLines} lines, over the target of ${plan.settings.lineTarget}: split it`,
          ),
        leaf.kind === "ui" &&
          !specs &&
          problem(
            "L4",
            "specs",
            "has a screen and names no approved specs file",
          ),
        specs &&
          !specsSource &&
          problem(
            "L4",
            specs.file,
            `names the specs file ${specs.file}, which is not one of the plan's sources (${nameOrNone(specsSources.map((source) => source.file))})`,
          ),
        ...(specs && specsSource
          ? specs.components
              .filter((component) => !specsSource.sections.includes(component))
              .map((component) =>
                problem(
                  "L4",
                  component,
                  `implements "${component}", which is no section of ${specs.file}`,
                ),
              )
          : []),
        leaf.tests.length === 0 &&
          leaf.kind !== "contract" &&
          problem("L5", "tests", "expects no test"),
        ...listUnknownPlaceholders(leaf.smokeRun ?? "", portNames).map(
          (placeholder) =>
            problem(
              "L6",
              placeholder,
              `has a smoke command with an unknown placeholder: {${placeholder}}`,
            ),
        ),
        ...leaf.uses.map(
          (resource) =>
            !settings.exclusiveResources.includes(resource) &&
            problem(
              "X1",
              resource,
              `uses "${resource}", which is not an exclusive resource of the settings (${nameOrNone(settings.exclusiveResources)})`,
            ),
        ),
        leaf.writtenBy === "orchestrator" &&
          leaf.estimateLines >= plan.settings.orchestratorLeafUnder &&
          problem(
            "O1",
            String(leaf.estimateLines),
            `is left to the orchestrator and estimated at ${leaf.estimateLines} lines: only a leaf under ${plan.settings.orchestratorLeafUnder} lines is`,
          ),
      ])
    }),
  ]
}

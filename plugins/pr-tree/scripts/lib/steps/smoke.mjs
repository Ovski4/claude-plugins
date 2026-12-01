// @ts-check
// Step "smoke": the command the plan gives for the leaf to show its code runs for real,
// run by `pr-tree run smoke`. Like the checks, it must pass on the branch's last commit.
// A leaf whose plan gives no such command has no smoke step.
import { evaluateRunOnLastCommit } from "./checks.mjs"

export const evaluateSmoke = evaluateRunOnLastCommit("smoke")

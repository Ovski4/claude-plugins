// @ts-check
// A stand-in for the `gh` command in the tests, started by the script `gh` beside this
// file: it answers from the files of the folder
// named by PR_TREE_FAKE_GH, so that the commands run for real without a network.
// - pullRequests.json: per head branch, the pull requests GitHub would return for it, as
//   the GraphQL query's nodes; a branch not named there has none;
// - activity.json: per branch, its activity list; a branch not named there is refused;
// - reviewThreads.json: per pull request's number, its review threads as the GraphQL
//   query's nodes; a pull request not named there has none;
// - "pr ready <number> --undo" makes that pull request of pullRequests.json a draft;
// - failure.txt: when it exists, every call fails with its text, as `gh` does when it is
//   not signed in or GitHub is unreachable.
// Each call is added to calls.log, one line per call.
import fs from "node:fs"
import path from "node:path"

const answersFolder = process.env.PR_TREE_FAKE_GH ?? ""
const callArguments = process.argv.slice(2)
/** @param {string} file */
const locate = (file) => path.join(answersFolder, file)
/** @param {string} file */
const readAnswers = (file) =>
  fs.existsSync(locate(file))
    ? JSON.parse(fs.readFileSync(locate(file), "utf8"))
    : {}
/** @param {string} message */
function fail(message) {
  process.stderr.write(`${message}\n`)
  process.exit(1)
}

fs.appendFileSync(
  locate("calls.log"),
  `${callArguments.slice(0, 2).join(" ")}\n`,
)
if (fs.existsSync(locate("failure.txt")))
  fail(fs.readFileSync(locate("failure.txt"), "utf8").trim())

if (callArguments[0] === "pr") {
  const pullRequestsOfBranch = readAnswers("pullRequests.json")
  for (const pullRequest of Object.values(pullRequestsOfBranch).flat())
    if (String(pullRequest.number) === callArguments[2])
      pullRequest.isDraft = true
  fs.writeFileSync(
    locate("pullRequests.json"),
    JSON.stringify(pullRequestsOfBranch),
  )
} else if (
  callArguments[1] === "graphql" &&
  callArguments.some((argument) => /^pr\d+=/.test(argument))
) {
  const threadsOfPr = readAnswers("reviewThreads.json")
  const repository = Object.fromEntries(
    callArguments
      .map((argument) => /^(pr\d+)=(\d+)$/.exec(argument))
      .flatMap((match) => (match ? [match] : []))
      .map(([, alias, number]) => [
        alias,
        {
          author: { login: "dev-account" },
          reviewThreads: { nodes: threadsOfPr[number] ?? [] },
        },
      ]),
  )
  process.stdout.write(JSON.stringify({ data: { repository } }))
} else if (callArguments[1] === "graphql") {
  const pullRequestsOfBranch = readAnswers("pullRequests.json")
  const repository = Object.fromEntries(
    callArguments
      .map((argument) => /^(branch\d+)=(.*)$/.exec(argument))
      .flatMap((match) => (match ? [match] : []))
      .map(([, alias, branch]) => [
        alias,
        { nodes: pullRequestsOfBranch[branch] ?? [] },
      ]),
  )
  process.stdout.write(JSON.stringify({ data: { repository } }))
} else {
  const branch = decodeURIComponent(
    /[?&]ref=([^&]*)/.exec(callArguments[1])?.[1] ?? "",
  )
  const activityOfBranch = readAnswers("activity.json")
  if (!(branch in activityOfBranch)) fail("gh: Not Found (HTTP 404)")
  process.stdout.write(JSON.stringify(activityOfBranch[branch]))
}

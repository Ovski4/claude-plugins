# What the demos of this folder share. Sourced by each of them, never run by itself.
# Gives: PLUGIN (the plugin's folder), DEMO (a temporary folder, deleted when the demo
# ends unless KEEP=1 is set), and the functions say, run, refused and
# github_has_pull_request. Git ignores the
# machine's own configuration, so that a signing key or a commit template changes nothing.

PLUGIN=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
PR_TREE=(node "$PLUGIN/bin/pr-tree.mjs")
DEMO=$(mktemp -d)
[ "${KEEP:-0}" = 1 ] || trap 'rm -rf "$DEMO"' EXIT
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_SYSTEM=/dev/null
export GIT_AUTHOR_NAME=Demo GIT_AUTHOR_EMAIL=demo@example.com
export GIT_COMMITTER_NAME=Demo GIT_COMMITTER_EMAIL=demo@example.com

# GitHub is played by a stand-in for the `gh` command, which answers from the files of
# this folder: a demo opens no real pull request and uses no network.
export PR_TREE_FAKE_GH="$DEMO/github" PATH="$PLUGIN/tests/support/fakeGh:$PATH"
mkdir -p "$PR_TREE_FAKE_GH"
# github_has_pull_request <head branch> <number> <base branch>: from now on GitHub has
# this draft pull request, reviewed by its author, its checks green.
github_has_pull_request() {
  HEAD_BRANCH=$1 NUMBER=$2 BASE_BRANCH=$3 node --input-type=module --eval "
    import fs from 'node:fs'
    import { buildPullRequestNode } from '$PLUGIN/tests/support/githubFixtures.mjs'
    const { HEAD_BRANCH, NUMBER, BASE_BRANCH, PR_TREE_FAKE_GH } = process.env
    fs.writeFileSync(PR_TREE_FAKE_GH + '/pullRequests.json', JSON.stringify({
      [HEAD_BRANCH]: [buildPullRequestNode({ number: Number(NUMBER), base: BASE_BRANCH })],
    }))"
}

# say "<title>": the title of the demo's next part.
say() { printf '\n\033[1m── %s\033[0m\n' "$1"; }
# Prints a command of pr-tree and its answer. The demo stops when the command does not
# end with the exit code expected of it.
expect() {
  local expected=$1 actual=0; shift
  printf '$ pr-tree %s\n' "$*"
  "${PR_TREE[@]}" "$@" || actual=$?
  [ "$actual" = 0 ] || printf '(exit code %s)\n' "$actual"
  [ "$actual" = "$expected" ] || { printf 'The demo expected the exit code %s here.\n' "$expected" >&2; exit 1; }
}
# run <words of the command>: a command that must be accepted.
run() { expect 0 "$@"; }
# refused <exit code> <words of the command>: a command that must be refused with that code.
refused() { expect "$@"; }

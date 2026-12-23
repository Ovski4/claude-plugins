# What the demos of this folder share. Sourced by each of them, never run by itself.
# Gives: PLUGIN (the plugin's folder), DEMO (a temporary folder, deleted when the demo
# ends unless KEEP=1 is set), and the functions say, run, refused, quietly, pause,
# github_has_pull_request, create_repo_of_week_planning,
# create_approved_story_of_week_planning and start_server. Git ignores the machine's own
# configuration, so that a signing key or a commit template changes nothing.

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
# github_has_pull_request <head branch> <number> <base branch> [<changes>]: from now on
# GitHub has this pull request: a draft reviewed by its author, its checks green, at the
# last commit of <head branch> when $REPO has that branch, unless <changes> says otherwise, as a JavaScript object of what buildPullRequestNode takes
# (tests/support/githubFixtures.mjs): '{ isDraft: false }'.
github_has_pull_request() {
  HEAD_COMMIT=$(git -C "$REPO" rev-parse --verify --quiet "$1" || true) \
    HEAD_BRANCH=$1 NUMBER=$2 BASE_BRANCH=$3 node --input-type=module --eval "
    import fs from 'node:fs'
    import { buildCheckRun, buildPullRequestNode, buildReadyEvent } from '$PLUGIN/tests/support/githubFixtures.mjs'
    const { HEAD_BRANCH, HEAD_COMMIT, NUMBER, BASE_BRANCH, PR_TREE_FAKE_GH } = process.env
    fs.writeFileSync(PR_TREE_FAKE_GH + '/pullRequests.json', JSON.stringify({
      [HEAD_BRANCH]: [buildPullRequestNode({ number: Number(NUMBER), base: BASE_BRANCH, ...(HEAD_COMMIT && { headCommit: HEAD_COMMIT }), ...(${4:-null}) })],
    }))"
}

# create_repo_of_week_planning: makes $REPO a Git repo that holds the files the story of
# tests/fixtures/week-planning modifies without creating them, and moves into it.
create_repo_of_week_planning() {
  mkdir -p "$REPO" && cd "$REPO"
  git init --quiet --initial-branch=main
  FIXTURE_PLAN="$PLUGIN/tests/fixtures/week-planning/plan.json" node --input-type=module --eval "
    import fs from 'node:fs'
    const owned = JSON.parse(fs.readFileSync(process.env.FIXTURE_PLAN, 'utf8')).leaves.flatMap((leaf) => leaf.owns)
    const created = new Set(owned.filter((each) => each.change === 'create').map((each) => each.path))
    console.log(owned.map((each) => each.path).filter((path) => !created.has(path)).join('\n'))
  " | sort -u | while read -r file; do
    mkdir -p "$(dirname "$file")" && echo 'export {}' > "$file"
  done
  git add --all && git commit --quiet --message "chore: the repo before the story"
}

# create_approved_story_of_week_planning [with-remote]: makes $REPO the repo of the
# story of tests/fixtures/week-planning, planned and approved in $PLAN, and moves into
# it. With `with-remote`, a folder of $DEMO is the repo's remote, and pr-tree branch puts
# the story's feature branches there.
create_approved_story_of_week_planning() {
  local fixture="$PLUGIN/tests/fixtures/week-planning"
  mkdir -p "$HOME"
  create_repo_of_week_planning
  quietly init
  # The fixture's settings, plus a check to run, and GitHub asked again at every reading:
  # a real repo keeps an answer of GitHub for a minute.
  SETTINGS="$fixture/settings.json" node --input-type=module --eval "
    import fs from 'node:fs'
    const settings = JSON.parse(fs.readFileSync(process.env.SETTINGS, 'utf8'))
    settings.packages.frontend.checks = ['test -f services/frontend/src/helpers/planning/planningTypes.ts']
    settings.github = { pollSeconds: 0 }
    fs.writeFileSync('.pr-tree/settings.json', JSON.stringify(settings, null, 2))"
  git add --all && git commit --quiet --message "chore: pr-tree settings"
  if [ "${1:-}" = with-remote ]; then
    git init --quiet --bare "$DEMO/remote.git"
    git remote add origin "$DEMO/remote.git"
    git push --quiet origin main
  fi
  quietly plan init NC-1499 --title "Planning editor: see the week's planning day by day" --specs "$fixture/specs/week-planning/specs.md"
  cp "$fixture/plan.json" "$PLAN/plan.json"
  quietly plan render NC-1499
  quietly plan approve NC-1499 --authorization "For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves."
  if [ "${1:-}" = with-remote ]; then run branch NC-1499; fi
}

# start_server: starts pr-tree serve from the current folder, prints what it printed
# once it listens, and sets SERVER (its process), PORT and TOKEN. The demo's end stops it
# through stop_server_and_remove_demo.
start_server() {
  "${PR_TREE[@]}" serve --port 0 > "$DEMO/server.log" &
  SERVER=$!
  trap stop_server_and_remove_demo EXIT
  local tenths_of_second_waited=0
  until [ -s "$DEMO/server.log" ]; do
    tenths_of_second_waited=$((tenths_of_second_waited + 1))
    if ! kill -0 "$SERVER" 2> /dev/null || [ "$tenths_of_second_waited" -gt 100 ]; then
      echo "The server did not start within 10 seconds." >&2; exit 1
    fi
    sleep 0.1
  done
  cat "$DEMO/server.log"
  read -r PORT TOKEN < <(node --input-type=module --eval "
    import fs from 'node:fs'
    const { port, token } = JSON.parse(fs.readFileSync('$REPO/.pr-tree/local/server.json', 'utf8'))
    console.log(port + ' ' + token)")
}
# stop_server_and_remove_demo: the server is waited for before the folder goes, as it
# may be reading the repo.
stop_server_and_remove_demo() {
  kill "$SERVER" 2> /dev/null || true
  wait "$SERVER" 2> /dev/null || true
  [ "${KEEP:-0}" = 1 ] || rm -rf "$DEMO" || true
}

# quietly <words of the command>: a command of pr-tree whose answer another demo shows.
quietly() { "${PR_TREE[@]}" "$@" > /dev/null; }
# pause "<what is about to happen>": with PAUSE=1, waits for Enter.
pause() {
  [ "${PAUSE:-0}" = 1 ] || return 0
  read -r -p "Enter for: $1 " _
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

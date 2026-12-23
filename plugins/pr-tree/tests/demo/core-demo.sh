#!/bin/bash
# Usage: plugins/pr-tree/tests/demo/core-demo.sh
# Shows the core of pr-tree on a throwaway repo built in a temporary folder: an agent
# records its steps from a leaf's worktree, the gate refuses a missing step, and status
# prints the leaf's checklist. Nothing outside that folder is touched; it is deleted at
# the end unless KEEP=1 is set.
# The plan and the launch register are written by hand here: the commands that write
# them (plan, launch) are not built yet.
set -euo pipefail

source "$(dirname "$0")/demoCommands.sh"

REPO="$DEMO/repo"; WORKTREE="$DEMO/NC-1499-day-timeline"; PLAN="$REPO/.pr-tree/local/plans/NC-1499"
mkdir -p "$REPO/services/frontend/src" "$PLAN" && cd "$REPO"
git init --quiet --initial-branch=main
printf '.pr-tree/local/\n*.log\n' > .gitignore
echo 'export const hours = 24' > services/frontend/src/dayTimeline.tsx
mkdir -p .pr-tree && cat > .pr-tree/settings.json <<'JSON'
{
  "lineCap": { "excluded": ["**/*.css"] },
  "packages": {
    "frontend": {
      "path": "services/frontend",
      "setup": ["echo installed > setup.log"],
      "checks": ["grep -q HOURS services/frontend/src/dayTimeline.tsx", "ls {testFiles}"]
    }
  }
}
JSON
git add --all && git commit --quiet --message "chore: the repo before the story"
git branch feature/NC-1520
git worktree add --quiet "$WORKTREE" -b NC-1520-day-timeline feature/NC-1520
cat > "$PLAN/plan.json" <<'JSON'
{
  "story": { "key": "NC-1499", "title": "FLOW regulation editor: planning mode" },
  "settings": { "tool": "claude-code", "lineTarget": 300, "lineLimit": 400, "handover": "draft-pr", "quickReviewUnder": 100, "orchestratorLeafUnder": 80, "targets": "sub-task" },
  "leaves": [{
    "id": "4.2", "slug": "day-timeline", "title": "Compact day timeline", "ticket": "NC-1520",
    "kind": "ui", "package": "frontend", "lane": "Week view",
    "purpose": "Draw one day of the week planning as a compact timeline.",
    "owns": [
      { "path": "services/frontend/src/dayTimeline.tsx", "change": "modify" },
      { "path": "services/frontend/src/dayTimeline.test.tsx", "change": "create" }
    ],
    "needs": [], "estimateLines": 220, "wave": 1,
    "doneWhen": "The week view shows each day as a compact timeline.",
    "tests": ["draws one block per planning slot"],
    "context": "The FLOW regulation editor shows a week of planning slots.",
    "decided": [], "regressionProof": false, "uses": [],
    "smokeRun": "grep -q HOURS services/frontend/src/dayTimeline.tsx"
  }],
  "questions": [], "developerDecisions": [],
  "approval": {
    "at": "2026-11-27", "hash": "demo", "via": "chat",
    "authorization": "For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves.",
    "fingerprint": { "gitCommit": "demo", "jira": [], "specs": [] }
  }
}
JSON
printf '{"leaf":"4.2","at":"2026-11-27T09:12:00.000Z","slot":0,"briefHash":"demo","kind":"first-run","branch":"NC-1520-day-timeline","worktree":"%s","base":"feature/NC-1520"}\n' "$WORKTREE" > "$PLAN/launches.jsonl"

cd "$WORKTREE"
say "From the leaf's worktree, before anything: the gate lists every missing step"
refused 3 gate

say "Steps 1 and 2: setup, then the \"before\" captures"
run run setup
mkdir -p "$DEMO/captures" && echo png > "$DEMO/captures/week.png"
run capture before "$DEMO/captures"

say "Step 3: the code, in a commit; an edit left uncommitted stops the checks"
echo 'export const HOURS = 12' > services/frontend/src/dayTimeline.tsx
printf 'one\ntwo\n' > services/frontend/src/dayTimeline.test.tsx
refused 2 run checks
git add --all && git commit --quiet --message "feat(frontend): compact day timeline | NC-1520"
FEATURE=$(git rev-parse HEAD)
run lines

say "Steps 4 and 5: the checks, then the smoke command the plan gives, both run by pr-tree itself"
run run checks
run run smoke

say "Steps 6 and 7: a finding kept in its own commit, then a review that finds nothing"
run step simplify start
echo 'export const HOURS = 12 // one column per hour' > services/frontend/src/dayTimeline.tsx
git commit --quiet --all --message "docs(frontend): say what the hours are | NC-1520"
KEPT=$(git rev-parse HEAD); BASE=$(git rev-parse feature/NC-1520)
cat > "$DEMO/simplify.json" <<JSON
{ "step": "simplify", "target": { "base": "$BASE", "head": "$FEATURE" },
  "findings": [{ "title": "The number of hours is not explained.", "decision": "kept",
                 "commit": { "sha": "$KEPT", "subject": "docs(frontend): say what the hours are | NC-1520" } }] }
JSON
echo "{ \"step\": \"review\", \"target\": { \"base\": \"$BASE\", \"head\": \"$KEPT\" }, \"findings\": [] }" > "$DEMO/review.json"
run findings simplify "$DEMO/simplify.json"
run findings review "$DEMO/review.json"

say "The kept finding's commit came after the checks and the smoke run: the gate refuses"
refused 3 gate
run run checks
run run smoke
run gate

say "The leaf has a screen: the question of its report shows it, from an image registered first"
printf 'the week today' > "$DEMO/week-today.png"
run capture question "$DEMO/week-today.png"

say "Steps 8 and 10: without its pull request the report is refused; so is one that lies about its size"
report() { cat <<JSON
{ "prUrl": "https://github.com/example-org/navixis/pull/2067", "diffLines": $1,
  "exports": [], "tests": ["draws one block per planning slot"],
  "checks": [{ "command": "grep -q HOURS", "result": "passed" }],
  "findings": { "simplify": { "kept": 1, "skipped": 0 }, "review": { "kept": 0, "skipped": 0 } },
  "questions": [{ "id": "q1", "text": "Keep 24 columns on mobile?", "options": ["Yes", "No, 12"], "recommended": 0,
    "images": [{ "label": "The week today, on mobile", "file": "week-today.png" }],
    "links": [{ "label": "Design of the week", "url": "https://design.example.com/week", "kind": "design" }] }],
  "lockfileChanges": [], "sharedFilesTouched": [],
  "filesTouched": ["services/frontend/src/dayTimeline.test.tsx", "services/frontend/src/dayTimeline.tsx"],
  "unsettledChoices": [], "briefProblems": [] }
JSON
}
report 3 > "$DEMO/report.json"; refused 3 report "$DEMO/report.json"
# The plan's sub-task has this one leaf: its pull request goes to the main branch.
github_has_pull_request NC-1520-day-timeline 2067 main
report 120 > "$DEMO/report.json"; refused 3 report "$DEMO/report.json"
report 2 > "$DEMO/report.json"; run report "$DEMO/report.json"

say "From the main checkout: the leaf's checklist, with what GitHub says of its pull request"
cd "$REPO"
run status NC-1499

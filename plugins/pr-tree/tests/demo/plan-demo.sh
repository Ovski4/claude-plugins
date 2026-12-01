#!/bin/bash
# Usage: plugins/pr-tree/tests/demo/plan-demo.sh
# Shows the plan of a story on a throwaway repo built in a temporary folder: the sources
# are taken, the orchestrator's plan.json is checked against the rules, three broken rules
# are seen to block, the page is written, a correction of the developer is applied, and
# the approval writes plan.md. The plan is the breakdown of a real story, kept in
# tests/fixtures/week-planning. Nothing outside the temporary folder is touched; it is
# deleted at the end unless KEEP=1 is set, which also leaves snapshot.html to open.
set -euo pipefail

source "$(dirname "$0")/demoCommands.sh"
FIXTURE="$PLUGIN/tests/fixtures/week-planning"
export HOME="$DEMO/home"
# Rewrites plan.json through a JavaScript expression that changes `plan`, as the
# orchestrator would with its editor.
edit_plan() {
  PLAN_FILE="$PLAN/plan.json" node --input-type=module --eval "
    import fs from 'node:fs'
    const plan = JSON.parse(fs.readFileSync(process.env.PLAN_FILE, 'utf8'))
    const leaf = (id) => plan.leaves.find((each) => each.id === id)
    $1
    fs.writeFileSync(process.env.PLAN_FILE, JSON.stringify(plan, null, 2))"
}

REPO="$DEMO/repo"; PLAN="$REPO/.pr-tree/local/plans/NC-1499"
mkdir -p "$REPO" "$HOME" && cd "$REPO"
git init --quiet --initial-branch=main
# The files the story modifies without creating them are in the repo before it.
FIXTURE_PLAN="$FIXTURE/plan.json" node --input-type=module --eval "
  import fs from 'node:fs'
  const owned = JSON.parse(fs.readFileSync(process.env.FIXTURE_PLAN, 'utf8')).leaves.flatMap((leaf) => leaf.owns)
  const created = new Set(owned.filter((each) => each.change === 'create').map((each) => each.path))
  console.log(owned.map((each) => each.path).filter((path) => !created.has(path)).join('\n'))
" | sort -u | while read -r file; do
  mkdir -p "$(dirname "$file")" && echo 'export {}' > "$file"
done
git add --all && git commit --quiet --message "chore: the repo before the story"

say "A repo starts with pr-tree init, then declares its packages and its tools"
run init
cp "$FIXTURE/settings.json" .pr-tree/settings.json
run settings check
git add --all && git commit --quiet --message "chore: pr-tree settings"

say "The plan starts from approved specs: a draft is refused"
mkdir -p "$DEMO/draft" && printf '# Component props\n\nDraft: not approved by the developer\n' > "$DEMO/draft/specs.md"
refused 2 plan init NC-1499 --title "Planning editor: see the week's planning day by day" --specs "$DEMO/draft/specs.md"
run plan init NC-1499 --title "Planning editor: see the week's planning day by day" --specs "$FIXTURE/specs/week-planning/specs.md"

say "The orchestrator fills plan.json (here: the breakdown of the real story), then renders"
cp "$FIXTURE/plan.json" "$PLAN/plan.json"
run plan render NC-1499

say "A leaf over the line target, a file two leaves would write at the same time, a wave before the leaf it needs: each rule blocks"
cp "$PLAN/plan.json" "$DEMO/plan-that-holds.json"
edit_plan "leaf('5.2').estimateLines = 450
    leaf('6.1').owns.push({ path: 'services/frontend/src/components/dayTimeline/dayTimeline.tsx', change: 'modify' })
    leaf('6.2').wave = 8"
refused 3 plan render NC-1499
refused 3 plan approve NC-1499 --authorization "For this plan only, I authorize the agents to commit, push and open draft PRs."
cp "$DEMO/plan-that-holds.json" "$PLAN/plan.json"
run plan render NC-1499

say "The developer reads the plan in a page, written as one file"
run snapshot NC-1499

say "They ask for a change in the page and paste its text in the conversation; the orchestrator applies it"
edit_plan "leaf('5.2').estimateLines = 240
    leaf('5.2').decidedBy = 'developer'
    plan.developerDecisions.push('Leaf 5.2: the stories of the rows go to a later leaf.')"
run plan render NC-1499 --corrected 5.2

say "A model that changes what the developer decided is stopped"
edit_plan "leaf('5.2').estimateLines = 280"
refused 3 plan render NC-1499
edit_plan "leaf('5.2').estimateLines = 240"
run plan render NC-1499

say "The developer approves in their own words: plan.md is written, the briefs carry the authorization"
run plan approve NC-1499 --authorization "For this plan only, I authorize the agents to commit, push and open draft PRs for its leaves."
sed -n 1,30p "$PLAN/plan.md"

say "A plan changed after its approval is a draft again"
edit_plan "leaf('6.2').estimateLines = 200"
run plan render NC-1499
# The status goes on with each leaf's checklist: its first line says where the plan stands.
run status NC-1499 | sed -n 1,2p
run snapshot NC-1499
if [ "${KEEP:-0}" = 1 ]; then printf '\nKept: %s\n' "$PLAN/snapshot.html"; fi

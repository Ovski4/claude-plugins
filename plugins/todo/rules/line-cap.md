## Line limit: {lineCap} lines per leaf

The user set this limit in the todo plugin's settings. Review research puts what one sitting can review around 200–400 lines.

- A leaf is at most {lineCap} added or edited lines. Moved lines don't count.
- How lines count: {countingRule}
- Estimate before writing. If a leaf is bigger, it isn't a leaf yet: stop and break it down further with the user.
- Re-check while working: if a step grows past {lineCap}, stop there. Code that doesn't work yet is fine at the end of a step.
- Count the branch's diff against the main branch (what the pull request would show), not each step: stop as soon as the branch's own changes reach {lineCap}. When other open pull requests are merged into the branch, count only its own work (diff against the main branch plus those branches, e.g. via `git merge-tree --write-tree`).
- Before starting a skill that writes code in a subagent, agree on a scope of {lineCap} lines at most.
- When reporting a size, give the counted total and, apart, the lines left out or weighted.

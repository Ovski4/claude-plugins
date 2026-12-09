# Adapters

`instructions/plan.md` and `instructions/run.md` are written for any AI tool: they say what the orchestrator does, never which button it presses. An adapter is what one tool needs on top of them. `claude-code/` is the one that exists.

An adapter for another tool gives three things:

1. **How the tool loads the instructions.** In Claude Code, two skills (`claude-code/skills/`) whose text is "read the instruction file, then here is how its words are done in this tool". Elsewhere: the tool's own mechanism, or a section to paste in the file it reads at start.
2. **What its skill says**, and nothing more: how to run the `pr-tree` command, how to keep `pr-tree serve` and `pr-tree wait` running without holding the conversation, how to start a background agent on a brief file and on which model, what names the agent to record with `pr-tree launch --agent`, where the agent's cost is read, how to ask the developer a question. A rule of the job itself belongs in the instruction file, so that every tool gets it.
3. **Its entry in the settings' `tools`** (`claude-code/settings.tools.json` is the one `pr-tree init` writes): a `label`, the `models` of the orchestrator, the agents and the reviewers, and under `steps` what an agent types for each step the tool names its own way (`simplify`, `review`). A repo adds `openPr` and `screenshots` there for its own procedures.

Proof never depends on the tool: every step is recorded by a `pr-tree` command or read from git and GitHub.

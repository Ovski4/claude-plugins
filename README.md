# claude-plugins

Claude Code plugins by [@ovski4](https://github.com/ovski4).

| Plugin                                                         | What it does                                                                                                                                                                                                                                                                                          |
| -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [todo](plugins/todo)                                           | Claude works top-down, in steps small enough to review, and keeps the remaining work in a tree you open with `/todo`.                                                                                                                                                                                 |
| [figma-component-inventory](plugins/figma-component-inventory) | `/figma-component-inventory <figma-url>` draws the component cut of a Figma screen: one outline per component, coloured by its frontend verdict (reused, to adapt, to create), for the developer to approve. `/figma-component-specs` then gives the props of each component to create or to adapt.   |
| [github-pr-media-uploads](plugins/github-pr-media-uploads)     | Claude puts its validation screenshots and videos in a GitHub pull request description or review comment, uploaded from a browser signed in to your account, after you approve them.                                                                                                                  |
| [pr-tree](plugins/pr-tree)                                     | `/pr-tree:pr-tree-plan <story>` cuts a story into a tree of small pull requests that you correct and approve in a page. `/pr-tree:pr-tree-run <story>` then has one agent write each of them, records each agent's steps with their proof, and brings you what is yours to do: answer, review, merge. |
| [screenshot-catalog](plugins/screenshot-catalog)               | Claude files every screenshot it takes in a folder per subject, with the commit and the source files it was drawn from, and reuses an existing one while that code is unchanged. `/screenshot-catalog` lists what exists.                                                                             |

## Install

In Claude Code, add this repository as a marketplace once, then install a plugin by its name:

```
/plugin marketplace add ovski4/claude-plugins
/plugin install <plugin>@ovski4
```

Later versions arrive with `/plugin marketplace update ovski4`.

Then start a new session: a plugin loads when a session starts.

## License

[MIT](LICENSE)

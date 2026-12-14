# screenshot-catalog — screenshots filed by subject, reused while the code is the same

Claude takes screenshots to check its work and to show it on pull requests. Left alone, they
pile up in a flat folder, and a few weeks later nobody can tell what a picture shows, which code
it was taken on, or whether it is still true. So they get taken again, or an outdated one gets
reused.

With this plugin, Claude:

1. **looks first.** Before taking a screenshot, it lists the existing captures of that screen,
   each with a verdict: did the code it shows change since?
2. **files what it takes.** Each set of screenshots goes in a folder per subject, with a
   `capture.json` that says what the pictures show, on which commit, from which source files,
   and what rendered them (the running app, a Storybook story, something else).

The plugin takes no screenshot itself: each project keeps its own capture scripts (Playwright,
Storybook, by hand). It doesn't upload anything either; to put pictures on a pull request, see
[github-pr-media-uploads](../github-pr-media-uploads).

Ask Claude for a screenshot as usual, or call `/screenshot-catalog` to see what the catalog
holds (`/screenshot-catalog <subject>`, `--path <file or folder>`, `--text "<words>"`).

## What it looks like

```
.claude/local/screenshots/
  checkout-address-form/        one folder per screen or component
    subject.json                        its sentence and source paths, reused by later sets
    2026-12-14-before-refactor/          one folder per set of pictures
      capture.json
      1-empty.png
      2-filled.png
```

```
$ node scripts/find.mjs --path src/components/checkout
checkout-address-form / 2026-12-14-before-refactor
  /…/.claude/local/screenshots/checkout-address-form/2026-12-14-before-refactor
  Address form of the checkout page, empty then filled
  taken 2026-12-14 (3 days) on 4f2c9d1e7 (main), app, 2 image(s): 1-empty.png, 2-filled.png
  → code unchanged since 2026-12-14 (3 days); the data it shows may have changed (application_data: organization acme, user demo): reusable unless the picture is about that data.
```

## The verdict

A capture names its **source paths**: the files or folders the screen is drawn from. The
verdict compares those files as they are now, uncommitted changes included, with what they were
when the pictures were taken.

| Verdict          | When                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------ |
| `code unchanged` | No file under the source paths differs.                                                          |
| `code changed`   | Some do. They are listed.                                                                        |
| `can't tell`     | The capture's commit is not in the repo any more (rebased away, shallow clone). Read as changed. |

**Pictures exported from Figma** come from no code, so they are judged on the drawing instead.
When the set is opened, the plugin reads the node from Figma's API and keeps a fingerprint of
its description: layers, texts, colours, sizes, and the content of the components it uses.
Later, `find` reads the node again: the same fingerprint gives `design unchanged`, another
`design changed` with the date the file was last saved, and a deleted node or a missing token
`can't tell`.

Pictures taken with uncommitted changes are handled: the capture keeps a fingerprint of each
uncommitted file, so "still the same uncommitted change" reads unchanged, and "edited again"
reads changed.

A set is filed only when the code did not move while its pictures were taken: if a source file
changed between the moment the set was opened and the moment it is closed, the set is refused
and the pictures are taken again.

What it can't see:

- **The data.** A screen of a running app also shows what the database holds. The verdict says
  so, and names the data the capture was taken with (`application_data`), instead of guessing.
- **Code outside the source paths**, such as a shared component or a global style sheet. Narrow
  paths keep unrelated commits from spoiling a capture; the price is that Claude has to think
  about what else the screen depends on.

## `capture.json`

```json
{
  "schema_version": 1,
  "taken_at": "2026-12-14T10:18:00+01:00",
  "about": "Address form of the checkout page, empty then filled",
  "git": {
    "commit": "4f2c9d1e7a…",
    "branch": "main",
    "dirty": false,
    "dirty_files": [],
    "source_paths": ["src/components/checkout"]
  },
  "source": {
    "kind": "app",
    "url": "http://localhost:3000/checkout",
    "served_from": "main checkout, npm run dev"
  },
  "application_data": {
    "organization": "acme",
    "user": "demo",
    "forced_flags": {}
  },
  "viewport": { "width": 1440, "height": 900, "device_scale_factor": 1 },
  "taken_by": "scripts/captureCheckout.mjs",
  "files": [
    {
      "name": "1-empty.png",
      "width": 1440,
      "height": 900,
      "about": "The form before anything is typed"
    },
    { "name": "2-filled.png", "width": 318, "height": 3004 }
  ]
}
```

`source.kind` is `app`, `storybook`, `figma` or `other`. A `figma` set has no `git` block: its
`source` holds the node (`file_key`, `node_id`, `url`, `node_name`), the file's `file_version`
and `file_last_modified`, and the `node_hash` fingerprint. `application_data` is free-form: each project
puts its own words in it (organization, account, forced flags, seed).

## Real data in pictures

Screenshots of a running app can show names, addresses or readings. The default catalog folder,
`.claude/local/screenshots/`, is meant to be ignored by git: add `.claude/local/` to your
`.gitignore`. The plugin warns each time it files a set in a folder git does not ignore.

## What it needs

| Needed           | Why                                                                           |
| ---------------- | ----------------------------------------------------------------------------- |
| Node 20 or later | To run the scripts. They have no dependencies.                                |
| A git repo       | The verdict compares against the capture's commit.                            |
| `FIGMA_TOKEN`    | Only for Figma exports: a Figma personal access token that can read the file. |

Pictures are PNG files. Videos are not filed.

## Pictures taken before the plugin

Pictures taken earlier can be filed with the time and commit they were taken on
(`start.mjs … --taken-at <time> --commit <hash>`), when that commit is known for sure and no
source file had uncommitted changes then. Their verdict is then computed like any other.

## Settings

Optional. A repo that wants its captures elsewhere names the folder in
`.claude/screenshot-catalog.json`, at its root, as a path from the root:

```json
{
  "root": "docs/screenshots"
}
```

The folder must be inside the repo. The scripts read the settings of the repo they are run from.

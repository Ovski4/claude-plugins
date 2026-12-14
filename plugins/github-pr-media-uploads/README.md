# github-pr-media-uploads — validation screenshots and videos in a GitHub pull request

Claude puts the screenshots and videos that show its work (PNG captures of a page, a component, a
report; `.mp4`, `.mov` or `.webm` screen recordings) in the description of a GitHub pull request,
each under a short caption. GitHub plays the videos in the page.

GitHub's API can't upload files, so the scripts drive a Chromium browser signed in to your
GitHub account. The files are uploaded by GitHub's page itself, the way you would by dropping
them in a comment box (no comment is sent): nothing is committed to the repo, and they are
visible only to people who can see the pull request. The description is then written with
GitHub's `gh` command.

The place is fixed by the scripts, not chosen by the model: the placeholder your pull request
template leaves (see Settings), else a `<!-- screenshots -->` line in the description, else a
« Screenshots » section at the end. Running it again on the same pull request replaces the
earlier screenshots and videos.

Call it with `/github-pr-media-uploads <owner/repo> <pr-number> <file>...`, or ask Claude to put
screenshots or a video on a pull request.

GitHub refuses an image over 10 MB, and a video over 10 MB on a free plan or 100 MB on a paid one.
The scripts stop before uploading a file of another type or over these limits, and warn about a
video between 10 and 100 MB.

Review comments (on a line of the changes) can get screenshots and videos too, so that a remark
about a layout or a cut label shows what it talks about: added at the end of the comment when you
wrote it, else as a reply in its thread.

It runs on Claude Haiku: the scripts do the work, the model only runs them and relays the block to approve.
In Claude Code, the `model` field of `SKILL.md` selects it; a tool that ignores that field runs
the skill on its current model.

## Coming from github-pr-screenshots

Up to version 0.1.0, the plugin was called `github-pr-screenshots`. Uninstall it, install
`github-pr-media-uploads`, and sign in again when Claude asks: the session lived in the old
plugin's data folder, `~/.claude/plugins/data/github-pr-screenshots-ovski4/`, which you can then
delete.

## Pictures from screenshot-catalog

The two plugins work without each other. When both are used, a picture filed by
[screenshot-catalog](../screenshot-catalog) (it sits next to a `capture.json`) is refused until
Claude has checked that it still shows the current code, and says so with `--catalog-checked`:
a pull request never shows a picture of code that has changed since. Pictures outside a catalog
are not concerned.

## Before the first use

Claude runs the sign-in script: a window opens on GitHub's sign-in page, you sign in once (two-factor
step included), and the window closes. The session is kept until GitHub ends it, usually after a
few weeks; Claude asks you to sign in again then.

## Your account, your OK

- The description is changed **under your name**. Claude shows you the block and the files it
  holds, and writes it only after you say yes. If someone edits the description in between,
  nothing is written and Claude prepares the block again.
- The browser profile holds your GitHub session. It lives in the plugin's data folder
  (`~/.claude/plugins/data/github-pr-media-uploads-ovski4/`), outside any repo. Whoever copies that
  folder can act as you: keep it on your machine. Delete it to sign out for good.

## What it needs

| Needed                 | Why                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------- |
| Node 20 or later       | To run the scripts.                                                                   |
| npm and network access | The first run installs Playwright and its Chromium (about 150 MB) in the data folder. |
| A GitHub account       | Signed in once in the window the plugin opens.                                        |
| The `gh` command       | Signed in to the same account, to read and write the description.                     |

## Settings

Optional. A repo whose pull request template leaves a placeholder for screenshots names it in
`.claude/github-pr-media-uploads.json`, at the root of the repo; the screenshots and videos replace
it. A file under the plugin's former name, `.claude/github-pr-screenshots.json`, is still read. The
text must match the description exactly, line breaks and indentation included:

```json
{
  "screenshotsPlaceholder": "- <!-- SCREENSHOT PLACEHOLDER -->\n  ![screenshot](<!-- url -->)"
}
```

The scripts read the settings of the repo they are run from.

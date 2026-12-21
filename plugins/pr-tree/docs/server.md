# The page's server

What `pr-tree serve` runs: where it answers, how often it reads GitHub, what it writes. What its page shows is in [Following a story](../README.md#following-a-story).

Part of the reference of [pr-tree](../README.md).

- **It answers on this machine only** (`127.0.0.1`), to requests that carry the token
  of the address it printed. The page sends it in a header; the address of an image an
  agent registered carries it itself, so that the page can show the image and open it in
  a tab of its own.
- **One server per clone**: a second `serve` prints the address of the first.
- **The address stays valid**, and can be bookmarked: a server started again keeps its
  token, which is kept in `server.json`. A page left open connects again when the server
  comes back on the same port, and says it is disconnected otherwise.
  `serve --new-token` draws a new token; a page left open with the earlier one then says
  the server was started again.
- **A clone with several plans** gets their list at the server's address; a story's
  page links back to it. With one plan, the address opens it. `?story=SHOP-42` names
  one.
- **The page follows by itself.** While a page is open on a story, the server reads its
  state again every 10 seconds and sends it when it changed.
- **GitHub is asked at most once per `github.pollSeconds`** (60 by default): one request
  for the pull requests of all the branches, and one more per open pull request marked
  ready (or labelled), for the last push of its branch. The review threads of the open
  pull requests are asked at most once per `github.reviewCommentPollSeconds` (30 by
  default), in one request.
- **When GitHub cannot be read**, what was read before stays shown, with when it was
  read and when the next try comes: each failed try doubles the wait, up to 5 minutes.
- **It changes nothing in the repo nor on GitHub**: it runs no command of the settings.
  It writes files of its own (`github.json`, `github-review-threads.json`,
  `review-comments.json` and `server.json`), the inbox items a page sends it (see
  [Files](files.md)), and the number of agents at a time the page's settings set.

The two addresses a page writes to:

| Address                                  | What it does                                                                                                                                                                         |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /api/plans/<story>/inbox`          | Takes 1 to 20 items as JSON, checks each as `inbox add` does, keeps all or none, answers with the time it kept them, and computes the state again at once for the pages that listen. |
| `POST /api/preferences/agents-at-a-time` | Writes `agentsAtATime` in `.pr-tree/local/preferences.json`, then computes the state of every story again. That address is written to, never read.                                   |

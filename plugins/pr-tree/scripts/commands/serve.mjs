// @ts-check
// pr-tree serve [--port <n>] [--new-token]: starts the server of the clone, which shows
// its plans in the developer's browser, and prints the address to open. It runs until it
// is stopped (Ctrl+C). One server per clone: a second `serve` prints the address of the
// first. The address holds a token, the same at every start so that a bookmark and an
// open tab keep working; --new-token draws another one.
// TODO: `--open`, which opens the address in the default browser, is missing.
import { CommandFailure, EXIT_CODE_NOT_USABLE } from "../lib/commandFailure.mjs"
import { findMainCheckout } from "../lib/mainCheckout.mjs"
import { readSettings } from "../lib/settings.mjs"
import { startServer } from "../server/server.mjs"
import {
  buildPageUrl,
  drawToken,
  findRunningServer,
  readKeptToken,
  writeServerFile,
} from "../server/serverFile.mjs"

const LARGEST_PORT = 65535

/** @type {import("../cli.mjs").Command} */
export const serveCommand = {
  usage: "pr-tree serve [--port <n>] [--new-token]",
  argumentCount: 0,
  options: ["port"],
  flags: ["new-token"],
  async run(_, { currentFolder, homeFolder, print, options, flags }) {
    const mainCheckout = findMainCheckout(currentFolder)
    const settings = readSettings(mainCheckout)
    const runningServer = await findRunningServer(mainCheckout)
    const isNewTokenAsked = flags.includes("new-token")
    if (runningServer && isNewTokenAsked)
      throw new CommandFailure(
        `The server of this clone already runs (process ${runningServer.pid}), and keeps its token while it does: stop it, then run pr-tree serve --new-token.`,
        EXIT_CODE_NOT_USABLE,
      )
    if (runningServer) {
      print(
        `The server of this clone already runs (process ${runningServer.pid}). Open ${buildPageUrl(runningServer)}`,
      )
      return
    }
    const port = Number(options.port ?? settings.server.port)
    if (!Number.isInteger(port) || port < 0 || port > LARGEST_PORT)
      throw new CommandFailure(
        `"--port ${options.port}" is not a port: give a whole number from 0 (any free port) to ${LARGEST_PORT}.`,
        EXIT_CODE_NOT_USABLE,
      )
    const server = await startServer({
      mainCheckout,
      homeFolder,
      port,
      token:
        (isNewTokenAsked ? null : readKeptToken(mainCheckout)) ?? drawToken(),
      // The port the developer asked for on the command line is that one or none.
      canTryNextPorts: options.port === undefined,
    }).catch((error) => {
      throw new CommandFailure(
        `The server could not start on the port ${port}: ${error.message}`,
        EXIT_CODE_NOT_USABLE,
      )
    })
    try {
      writeServerFile(mainCheckout, {
        port: server.port,
        pid: process.pid,
        token: server.token,
        startedAt: new Date().toISOString(),
      })
    } catch (error) {
      // Without its file the server could not be found again: it does not stay.
      await server.stop()
      throw new CommandFailure(
        `The server was stopped: its file could not be written. ${/** @type {Error} */ (error).message}`,
        EXIT_CODE_NOT_USABLE,
      )
    }
    // Ctrl+C, a kill, and the terminal being closed.
    for (const signal of /** @type {const} */ (["SIGINT", "SIGTERM", "SIGHUP"]))
      process.once(signal, () => server.stop())
    print(
      `The server of this clone runs. Open ${buildPageUrl(server)}\nIt answers on this machine only, and reads: it changes nothing. Stop it with Ctrl+C.`,
    )
  },
}

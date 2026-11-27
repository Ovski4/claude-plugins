#!/usr/bin/env node
// @ts-check
// The pr-tree command, as a person, an orchestrator or an agent runs it.
import os from "node:os"
import { runCli } from "../scripts/cli.mjs"

process.exitCode = await runCli(process.argv.slice(2), {
  currentFolder: process.cwd(),
  homeFolder: os.homedir(),
  print: (text) => console.log(text),
  printError: (text) => console.error(text),
})

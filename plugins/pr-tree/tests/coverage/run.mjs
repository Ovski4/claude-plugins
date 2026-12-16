// @ts-check
// Usage: node tests/coverage/run.mjs
// Runs the tests under nyc (istanbul's command) and fails when a file of scripts/ is not
// fully covered; the thresholds are in .nycrc.json. The hook is named by its absolute
// location because the functional tests start commands from other folders.
import { spawnSync } from "node:child_process"
import { fileURLToPath } from "node:url"

const pluginFolder = fileURLToPath(new URL("../../", import.meta.url))
const registerHook = new URL("./registerInstrumentation.mjs", import.meta.url)
const { status } = spawnSync(
  "npx",
  ["nyc", "node", "--test", "tests/*.test.mjs"],
  {
    cwd: pluginFolder,
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --import=${registerHook.href}`,
    },
  },
)
process.exit(status ?? 1)

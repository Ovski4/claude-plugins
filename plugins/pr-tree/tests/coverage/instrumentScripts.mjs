// @ts-check
// A module loader hook: gives Node the files of scripts/ with istanbul's counters added, so
// that nyc can tell which lines the tests ran. nyc alone only does it for CommonJS files.
// Every process started under registerInstrumentation.mjs gets it, whatever folder it runs
// in: that is how a command run by a functional test in a temporary repo is counted too.
import { fileURLToPath } from "node:url"
import { createInstrumenter } from "istanbul-lib-instrument"

const SCRIPTS_FOLDER_URL = new URL("../../scripts/", import.meta.url).href
const instrumenter = createInstrumenter({ esModules: true })

/**
 * @param {string} url
 * @param {object} context
 * @param {(url: string, context: object) => Promise<{ format: string, source: string | ArrayBuffer | Uint8Array }>} nextLoad
 */
export async function load(url, context, nextLoad) {
  const loaded = await nextLoad(url, context)
  if (!url.startsWith(SCRIPTS_FOLDER_URL) || loaded.format !== "module")
    return loaded
  const source =
    typeof loaded.source === "string"
      ? loaded.source
      : new TextDecoder().decode(loaded.source)
  return {
    ...loaded,
    source: instrumenter.instrumentSync(source, fileURLToPath(url)),
  }
}

// @ts-check
// Preloaded in every process of a coverage run (node --import): installs the loader hook.
import { register } from "node:module"

register("./instrumentScripts.mjs", import.meta.url)

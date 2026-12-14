// @ts-check
// The size of a PNG image, read from its header: 8 signature bytes, then the IHDR chunk, whose
// data starts at byte 16 with the width and the height as 4-byte big-endian numbers.
import fs from "node:fs"

const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
const HEADER_LENGTH = 24

/**
 * @param {string} file
 * @returns {{ width: number, height: number } | null} null when the file is not a PNG
 */
export function readPngSize(file) {
  const header = Buffer.alloc(HEADER_LENGTH)
  const fileDescriptor = fs.openSync(file, "r")
  try {
    const bytesRead = fs.readSync(fileDescriptor, header, 0, HEADER_LENGTH, 0)
    if (bytesRead < HEADER_LENGTH) return null
  } finally {
    fs.closeSync(fileDescriptor)
  }
  if (!header.subarray(0, 8).equals(PNG_SIGNATURE)) return null
  if (header.toString("latin1", 12, 16) !== "IHDR") return null
  return { width: header.readUInt32BE(16), height: header.readUInt32BE(20) }
}

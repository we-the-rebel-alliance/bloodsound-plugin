import { lstat, readFile } from "node:fs/promises"
import { crc32 } from "node:zlib"
import { invalid, unavailable } from "./runner.ts"

export async function bounded(path: string) {
  const info = await lstat(path)
  if (!info.isFile() || info.size < 44 || info.size > 20 * 1024 ** 2) invalid("Expected a regular media file of at most 20 MiB.")
  return readFile(path)
}

/** Match the native decoder's simple RIFF subset. Ignore metadata, never
 * return it. Accept an omitted pad only on the final, odd-sized data chunk. */
export function wave(b: Buffer) {
  if (b.length < 44 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WAVE" ||
    b.readUInt32LE(4) !== b.length - 8) invalid("Expected a complete RIFF/WAVE file.")
  let channels = 0
  let rate = 0
  let bits = 0
  let frames = 0
  let pos = 12
  for (let count = 0; pos < b.length; count++) {
    if (count >= 256 || pos + 8 > b.length) invalid("Invalid WAV chunk table.")
    const tag = b.toString("latin1", pos, pos + 4)
    const size = b.readUInt32LE(pos + 4)
    pos += 8
    if (pos + size > b.length) invalid("Truncated WAV chunk.")
    if (tag === "fmt ") {
      if (channels || size < 16 || b.readUInt16LE(pos) !== 1) invalid("Use a single uncompressed PCM format.")
      channels = b.readUInt16LE(pos + 2)
      rate = b.readUInt32LE(pos + 4)
      bits = b.readUInt16LE(pos + 14)
      const step = channels * (bits / 8)
      if (![1, 2].includes(channels) || ![44100, 48000].includes(rate) || ![16, 24].includes(bits) ||
        b.readUInt16LE(pos + 12) !== step || b.readUInt32LE(pos + 8) !== step * rate) {
        invalid("Use mono or stereo 16/24-bit PCM WAV at 44100 or 48000 Hz.")
      }
    } else if (tag === "data") {
      if (!channels || !size || frames) invalid("Use one WAV data chunk after its format.")
      frames = size / (channels * bits / 8)
      if (!Number.isInteger(frames) || frames < 64 || frames > rate * 60) invalid("Expected 64 sample frames to 60 seconds of PCM.")
    }
    pos += size
    if (pos < b.length || tag !== "data") pos += size % 2
  }
  if (!frames || pos !== b.length) invalid("Missing or incomplete WAV audio.")
  return { channels, rate, bits, frames }
}

/** Check the sheet dimensions, chunk bounds and checksums before publishing. */
export function sheet(b: Buffer) {
  const bad = () => unavailable("Blood Sound returned an incomplete inspection sheet.")
  if (b.length < 57 || b.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") return bad()
  const width = b.readUInt32BE(16)
  const height = b.readUInt32BE(20)
  if (width !== 1440 || height !== 900) return bad()
  let pixels = false
  for (let i = 8; i + 12 <= b.length;) {
    const bytes = b.readUInt32BE(i)
    const tag = b.toString("latin1", i + 4, i + 8)
    const end = i + 8 + bytes
    if (end + 4 > b.length || crc32(b.subarray(i + 4, end)) !== b.readUInt32BE(end)) return bad()
    if (i === 8 && (tag !== "IHDR" || bytes !== 13)) return bad()
    if (tag === "IDAT" && bytes) pixels = true
    if (tag === "IEND" && !bytes && pixels && end + 4 === b.length) return { width, height }
    i = end + 4
  }
  return bad()
}

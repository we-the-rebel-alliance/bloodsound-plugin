import { createHash } from "node:crypto"
import { constants } from "node:fs"
import { link, lstat, mkdtemp, open, realpath, rm, stat } from "node:fs/promises"
import { tmpdir } from "node:os"
import { dirname, extname, isAbsolute, join } from "node:path"
import { RegisterError, refusal } from "@we-the-rebel-alliance/plugin-contract/register"
import { invalid } from "./provider/runner.ts"

const LIMIT = 64 * 1024 ** 2
export function digest(data: string | Buffer) {
  return createHash("sha256").update(data).digest("hex")
}

export function local(value: unknown, types: string[]): string {
  if (typeof value !== "string" || value.trim() !== value || !value || value.length > 220 ||
    isAbsolute(value) || /[\\:\p{Cc}]/u.test(value) || value.startsWith("~") ||
    value.split("/").some(part => !part || part.startsWith(".")) || !types.includes(extname(value).toLowerCase())) {
    invalid(`Expected a relative workspace path ending in ${types.join(", ")}.`, "Use visible files and folders without links or parent traversal.")
  }
  return value
}

async function checkFolder(root: string, file: string) {
  const folder = dirname(join(root, file))
  if (await realpath(folder) !== folder || !(await stat(folder)).isDirectory()) invalid("Use an existing folder without links.")
  return folder
}

function signature(ext: string, b: Buffer) {
  if (ext === ".png") return b.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" && b.toString("ascii", 12, 16) === "IHDR"
  if (ext === ".wav") return b.toString("ascii", 0, 4) === "RIFF" && b.toString("ascii", 8, 12) === "WAVE"
  return false
}

async function snapshot(path: string, ext: string, signal: AbortSignal, copy?: string, remaining = LIMIT) {
  signal.throwIfAborted()
  const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  try {
    const info = await file.stat()
    if (!info.isFile() || !info.size || info.size > LIMIT) invalid("Expected a bounded, non-empty regular file.")
    if (info.size > remaining) invalid("Inputs exceed 64 MiB.", "Use a shorter source or fewer files.")
    const header = Buffer.alloc(32)
    await file.read(header, 0, 32, 0)
    if (!signature(ext, header)) invalid("The file header does not match the requested format.")
    const hash = createHash("sha256")
    const out = copy ? await open(copy, "wx", 0o600) : undefined
    try {
      const buffer = Buffer.allocUnsafe(Math.min(info.size, 1024 ** 2))
      for (let pos = 0; pos < info.size;) {
        signal.throwIfAborted()
        const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, info.size - pos), pos)
        if (!bytesRead) invalid("The input changed during reading.")
        const block = buffer.subarray(0, bytesRead)
        hash.update(block)
        if (out) await out.writeFile(block)
        pos += bytesRead
      }
      const now = await file.stat()
      if (now.size !== info.size || now.ctimeMs !== info.ctimeMs) invalid("The input changed during reading.")
      return { sha256: hash.digest("hex"), bytes: info.size }
    } finally { await out?.close() }
  } finally { await file.close() }
}

/** The native CLI only sees private copies, with generated filenames. */
export class Job {
  readonly root: string
  readonly dir: string
  readonly signal: AbortSignal
  readonly inputs = new Map<string, { name: string; sha256: string; bytes: number }>()
  bytes = 0

  constructor(root: string, dir: string, signal: AbortSignal) {
    this.root = root
    this.dir = dir
    this.signal = signal
  }

  async stage(value: unknown, types: string[]): Promise<string> {
    const file = local(value, types)
    const existing = this.inputs.get(file)
    if (existing) return existing.name
    await checkFolder(this.root, file)
    const path = join(this.root, file)
    const ext = extname(file).toLowerCase()
    const name = `i${digest(file).slice(0, 20)}${ext}`
    if (!(await lstat(path)).isFile()) invalid("Expected a regular file without links.")
    const data = await snapshot(path, ext, this.signal, join(this.dir, name), LIMIT - this.bytes)
    this.bytes += data.bytes
    this.inputs.set(file, { name, ...data })
    return name
  }

  async destination(value: unknown, types: string[]) {
    const file = local(value, types)
    await checkFolder(this.root, file)
    const target = join(this.root, file)
    const present = await lstat(target).catch(e => {
      if (e.code !== "ENOENT") throw e
    })
    if (present) invalid("The output already exists.", "Preview again with a fresh destination.")
    return file
  }

  fingerprints() {
    return Object.fromEntries([...this.inputs].map(([file, info]) => [file, info.sha256]))
  }

  async publish(source: string, output: string, expected: string) {
    const ext = extname(output).toLowerCase()
    await this.destination(output, [ext])
    const parent = dirname(join(this.root, output))
    const tmp = await mkdtemp(join(parent, ".bloodsound-"))
    try {
      const part = join(tmp, "staged")
      // Copy and hash the same bytes. Validate the sources after the potentially long copy.
      const receipt = await snapshot(source, ext, this.signal, part)
      if (receipt.sha256 !== expected) stale()
      for (const [file, item] of this.inputs) {
        await checkFolder(this.root, file)
        const current = await snapshot(join(this.root, file), extname(file).toLowerCase(), this.signal)
        if (current.sha256 !== item.sha256) stale()
      }
      await checkFolder(this.root, output)
      this.signal.throwIfAborted()
      await link(part, join(this.root, output)) // atomic, never replaces an existing name
      return receipt
    } finally { await rm(tmp, { recursive: true, force: true }) }
  }
}

export function stale(): never {
  throw new RegisterError(refusal("PLAN_INVALID", "The preview, output or source changed", "Review a fresh preview and commit its planId."))
}

export async function inWorkspace<T>(workspace: string, signal: AbortSignal, work: (job: Job) => Promise<T>) {
  const root = await realpath(workspace)
  const dir = await mkdtemp(join(await realpath(tmpdir()), "bloodsound-"))
  try {
    return await work(new Job(root, dir, signal))
  } catch (e) {
    if (e instanceof RegisterError) throw e
    if (signal.aborted) throw new RegisterError(refusal("UNAVAILABLE", "The operation was cancelled", "Run it again when ready."))
    invalid("Could not read the inputs or publish a complete file.", "Use existing folders, local regular files and a new destination. Check free space and permissions.")
  } finally { await rm(dir, { recursive: true, force: true }) }
}

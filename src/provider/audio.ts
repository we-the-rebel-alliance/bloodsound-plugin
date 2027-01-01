import { join } from "node:path"
import { digest, type Job, stale } from "../workspace.ts"
import { bounded, sheet, wave } from "./media.ts"
import { invalid, unavailable, type Data, type Studio } from "./runner.ts"

export type Plan = { input: Data; sources: Record<string, string>; digest: string }

function identifier(value: unknown) {
  if (typeof value !== "string" || !/^[a-z0-9_]{1,64}$/.test(value)) invalid("Use an exact ID from catalog.")
  return value
}

async function catalog(job: Job, cli: Studio, kind: unknown) {
  const args = kind === "sfx" ? ["sfx", "--list", "--json"] : ["instruments"]
  const { entries } = await cli.run(args, job.dir, job.signal)
  if (!Array.isArray(entries) || !entries.length || entries.length > 256 ||
    entries.some(e => !e || typeof e.id !== "string" || !/^[a-z0-9_]{1,64}$/.test(e.id) ||
      (kind === "sfx" ? typeof e.category !== "string" || typeof e.loopable !== "boolean" : typeof e.family !== "string" || typeof e.label !== "string"))) {
    unavailable("Blood Sound returned an invalid catalog.")
  }
  return entries as Data[]
}

async function source(job: Job, path: unknown) {
  const name = await job.stage(path, [".wav"])
  return { name, ...wave(await bounded(join(job.dir, name))) }
}

async function measure(job: Job, cli: Studio, name: string, info: ReturnType<typeof wave>, options: Data = {}, mode = "inspect") {
  const limits = [options.targetLufs ?? -18, options.tolerance ?? 1, options.maxDbtp ?? -1.5, options.seamTolerance ?? "off"]
  const report = await cli.run([mode, name, ...limits.map(String)], job.dir, job.signal)
  if (report.frames !== info.frames || report.sample_rate !== info.rate || typeof report.passed !== "boolean" ||
    !Array.isArray(report.failed_checks) || !report.failed_checks.every(x => typeof x === "string") ||
    report.passed !== (report.failed_checks.length === 0) || !Number.isInteger(report.clipped_samples) ||
    report.non_finite_samples !== 0 || !Number.isFinite(report.true_peak_dbtp) || !Number.isFinite(report.integrated_lufs)) {
    unavailable("The audio measurements do not match the WAV.")
  }
  return { ...report, bits: info.bits, channels: info.channels, loopChecked: limits[3] !== "off" } as Data
}

export async function read(job: Job, cli: Studio, method: string, input: Data): Promise<Data> {
  if (method === "catalog") {
    const all = await catalog(job, cli, input.kind)
    const q = String(input.query ?? "").toLowerCase().trim()
    const entries = all.filter(e => [e.id, e.label, e.category, e.family].some(v => typeof v === "string" && v.toLowerCase().includes(q)))
    return { kind: input.kind, total: all.length, matched: entries.length, entries }
  }
  async function inspect(path: unknown) {
    const f = await source(job, path)
    return measure(job, cli, f.name, f, input)
  }
  if (method === "inspect") return inspect(input.file)
  if (method !== "compare") invalid("Unknown read operation.")
  const reference = await inspect(input.reference)
  const candidate = await inspect(input.candidate)
  const delta: Data = {}
  for (const k of ["duration_ms", "integrated_lufs", "true_peak_dbtp", "rms_dbfs", "click_count", "clipped_samples"]) {
    const a = reference[k]
    const b = candidate[k]
    if (typeof a === "number" && typeof b === "number") delta[k] = Number((b - a).toFixed(4))
  }
  return { reference, candidate, delta }
}

type Note = { atMs: number; durationMs: number; midi: number; velocity?: number }
function notes(input: Data) {
  const rows = [...input.notes as Note[]].sort((a, b) => a.atMs - b.atMs)
  const ends = new Map<number, number>()
  const args: string[] = []
  for (const row of rows) {
    const end = row.atMs + row.durationMs
    if (end > Number(input.durationMs)) invalid("A note extends beyond the part.", "Increase durationMs or shorten the note.")
    if ((ends.get(row.midi) ?? 0) > row.atMs) invalid("Overlapping notes on the same MIDI key have ambiguous releases.")
    ends.set(row.midi, end)
    args.push(...[row.atMs, row.durationMs, row.midi, row.velocity ?? 0.8].map(String))
  }
  return args
}

type Clip = { file: string; at: number; start?: number; length?: number; fadeIn?: number; fadeOut?: number; balance?: number; gainDb?: number }
async function mixArgs(job: Job, input: Data) {
  const args = ["mix", String(input.frames), String(input.targetLufs ?? "off")]
  const seen = new Map<string, Awaited<ReturnType<typeof source>>>()
  let decoded = 0
  for (const clip of input.clips as Clip[]) {
    const f = seen.get(clip.file) ?? await source(job, clip.file)
    seen.set(clip.file, f)
    decoded += f.frames
    if (decoded > 48000 * 240) invalid("The mix would decode more than four minutes including repeat uses.")
    if (f.rate !== 48000) invalid("Mix inputs must be 48000 Hz.")
    const start = clip.start ?? 0
    const length = clip.length ?? f.frames - start
    const fadeIn = clip.fadeIn ?? 0
    const fadeOut = clip.fadeOut ?? 0
    if (length <= 0 || start + length > f.frames || clip.at + length > Number(input.frames) || fadeIn + fadeOut > length) {
      invalid("A clip or its fades exceed the available sample frames.", "Set an explicit length that fits the source and destination.")
    }
    args.push(f.name, ...[clip.at, start, length, clip.gainDb ?? 0, clip.balance ?? 0, fadeIn, fadeOut].map(String))
  }
  return args
}

async function synthArgs(job: Job, cli: Studio, method: string, input: Data) {
  const fx = method === "sfx"
  const id = identifier(fx ? input.preset : input.instrument)
  const entry = (await catalog(job, cli, fx ? "sfx" : "instruments")).find(e => e.id === id)
  if (!entry) invalid("Unknown preset or instrument.", "Look up the exact ID with catalog.")
  if (!fx) return ["render", id, String(input.durationMs), String(input.seed ?? 42), input.dry ? "dry" : "room", ...notes(input)]
  if (input.loop && !entry.loopable) invalid("This preset does not support loop synthesis.")
  const args = ["sfx", id, "out.wav", "--json", "--seed", String(input.seed ?? 42)]
  const flags = { velocity: "vel", size: "size", distance: "dist", seconds: "dur", viscosity: "viscosity", hardness: "hardness", pan: "pan", shoe: "shoe", bounces: "bounces" }
  for (const [key, flag] of Object.entries(flags)) if (input[key] !== undefined) args.push(`--${flag}`, String(input[key]))
  if (input.loop) args.push("--loop")
  return args
}

/** Render and inspect privately on both calls. The plan binds the actual
 * bytes as well as the request, so a change in DSP output needs a new review. */
export async function action(job: Job, cli: Studio, method: string, input: Data, held?: Plan) {
  const png = method === "sheet"
  const ext = png ? ".png" : ".wav"
  const output = await job.destination(input.output, [ext])
  const path = join(job.dir, `out${ext}`)
  const params: Data = { ...input }
  delete params.output
  let args: string[] = []
  let expectedFrames: number | undefined
  let file: Awaited<ReturnType<typeof source>> | undefined
  if (method === "mix") {
    args = await mixArgs(job, input)
    expectedFrames = Number(input.frames)
  } else if (method === "sfx" || method === "render") {
    args = await synthArgs(job, cli, method, input)
    if (method === "render") expectedFrames = Number(input.durationMs) * 48
  } else if (png || method === "clean") {
    file = await source(job, input.file)
    if (!png) {
      if (file.rate !== 48000 || file.frames > 30 * 48000) invalid("Repair requires up to 30 seconds at 48000 Hz.")
      args = ["clean", file.name, "out.wav", "--preset", identifier(input.preset), "--json"]
      if (input.dehumHz) args.push("--dehum", String(input.dehumHz))
      for (const flag of ["declip", "decrackle", "dewind", "deharsh"]) if (input[flag]) args.push(`--${flag}`)
      expectedFrames = file.frames
    }
  } else invalid("Unknown save operation.")

  const sources = job.fingerprints()
  if (held && (Object.keys(sources).length !== Object.keys(held.sources).length ||
    Object.entries(sources).some(([p, hash]) => held.sources[p] !== hash))) stale()
  const result: Data = { settings: params }
  let qa: Data
  if (png && file) {
    qa = await measure(job, cli, file.name, file, {}, "sheet")
    Object.assign(result, sheet(await bounded(path)))
  } else {
    if (file) result.before = await measure(job, cli, file.name, file)
    const render = await cli.run(args, job.dir, job.signal)
    if (render.overload) invalid("Samples exceed full scale before WAV encoding.", "Reduce clip gains or set a mastering target.")
    const info = wave(await bounded(path))
    if (info.rate !== 48000 || info.channels !== (method === "clean" ? 1 : 2) || info.bits !== 24 ||
      (expectedFrames !== undefined && info.frames !== expectedFrames)) unavailable("Unexpected rendered WAV format or length.")
    qa = await measure(job, cli, "out.wav", info, input.loop ? { seamTolerance: 0.01 } : input)
    if (qa.clipped_samples || Number(qa.true_peak_dbtp) > 0) invalid("The render would overload.", "Reduce clip gains or set a mastering target.")
  }
  const bytes = await bounded(path)
  const sha256 = digest(bytes)
  const summary = { operation: method, outputPath: output, result: { ...result, qa, sha256, bytes: bytes.length } }
  if (!held) {
    const changes = [
      `Create ${output} (${bytes.length} bytes). No replacement.`,
      `${qa.frames} frames at ${qa.sample_rate} Hz. ${qa.integrated_lufs} LUFS, ${qa.true_peak_dbtp} dBTP.`,
      qa.passed ? "Audio checks passed." : `Review: ${(qa.failed_checks as string[]).join(", ")}.`,
    ]
    return { method, output: summary, changes, cost: "Local CPU and disk only. No service fee.", payload: { input, sources, digest: sha256 }, trust: "untrusted" }
  }
  if (held.digest !== sha256) stale()
  await job.publish(path, output, sha256)
  return { output: summary, trust: "untrusted" }
}

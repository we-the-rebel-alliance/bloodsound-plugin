import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { after, test } from "node:test"
import { handlersFor } from "../../src/handlers/index.ts"
import { sheet, wave } from "../../src/provider/media.ts"
import { studio, type Data } from "../../src/provider/runner.ts"
import { digest } from "../../src/workspace.ts"
import { pcm, run } from "../support/handlers.ts"

const home = process.env.BLOODSOUND_HOME
if (!home) throw new Error("Set BLOODSOUND_HOME to the installed runtime directory. Native tests never skip.")
const root = mkdtempSync(join(tmpdir(), "bloodsound-native-"))
after(() => rmSync(root, { force: true, recursive: true }))
const file = (name: string) => join(root, name)
const cli = studio({})
const handlers = handlersFor(root, cli, "2.6.7")
async function report(method: string, input: Data) {
  const response = await run(handlers, method, input) as { trust: string; report: Data }
  assert.equal(response.trust, "untrusted")
  return response.report
}
async function save(method: string, input: Data) {
  const path = file(String(input.output))
  const plan = await run(handlers, `plan_${method}`, input) as { output: { result: { sha256: string; qa: Data } } }
  assert.ok(!existsSync(path))
  const answer = await run(handlers, method, {}, { plan }) as Data
  assert.deepEqual(answer.output, plan.output)
  assert.equal(digest(readFileSync(path)), plan.output.result.sha256)
  return plan.output.result.qa
}

test("the pinned bridge runs and responds to filtered catalog queries", async () => {
  await cli.ready(new AbortController().signal)
  const switches = await report("catalog", { kind: "sfx", query: "toggle" })
  assert.equal(switches.total, 143)
  assert.equal(switches.matched, 2)
  const instruments = await report("catalog", { kind: "instruments", query: "PIANOS" })
  assert.equal(instruments.total, 113)
  assert.equal(instruments.matched, 7)
})

test("an isolated note from each playable instrument and every effect render non-silent stereo", async () => {
  for (const kind of ["instruments", "sfx"]) {
    const entries = (await report("catalog", { kind })).entries as Data[]
    assert.equal(new Set(entries.map(e => e.id)).size, entries.length)
    for (const e of entries) {
      const path = file("out.wav")
      rmSync(path, { force: true })
      const args = kind === "sfx" ? ["sfx", String(e.id), "out.wav", "--json"] :
        ["render", String(e.id), "800", "42", "dry", "12", "525", String(e.probeMidi), "0.78"]
      execFileSync(join(home, "bloodsound"), args, { cwd: root, timeout: 30000, env: { HOME: root, LANG: "C" } })
      const audio = readFileSync(path)
      const info = wave(audio)
      assert.equal(info.rate, 48000)
      assert.equal(info.channels, 2)
      assert.equal(info.bits, 24)
      if (kind === "instruments") assert.equal(info.frames, 38400)
      assert.ok(audio.subarray(44).some((b, i) => i % 3 === 2 && b > 0 && b < 255), String(e.id))
    }
  }
})

test("the same seed reproduces a loop and the encoded file passes its seam check", async () => {
  const input = { preset: "wind_breeze", seconds: 2, seed: 42, loop: true }
  const qa = await save("sfx", { ...input, output: "a.wav" })
  await save("sfx", { ...input, output: "b.wav" })
  assert.deepEqual(readFileSync(file("a.wav")), readFileSync(file("b.wav")))
  assert.equal(qa.frames, 96000)
  assert.equal(qa.loopChecked, true)
  assert.equal(qa.seam_ok, true)
  assert.deepEqual(qa, await report("inspect", { file: "a.wav", seamTolerance: 0.01 }))
})

test("render keeps the requested tail and an isolated key produces energy", async () => {
  const qa = await save("render", { instrument: "music_box", durationMs: 1350, notes: [{ midi: 72, atMs: 120, durationMs: 600 }], output: "note.wav" })
  assert.equal(qa.frames, 64800)
  assert.ok(Number(qa.rms_dbfs) > -60)
})

test("mix trims and positions a single impulse at exactly the requested sample, with balance and gain", async () => {
  const impulse = pcm(4800, 1, 48000, 16)
  impulse.writeInt16LE(4096, 44 + 2 * 50)
  writeFileSync(file("pulse.wav"), impulse)
  await save("mix", { frames: 48000, clips: [{ file: "pulse.wav", at: 2000, start: 50, length: 1500, balance: -1 }], output: "placed.wav" })
  const b = readFileSync(file("placed.wav"))
  // The engine adds deterministic triangular dither when encoding 24 bit PCM.
  for (let i = 0; i < 96000; i++) {
    const expected = i === 4000 ? 1048576 : 0
    assert.ok(Math.abs(b.readIntLE(44 + 3 * i, 3) - expected) <= 1, `sample ${i}`)
  }
  assert.deepEqual(readFileSync(file("pulse.wav")), impulse)
})

test("overload is refused before quantisation can conceal clipping", async () => {
  const pulse = pcm(4800, 1, 48000, 16)
  pulse.writeInt16LE(26000, 44 + 2 * 50)
  writeFileSync(file("hot.wav"), pulse)
  await assert.rejects(run(handlers, "plan_mix", {
    frames: 4800, clips: [{ file: "hot.wav", at: 0, gainDb: 12 }], output: "bad.wav",
  }), /full scale/)
  assert.ok(!existsSync(file("bad.wav")))
})

test("repair emits mono and exposes level changes without changing the source", async () => {
  const source = pcm(48000, 1, 48000, 16)
  for (let i = 0; i < 48000; i++) source.writeInt16LE(Math.round(4000 * Math.sin(i / 37)), 44 + 2 * i)
  writeFileSync(file("input.wav"), source)
  const qa = await save("clean", { file: "input.wav", preset: "narrator", dehumHz: 50, output: "clean.wav" })
  assert.equal(qa.channels, 1)
  assert.equal(qa.frames, 48000)
  const diff = (await report("compare", { reference: "input.wav", candidate: "clean.wav" })).delta as Data
  assert.equal(diff.duration_ms, 0)
  assert.ok(Number.isFinite(diff.integrated_lufs))
  assert.deepEqual(readFileSync(file("input.wav")), source)
})

test("silence is a failed loudness check, not a failed invocation", async () => {
  writeFileSync(file("silent.wav"), pcm(44100, 2, 44100, 16))
  const qa = await report("inspect", { file: "silent.wav" })
  assert.equal(qa.passed, false)
  assert.ok((qa.failed_checks as string[]).includes("integrated_lufs"))
  await save("sheet", { file: "silent.wav", output: "levels.png" })
  assert.deepEqual(sheet(readFileSync(file("levels.png"))), { width: 1440, height: 900 })
})

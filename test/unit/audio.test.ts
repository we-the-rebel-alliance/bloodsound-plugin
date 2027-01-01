import assert from "node:assert/strict"
import { existsSync, mkdirSync, readFileSync, readdirSync, symlinkSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { test, type TestContext } from "node:test"
import { handlersFor } from "../../src/handlers/index.ts"
import { manifest } from "../../src/manifest.ts"
import { sheet, wave } from "../../src/provider/media.ts"
import { execute, studio, type Data, type Studio } from "../../src/provider/runner.ts"
import { digest, local } from "../../src/workspace.ts"
import { createTempWorkspace, fake, pcm, png, run, scenarios } from "../support/handlers.ts"

function workspace(t: TestContext, cli: Studio = fake) {
  const ws = createTempWorkspace()
  t.after(ws.cleanup)
  const h = handlersFor(ws.dir, cli, "2.6.7")
  return {
    dir: ws.dir, h,
    call: (method: string, input: Data, plan?: unknown) => run(h, method, input, { plan }) as Promise<Data>,
    file: (name: string) => join(ws.dir, name),
  }
}

test("the manifest and the registered methods agree", t => {
  const { h } = workspace(t)
  assert.deepEqual(Object.keys(h).sort(), Object.keys(manifest.methods).sort())
  assert.deepEqual(manifest.actions.map(x => x.commit), scenarios.map(x => x.commit))
})

test("validate WAV layout, content length, channel count, rate, byte rate and padding", () => {
  for (const n of [64, 65, 48000]) for (const ch of [1, 2]) for (const bits of [16, 24]) {
    assert.deepEqual(wave(pcm(n, ch, 44100, bits)), { frames: n, channels: ch, bits, rate: 44100 })
  }
  for (const bad of [pcm(63), pcm(200, 3), pcm(200, 2, 123), pcm(200, 1, 48000, 32), pcm().subarray(0, 100)]) {
    assert.throws(() => wave(bad), /INPUT_INVALID/)
  }
  for (const index of [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const malformed = pcm()
    malformed[index] = 255
    assert.throws(() => wave(malformed), /INPUT_INVALID/)
  }
})

test("inspection sheets require complete PNG chunks and valid checksums", () => {
  assert.deepEqual(sheet(png), { width: 1440, height: 900 })
  const changed = Buffer.from(png)
  changed[49] = 255
  for (const bad of [pcm(), changed, png.subarray(0, -2), Buffer.concat([png, Buffer.alloc(4)])]) {
    assert.throws(() => sheet(bad), /UNAVAILABLE/)
  }
})

test("visible relative paths only, including folders", () => {
  for (const path of ["/outside.wav", ".env.wav", "x/../y.wav", "x/.links/y.wav", "x//file.wav", "x\n.wav", "http://host/t.wav", "a\\b.wav", "a.mp3"]) {
    assert.throws(() => local(path, [".wav"]), /INPUT_INVALID/)
  }
  assert.equal(local("Takes A/One.WAV", [".wav"]), "Takes A/One.WAV")
})

test("refuse file and folder links, even inside the workspace", async t => {
  const { call, dir, file } = workspace(t)
  symlinkSync(file("sample.wav"), file("link.wav"))
  symlinkSync(dir, file("album"))
  for (const input of ["link.wav", "album/sample.wav"]) await assert.rejects(call("inspect", { file: input }), /INPUT_INVALID/)
  await assert.rejects(call("plan_sfx", { preset: "ui_click", output: "album/other.wav" }), /INPUT_INVALID/)
})

for (const s of scenarios) {
  test(`${s.commit} previews the real digest, refuses collisions and saves only the reviewed bytes`, async t => {
    const { call, file, dir } = workspace(t)
    const { output } = s.input
    const target = file(output)
    const plan = await call(s.plan, s.input)
    assert.equal(existsSync(target), false)
    const result = await call(s.commit, { planId: "test" }, plan)
    assert.deepEqual(result.output, plan.output)
    assert.equal(result.trust, "untrusted")
    assert.equal(digest(readFileSync(target)), (plan.payload as Data).digest)
    await assert.rejects(call(s.plan, s.input), /already exists/)
    await assert.rejects(call(s.commit, { planId: "test" }, plan), /already exists/)
    assert.deepEqual(readdirSync(dir).sort(), [output, "sample.wav"].sort())
  })
}

test("a stale source, mismatched action or different DSP output invalidates the plan", async t => {
  const { call, file } = workspace(t)
  const plan = await call("plan_sheet", { file: "sample.wav", output: "new.png" })
  await assert.rejects(call("mix", {}, plan), /PLAN_INVALID/)
  await assert.rejects(call("sheet", {}, { ...plan, payload: { ...plan.payload as Data, digest: "different" } }), /PLAN_INVALID/)
  writeFileSync(file("sample.wav"), pcm(96000))
  await assert.rejects(call("sheet", {}, plan), /PLAN_INVALID/)
  assert.ok(!existsSync(file("new.png")))
})

test("even a source change during the second render prevents publication", async t => {
  let alter = false
  const { call, file } = workspace(t, { ...fake, async run(args, cwd, signal) {
    const data = await fake.run(args, cwd, signal)
    if (alter) writeFileSync(file("sample.wav"), pcm(96000))
    return data
  } })
  const plan = await call("plan_sheet", { file: "sample.wav", output: "new.png" })
  alter = true
  await assert.rejects(call("sheet", {}, plan), /PLAN_INVALID/)
  assert.ok(!existsSync(file("new.png")))
})

test("two simultaneous saves cannot replace one another", async t => {
  const { call, file } = workspace(t)
  const plan = await call("plan_sfx", { preset: "ui_click", output: "one.wav" })
  const both = await Promise.allSettled([call("sfx", {}, plan), call("sfx", {}, plan)])
  assert.equal(both.filter(x => x.status === "fulfilled").length, 1)
  assert.deepEqual(readFileSync(file("one.wav")), pcm())
})

test("effect and instrument controls refuse unknown IDs and unsupported loops", async t => {
  const { call } = workspace(t)
  for (const preset of ["--list", "x/../a", "missing", "ui_click"]) {
    await assert.rejects(call("plan_sfx", { preset, loop: true, output: "test.wav" }), /INPUT_INVALID/)
  }
  const note = { midi: 60, atMs: 2, durationMs: 300 }
  for (const notes of [[note, note], [{ ...note, durationMs: 950 }]]) {
    await assert.rejects(call("plan_render", { instrument: "felt_grand", durationMs: 800, notes, output: "test.wav" }), /INPUT_INVALID/)
  }
})

test("explicit mix bounds, sample rates and fades are enforced", async t => {
  const { call, file } = workspace(t)
  writeFileSync(file("disc.wav"), pcm(44100, 2, 44100))
  for (const clip of [{ start: 25000 }, { length: 24001 }, { at: 1 }, { length: 100, fadeIn: 70, fadeOut: 40 }, { file: "disc.wav" }]) {
    await assert.rejects(call("plan_mix", { frames: 24000, clips: [{ file: "sample.wav", at: 0, ...clip }], output: "mix.wav" }), /INPUT_INVALID/)
  }
})

test("malformed reports and clipped renders cannot be published", async t => {
  for (const patch of [{ frames: -1 }, { true_peak_dbtp: 0.3 }, { clipped_samples: 8 }, { non_finite_samples: 2 }, { passed: true }]) {
    const { call, file } = workspace(t, { ...fake, async run(args, cwd, signal) {
      const data = await fake.run(args, cwd, signal)
      return args[0] === "inspect" ? { ...data, ...patch } : data
    } })
    await assert.rejects(call("plan_sfx", { preset: "ui_click", output: "bad.wav" }), /UNAVAILABLE|INPUT_INVALID/)
    assert.ok(!existsSync(file("bad.wav")))
  }
})

test("the bridge receives private names and the workspace stays clean after cancellation", async t => {
  let privateDir = ""
  const { call, h, dir, file } = workspace(t, { ...fake, async run(args, cwd, signal) {
    privateDir = cwd
    assert.ok(!args.join(" ").includes("private-name"))
    return fake.run(args, cwd, signal)
  } })
  mkdirSync(file("takes"))
  writeFileSync(file("takes/private-name.wav"), pcm())
  await call("inspect", { file: "takes/private-name.wav" })
  assert.ok(privateDir && privateDir !== dir && !existsSync(privateDir))
  await assert.rejects(run(h, "inspect", { file: "sample.wav" }, { signal: AbortSignal.abort() }), /cancelled/)
})

test("operator runtime and process limits", async t => {
  const { dir } = workspace(t)
  assert.throws(() => studio({ timeoutMs: 999 }), /INPUT_INVALID/)
  const runNode = (code: string, ms = 1000, signal = new AbortController().signal) => execute(process.execPath, ["-e", code], dir, {}, ms, signal)
  await assert.rejects(runNode("setInterval(()=>{},100)", 50), /UNAVAILABLE/)
  await assert.rejects(runNode("process.stdout.write('a'.repeat(2200000))"), /UNAVAILABLE/)
  await assert.rejects(runNode("", 1000, AbortSignal.abort()), /cancelled/)
  const tried = await runNode("process.stdout.write('done')")
  assert.equal(tried.stdout, "done")
})

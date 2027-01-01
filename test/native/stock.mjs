/** Test the packed entry in an isolated stock OpenCode server, including commit replay. */
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { setTimeout as delay } from "node:timers/promises"

const root = resolve(import.meta.dirname, "../..")
const tmp = mkdtempSync(join(tmpdir(), "bloodsound-stock-"))
const work = join(tmp, "work")
const location = { directory: work }
const runtime = process.env.BLOODSOUND_HOME
assert.ok(runtime)
const pkg = JSON.parse(readFileSync(join(root, "package.json")))
const version = JSON.parse(readFileSync(join(root, "node_modules/@opencode/server/package.json"))).version
assert.equal(version, pkg.capabilities.plugin.host.opencode)

async function exercise(client) {
  const { id: sessionID } = await client.session.create({ location, agent: "build" })
  let entry
  for (let i = 0; i < 100; i++) {
    entry = (await client.plugin.list({ location })).data.find(x => x.id === "bloodsound" || x.state.status === "failed")
    if (entry?.state.status === "failed" || entry?.state.status === "active") break
    await delay(100)
  }
  assert.equal(entry?.state.status, "active", entry?.state.error)
  assert.equal(entry.id, "bloodsound")
  const methods = new Set()
  const rpc = async (method, input = {}) => {
    const answer = (await client.rpc.call({ rpcID: "bloodsound", method, location, input: { sessionID, input } })).output
    assert.ok(answer && answer.type !== "failed", JSON.stringify(answer)?.slice(0, 320))
    methods.add(method)
    return answer
  }
  const status = await rpc("status")
  assert.equal(status.version, pkg.version)
  assert.equal(status.host.version, version)
  assert.equal(status.state, "ready", status.nextStep)
  const skill = (await client.skill.list({ location })).data.find(s => s.id === "bloodsound")
  assert.ok(skill?.content.includes("tools.bloodsound.plan_render"))
  async function save(name, args) {
    const path = join(work, args.output)
    const { planId, changes, payload, output } = await rpc(`plan_${name}`, args)
    assert.ok(planId && changes.length)
    assert.equal(payload, undefined)
    assert.equal(existsSync(path), false)
    const commit = await rpc(name, { planId })
    assert.equal(commit.trust, "untrusted")
    assert.deepEqual(commit.output, output)
    assert.equal(output.result.sha256, createHash("sha256").update(readFileSync(path)).digest("hex"))
    const first = statSync(path, { bigint: true })
    assert.deepEqual(await rpc(name, { planId }), commit)
    assert.equal(first.ctimeNs, statSync(path, { bigint: true }).ctimeNs)
  }
  const file = "bed.wav"
  await save("sfx", { preset: "wind_breeze", seconds: 1, loop: true, output: file })
  const source = readFileSync(join(work, file))
  await save("render", { instrument: "felt_grand", durationMs: 900, notes: [{ atMs: 30, durationMs: 350, midi: 60 }], output: "key.wav" })
  await save("mix", { frames: 96000, targetLufs: -18, clips: [{ file, at: 0, fadeOut: 240 }, { file: "key.wav", at: 24000 }], output: "mix.wav" })
  await save("clean", { file, preset: "narrator", output: "voice.wav" })
  await save("sheet", { file: "mix.wav", output: "report.png" })
  assert.equal((await rpc("catalog", { kind: "instruments" })).report.total, 113)
  assert.equal((await rpc("catalog", { kind: "sfx" })).report.total, 143)
  assert.equal((await rpc("inspect", { file, seamTolerance: 0.01 })).report.frames, 48000)
  const comparison = await rpc("compare", { reference: file, candidate: "mix.wav" })
  assert.equal(comparison.trust, "untrusted")
  assert.equal(comparison.report.delta.duration_ms, 1000)
  assert.deepEqual(readFileSync(join(work, file)), source)
  assert.deepEqual([...methods].sort(), Object.keys(pkg.capabilities.methods).sort())
  console.log(`OpenCode ${version}: ${methods.size} methods, five preview/save/replay flows, source unchanged`)
}

try {
  const [{ filename }] = JSON.parse(execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", tmp], { cwd: root }))
  execFileSync("tar", ["-xzf", join(tmp, filename), "-C", tmp])
  // Node's local-directory loader resolves the host API from the installed package's ancestors.
  // Expose only the host's public plugin module, leaving the unpacked files untouched.
  const scope = join(tmp, "node_modules/@opencode")
  mkdirSync(scope, { recursive: true })
  symlinkSync(join(root, "node_modules/@opencode/plugin"), join(scope, "plugin"), "dir")
  const dirs = { HOME: tmp, XDG_CONFIG_HOME: join(tmp, "config"), XDG_CACHE_HOME: join(tmp, "cache"), XDG_DATA_HOME: join(tmp, "data"),
    XDG_STATE_HOME: join(tmp, "state"), XDG_RUNTIME_DIR: join(tmp, "run"), TMPDIR: join(tmp, "tmp") }
  Object.assign(process.env, dirs)
  for (const dir of [...Object.values(dirs), work]) mkdirSync(dir, { recursive: true, mode: 0o700 })
  const plugins = [{ package: join(tmp, "package") }]
  const { make } = await import("@opencode/server/fetch")
  const { OpenCode } = await import("@opencode/client/promise")
  const { Effect, Logger } = await import("effect")
  const program = Effect.gen(function* () {
    const handler = yield* make({
      app: { version },
      config: { directory: dirs.XDG_CONFIG_HOME, project: false, claude: false, content: JSON.stringify({ plugins }) },
      database: { path: join(tmp, "check.db") }, models: { fetch: false }, fs: { filewatcher: false },
    })
    const client = OpenCode.make({ baseUrl: "http://opencode.test", fetch: (x, y) => handler(x instanceof Request ? x : new Request(x, y)) })
    yield* Effect.promise(() => exercise(client))
  })
  await Effect.runPromise(program.pipe(Effect.scoped, Effect.provide(Logger.layer([Logger.make(() => {})]))))
} finally {
  rmSync(tmp, { recursive: true, force: true })
}

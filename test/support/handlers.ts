import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { crc32, deflateSync } from "node:zlib"
import type { Bus, BusEmitResult } from "@we-the-rebel-alliance/plugin-contract/bus"
import { createHostExecution, openExecutionJournal } from "@we-the-rebel-alliance/plugin-contract/execution"
import { createHostRegistration, type HostRegistration, type MethodCall } from "@we-the-rebel-alliance/plugin-contract/register"
import { handlersFor } from "../../src/handlers/index.ts"
import { wave } from "../../src/provider/media.ts"
import type { Studio } from "../../src/provider/runner.ts"

export const scenarios = [
  { id: "bloodsound.sfx", plan: "plan_sfx", commit: "sfx", input: { preset: "ui_click", output: "click.wav" } },
  { id: "bloodsound.render", plan: "plan_render", commit: "render", input: { instrument: "felt_grand", durationMs: 500, notes: [{ atMs: 5, durationMs: 100, midi: 60 }], output: "key.wav" } },
  { id: "bloodsound.mix", plan: "plan_mix", commit: "mix", input: { frames: 48000, clips: [{ file: "sample.wav", at: 0 }], output: "mix.wav" } },
  { id: "bloodsound.clean", plan: "plan_clean", commit: "clean", input: { file: "sample.wav", preset: "narrator", output: "clean.wav" } },
  { id: "bloodsound.sheet", plan: "plan_sheet", commit: "sheet", input: { file: "sample.wav", output: "report.png" } },
]

export function pcm(frames = 24000, channels = 2, rate = 48000, bits = 24) {
  const step = channels * bits / 8
  const b = Buffer.alloc(44 + frames * step)
  b.write("RIFF")
  b.writeUInt32LE(b.length - 8, 4)
  b.write("WAVEfmt ", 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(channels, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * step, 28)
  b.writeUInt16LE(step, 32)
  b.writeUInt16LE(bits, 34)
  b.write("data", 36)
  b.writeUInt32LE(b.length - 44, 40)
  return b
}

function chunk(name: string, data: Buffer) {
  const b = Buffer.alloc(12 + data.length)
  b.writeUInt32BE(data.length, 0)
  b.write(name, 4)
  data.copy(b, 8)
  b.writeUInt32BE(crc32(b.subarray(4, -4)), b.length - 4)
  return b
}
export const png = Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", Buffer.from("000005a0000003840802000000", "hex")),
  chunk("IDAT", deflateSync(Buffer.alloc(900 * (1440 * 3 + 1)))), chunk("IEND", Buffer.alloc(0))])
export function createTempWorkspace(prefix = "bloodsound-test-") {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  writeFileSync(join(dir, "sample.wav"), pcm())
  return { dir, workspace: dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

export const fake: Studio = {
  async ready() {},
  async run(args, cwd) {
    const [cmd, value = ""] = args
    if (cmd === "instruments") return { entries: [{ id: "felt_grand", family: "Pianos", label: "Felt Grand" }] }
    if (cmd === "sfx" && value === "--list") return { entries: [{ id: "ui_click", category: "tactile", loopable: false }] }
    if (cmd === "inspect" || cmd === "sheet") {
      const { frames, rate } = wave(readFileSync(join(cwd, value)))
      if (cmd === "sheet") writeFileSync(join(cwd, "out.png"), png)
      return { frames, sample_rate: rate, true_peak_dbtp: -120, integrated_lufs: -120, clipped_samples: 0, non_finite_samples: 0, passed: false, failed_checks: ["integrated_lufs"] }
    }
    const n = cmd === "mix" ? Number(value) : cmd === "render" ? Number(args[2]) * 48 : 24000
    writeFileSync(join(cwd, "out.wav"), pcm(n, cmd === "clean" ? 1 : 2))
    return { ok: true }
  },
}

export function runtimeFor(workspace: string) {
  return { handlers: handlersFor(workspace, fake, "2.6.7") }
}

/** A trusted-loader registrar with a disposable host execution capability, for tests only. */
export function createHostRegistrar(): {
  readonly register: HostRegistration["register"]
  readonly cleanup: () => void
} {
  const dir = mkdtempSync(join(tmpdir(), "bloodsound-plugin-host-"))
  const journal = openExecutionJournal({ path: join(dir, "execution.sqlite") })
  const execution = createHostExecution({
    journal,
    authorize(request) {
      return {
        operationId: `op:test-host:${request.method}:${request.planId ?? "call"}`,
        package: request.package,
        principal: { actor: { kind: "person", id: "person:test" } },
        credential: `credential:${request.account}`,
        policyVersion: "policy:test:1",
        authority: { access: "all", grantRev: 1 },
        authorityExpiresAt: 4_102_444_800_000,
        targets: { account: request.account, resource: request.action ?? "plugin" },
      }
    },
  })
  const registrar = createHostRegistration({
    execution,
    authenticateInvocation(request) {
      return {
        sessionID: request.claimedSessionID,
        agent: "build",
        consumer: request.claimedConsumer ?? "build",
        messageID: "msg_rpc",
      }
    },
  })
  return {
    register: registrar.register,
    cleanup() {
      journal.close()
      rmSync(dir, { recursive: true, force: true })
    },
  }
}

/** Point telemetry at a disposable data root so tests never touch an active host's plugin store. */
export function isolateTelemetry(): () => void {
  const dir = mkdtempSync(join(tmpdir(), "bloodsound-plugin-telemetry-"))
  const previous = process.env.XDG_DATA_HOME
  process.env.XDG_DATA_HOME = dir
  return () => {
    if (previous === undefined) delete process.env.XDG_DATA_HOME
    else process.env.XDG_DATA_HOME = previous
    rmSync(dir, { recursive: true, force: true })
  }
}

export function recordingBus(): { readonly bus: Bus; readonly emitted: Array<{ readonly event: string; readonly data: unknown }> } {
  const emitted: Array<{ readonly event: string; readonly data: unknown }> = []
  const bus: Bus = {
    name: "bloodsound",
    async emit(event, data): Promise<BusEmitResult> {
      emitted.push({ event, data })
      return { ok: true }
    },
  }
  return { bus, emitted }
}

export function callFor(options: { readonly bus?: Bus; readonly plan?: unknown; readonly signal?: AbortSignal } = {}): MethodCall {
  return {
    sessionID: "ses_test",
    agent: "build",
    messageID: "msg_test",
    id: "call_test",
    signal: options.signal ?? new AbortController().signal,
    progress: async () => undefined,
    account: "default",
    bus: options.bus ?? recordingBus().bus,
    unguardedAgents: async () => ({ ok: true, agents: [] }),
    door: "codemode",
    traceparent: "00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
    ...(options.plan === undefined ? {} : { plan: options.plan }),
  }
}

export function run(
  handlers: ReturnType<typeof handlersFor>,
  method: string,
  input: Readonly<Record<string, unknown>>,
  options: { readonly bus?: Bus; readonly plan?: unknown; readonly signal?: AbortSignal } = {},
): Promise<unknown> {
  const handler = handlers[method]
  if (handler === undefined) throw new Error(`missing handler ${method}`)
  return handler.run(input, callFor(options))
}

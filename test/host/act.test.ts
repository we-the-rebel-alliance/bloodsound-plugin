import assert from "node:assert/strict"
import { generateKeyPairSync } from "node:crypto"
import { existsSync } from "node:fs"
import { test } from "node:test"
import { fileURLToPath } from "node:url"
import type { AgentLike, PermissionRule } from "@we-the-rebel-alliance/plugin-contract/access"
import { act, type ActHost } from "@we-the-rebel-alliance/plugin-contract/act"
import { signGrant } from "@we-the-rebel-alliance/plugin-contract/grant"
import { readInstalledManifest } from "@we-the-rebel-alliance/plugin-contract/manifest"
import type { RegisterContext } from "@we-the-rebel-alliance/plugin-contract/register"
import { grantWiring } from "../../src/grants.ts"
import { manifest, packageName, version } from "../../src/manifest.ts"

import { createHostRegistrar, createTempWorkspace, isolateTelemetry, runtimeFor, scenarios } from "../support/handlers.ts"

const CONSUMER = "consumer:test"
const NOW = 1_800_000_000
const read = readInstalledManifest(fileURLToPath(new URL("../..", import.meta.url)), { version })
if (!read.ok) throw new Error(read.problems.join("; "))
const installed = read.value

function createDoors(access: "all" | "ask-changes" | "read-only" = "all") {
  const agents: { id: string; permissions: PermissionRule[] }[] = [{ id: "build", permissions: [] }]
  const storage = new Map<string, unknown>()
  const asked: string[] = []
  /** How the host answers each permission ask: `allow` by default, `deny` for the negative gating cases. */
  let answers: "allow" | "deny" = "allow"
  let rpcMethods: Record<string, (raw: unknown, call: unknown) => Promise<unknown>> = {}

  const context = {
    options: { access },
    storage: {
      async get(key: string) {
        return storage.get(key)
      },
      async set(key: string, value: unknown) {
        storage.set(key, value)
      },
    },
    agent: {
      async list() {
        return { data: agents as readonly AgentLike[] }
      },
      async get({ agentID }: { readonly agentID: string }) {
        return { data: { permissions: agents.find((a) => a.id === agentID)?.permissions ?? [] } }
      },
      async transform(cb: (editor: { list(): typeof agents; update(id: string, fn: (a: { permissions: PermissionRule[] }) => void): void }) => void) {
        cb({
          list: () => agents,
          update(id, fn) {
            const found = agents.find((a) => a.id === id)
            if (found !== undefined) fn(found)
          },
        })
        return { dispose: async () => undefined }
      },
    },
    tool: {
      async transform(cb: (editor: { namespace(v: unknown): void; add(t: unknown): void; list(): readonly unknown[] }) => void) {
        cb({ namespace: () => undefined, add: () => undefined, list: () => [] })
        return { dispose: async () => undefined }
      },
    },
    session: {
      async get() {
        return { agent: "build", permissions: [{ action: "*", resource: "*", effect: "allow" as const }] }
      },
    },
    permission: {
      async assert(input: { readonly action: string; readonly resources: readonly string[] }) {
        // The host gate names the action and the resources the method declares.
        asked.push(input.action)
        if (answers === "deny") {
          // The host reports a refusal the way OpenCode does: a code and a next step, which `register` maps to the
          // contract's own PERMISSION_DENIED refusal.
          throw Object.assign(new Error(`PERMISSION_DENIED: the person declined ${input.action}. Next step: ask the person again.`), {
            data: { code: "PERMISSION_DENIED", next: "Ask the person to allow it again." },
          })
        }
      },
      async hook() {
        return { dispose: async () => undefined }
      },
    },
    rpc: {
      async register(_def: unknown, methods: Record<string, (raw: unknown, call: unknown) => Promise<unknown>>) {
        rpcMethods = methods
        return { events: { emit: async () => undefined }, dispose: async () => undefined }
      },
    },
  } as unknown as RegisterContext

  const call = (sessionID: string, method: string, input: unknown, extra?: { readonly grant?: string; readonly consumer?: string }) => {
    const fn = rpcMethods[method]
    if (fn === undefined) throw new Error(`missing RPC method ${method}`)
    return fn(
      { sessionID, input, ...(extra ?? {}) },
      { signal: new AbortController().signal, error: (type: string, message: string, data: unknown) => Object.assign(new Error(message), { type, data }) },
    )
  }

  return {
    context,
    agents,
    asked,
    call,
    deny() {
      answers = "deny"
    },
    allow() {
      answers = "allow"
    },
  }
}

/** The host `act` talks to, over one `createDoors` result. */
function actHostFor(doors: ReturnType<typeof createDoors>): ActHost {
  let n = 0
  return {
    openSession: async () => ({ sessionID: `ses_${n++}`, close: async () => undefined }),
    status: async () => ({ accounts: [] }),
    call: async (req) => {
      const answer = await doors.call(req.sessionID, req.method, req.input, {
        consumer: req.consumer ?? CONSUMER,
        ...(req.grant === undefined ? {} : { grant: req.grant }),
      })
      if (answer instanceof Error) throw answer
      return answer
    },
  }
}

/** A grant key pair published on `globalThis` as a host publishes it. */
function publishKey() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519")
  return {
    privateKey,
    keyScope: {
      [Symbol.for("metal.action-key")]: { kid: "host_2026_12", publicKey: publicKey.export({ type: "spki", format: "pem" }).toString() },
    } as Record<PropertyKey, unknown>,
  }
}

test("all five bloodsound actions preview and commit end-to-end through register and act with Ed25519 grants", async () => {
  const ws = createTempWorkspace()
  const restoreTelemetry = isolateTelemetry()
  const hostReg = createHostRegistrar()
  try {
    const { privateKey, keyScope } = publishKey()
    const d = createDoors("all")
    const { handlers } = runtimeFor(ws.workspace)
    const wiring = grantWiring(d.context as never, packageName, keyScope, { now: () => NOW })
    assert.ok(wiring !== undefined)
    const reg = await hostReg.register(d.context, manifest, handlers, { grant: wiring, telemetry: { version } })
    try {
      const host = actHostFor(d)

      let jti = 0
      for (const s of scenarios) {
        const grant = { consumer: CONSUMER, action: s.id, account: "default", manifestHash: installed.hash }
        const preview = await act(host, { installed, action: s.id, grant, consumer: CONSUMER, phase: "preview", input: s.input })
        assert.equal(preview.ok, true, preview.ok ? "" : preview.failure.message)
        if (!preview.ok || preview.phase !== "preview") return
        assert.equal(preview.preview.method, s.commit)

        jti += 1
        const grantToken = signGrant({
          key: privateKey,
          kid: "host_2026_12",
          audience: packageName,
          account: "default",
          consumer: CONSUMER,
          capability: `bloodsound.${s.commit}`,
          act: s.id,
          input: { planId: preview.preview.planId },
          manifest: installed.hash,
          iat: NOW - 5,
          exp: NOW + 55,
          jti: `jti_${s.commit}_${jti}`,
          cfm: true,
        })
        const commit = await act(host, {
          installed,
          action: s.id,
          grant,
          consumer: CONSUMER,
          phase: "commit",
          planId: preview.preview.planId,
          grantToken,
        })
        assert.equal(commit.ok, true, commit.ok ? "" : commit.failure.message)
        if (commit.ok && commit.phase === "commit") {
          assert.equal(commit.result.trust, "untrusted")
        }
      }
    } finally {
      await reg.dispose()
    }
  } finally {
    hostReg.cleanup()
    restoreTelemetry()
    ws.cleanup()
  }
})

test("a commit without a grant token asks, a mis-signed grant is refused and a replayed grant is refused", async () => {
  const ws = createTempWorkspace()
  const restoreTelemetry = isolateTelemetry()
  const hostReg = createHostRegistrar()
  try {
    const { privateKey, keyScope } = publishKey()
    const d = createDoors("all")
    const reg = await hostReg.register(d.context, manifest, runtimeFor(ws.workspace).handlers, {
      grant: grantWiring(d.context as never, packageName, keyScope, { now: () => NOW }),
      telemetry: { version },
    })
    try {
      const host = actHostFor(d)
      const grant = { consumer: CONSUMER, action: "bloodsound.sheet", account: "default", manifestHash: installed.hash }
      const preview = await act(host, {
        installed,
        action: "bloodsound.sheet",
        grant,
        consumer: CONSUMER,
        phase: "preview",
        input: { file: "sample.wav", output: "s.png" },
      })
      assert.equal(preview.ok, true)
      if (!preview.ok || preview.phase !== "preview") return

      // No token at all on stock OpenCode: the commit runs through the fenced session permission gate.
      const without = await act(host, {
        installed,
        action: "bloodsound.sheet",
        grant,
        consumer: CONSUMER,
        phase: "commit",
        planId: preview.preview.planId,
      })
      assert.equal(without.ok, true, without.ok ? "" : without.failure.message)
      assert.ok(d.asked.includes("bloodsound.sheet"), "the commit asked the person in its fenced session")

      // A fresh preview, then a token signed for another capability: the commit must not run.
      const again = await act(host, {
        installed,
        action: "bloodsound.sheet",
        grant,
        consumer: CONSUMER,
        phase: "preview",
        input: { file: "sample.wav", output: "s2.png" },
      })
      assert.equal(again.ok, true)
      if (!again.ok || again.phase !== "preview") return
      const wrong = signGrant({
        key: privateKey,
        kid: "host_2026_12",
        audience: packageName,
        account: "default",
        consumer: CONSUMER,
        capability: "bloodsound.sfx",
        act: "bloodsound.sheet",
        input: { planId: again.preview.planId },
        manifest: installed.hash,
        iat: NOW - 5,
        exp: NOW + 55,
        jti: "jti_wrong_capability",
        cfm: true,
      })
      // A token for another capability reaches the plugin and is refused there: an invalid grant, no write.
      const misSigned = (await d.call("ses_missigned", "sheet", { planId: again.preview.planId }, { grant: wrong, consumer: CONSUMER })) as {
        type?: string
        data?: { code?: string }
      }
      assert.equal(misSigned.type, "failed")
      assert.equal(misSigned.data?.code, "GRANT_INVALID")
      assert.equal(existsSync(`${ws.dir}/s2.png`), false)

      // The same token twice: the second use is refused as replayed.
      const token = signGrant({
        key: privateKey,
        kid: "host_2026_12",
        audience: packageName,
        account: "default",
        consumer: CONSUMER,
        capability: "bloodsound.sheet",
        act: "bloodsound.sheet",
        input: { planId: again.preview.planId },
        manifest: installed.hash,
        iat: NOW - 5,
        exp: NOW + 55,
        jti: "jti_replayed_export",
        cfm: true,
      })
      const first = await act(host, {
        installed,
        action: "bloodsound.sheet",
        grant,
        consumer: CONSUMER,
        phase: "commit",
        planId: again.preview.planId,
        grantToken: token,
      })
      assert.equal(first.ok, true)
      // A fresh plan, and the token already spent once: the second use cannot run.
      const third = await act(host, {
        installed,
        action: "bloodsound.sheet",
        grant,
        consumer: CONSUMER,
        phase: "preview",
        input: { file: "sample.wav", output: "s3.png" },
      })
      assert.equal(third.ok, true)
      if (!third.ok || third.phase !== "preview") return
      const replay = signGrant({
        key: privateKey,
        kid: "host_2026_12",
        audience: packageName,
        account: "default",
        consumer: CONSUMER,
        capability: "bloodsound.sheet",
        act: "bloodsound.sheet",
        input: { planId: third.preview.planId },
        manifest: installed.hash,
        iat: NOW - 5,
        exp: NOW + 55,
        jti: "jti_replayed_export",
        cfm: true,
      })
      // The same `jti` again is a replay, and the plugin answers the contract's grant failure.
      const second = (await d.call("ses_replay", "sheet", { planId: third.preview.planId }, { grant: replay, consumer: CONSUMER })) as {
        type?: string
        data?: { code?: string }
      }
      assert.equal(second.type, "failed")
      assert.equal(second.data?.code, "GRANT_INVALID")
      // Nothing was written for the replayed commit.
      assert.equal(existsSync(`${ws.dir}/s3.png`), false)
    } finally {
      await reg.dispose()
    }
  } finally {
    hostReg.cleanup()
    restoreTelemetry()
    ws.cleanup()
  }
})

test("under ask-changes every write asks, and a denied ask refuses the call", async () => {
  const ws = createTempWorkspace()
  const restoreTelemetry = isolateTelemetry()
  const hostReg = createHostRegistrar()
  try {
    const d = createDoors("ask-changes")
    const reg = await hostReg.register(d.context, manifest, runtimeFor(ws.workspace).handlers, { telemetry: { version } })
    try {
      const rules = d.agents[0]?.permissions ?? []
      // The generated rules are what gate a tool call: every write asks, every read runs.
      for (const method of ["sfx", "render", "mix", "clean", "sheet"]) {
        assert.ok(rules.some((rule) => rule.action === `bloodsound.${method}` && rule.effect === "ask"), `${method} must ask under ask-changes`)
      }
      assert.ok(rules.some((rule) => rule.action === "bloodsound.sfx" && rule.effect === "ask"))
      assert.ok(rules.some((rule) => rule.action === "bloodsound.catalog" && rule.effect === "allow"))
      assert.ok(rules.some((rule) => rule.action === "bloodsound.inspect" && rule.effect === "allow"))

      // With the ask answered, the preview runs and names the write it would make.
      const preview = (await d.call("ses_ask", "plan_sheet", { file: "sample.wav", output: "s.png" })) as {
        output: { operation: string }
        planId: string
      }
      assert.equal(preview.output.operation, "sheet")
      // The read preview is gated as a read, and the write it previews is announced as asking.
      assert.ok(d.asked.includes("bloodsound.plan_sheet"), `asked: ${d.asked.join(", ")}`)
      assert.ok(d.asked.includes("bloodsound.sheet") === false, "a preview must not ask for the write it previews")

      // With the ask denied, the same call is refused with the contract's code and writes nothing.
      d.deny()
      // The commit names the plan the preview answered, so the refusal it gets is the permission one, not a plan one.
      const denied = (await d.call("ses_denied", "sheet", { planId: preview.planId })) as { type?: string; data?: { code?: string } }
      assert.equal(denied.type, "failed")
      assert.equal(denied.data?.code, "PERMISSION_DENIED", JSON.stringify(denied))
      assert.ok(d.asked.includes("bloodsound.sheet"))
      d.allow()
    } finally {
      await reg.dispose()
    }
  } finally {
    hostReg.cleanup()
    restoreTelemetry()
    ws.cleanup()
  }
})

test("generated permission rules allow every method at all and deny mutating methods at read-only", async () => {
  const ws = createTempWorkspace()
  const restoreTelemetry = isolateTelemetry()
  const hostReg = createHostRegistrar()
  try {
    const allDoors = createDoors("all")
    const regAll = await hostReg.register(allDoors.context, manifest, runtimeFor(ws.workspace).handlers, { telemetry: { version } })
    try {
      const rules = allDoors.agents[0]?.permissions ?? []
      // Allow-by-default: every non-denied method runs under `all`, including render and sheet.
      for (const method of Object.keys(manifest.methods)) {
        assert.ok(rules.some((r) => r.action === `bloodsound.${method}` && r.effect === "allow"), `${method} must run under all`)
      }
    } finally {
      await regAll.dispose()
    }

    const roDoors = createDoors("read-only")
    const regRo = await hostReg.register(roDoors.context, manifest, runtimeFor(ws.workspace).handlers, { telemetry: { version } })
    try {
      const rules = roDoors.agents[0]?.permissions ?? []
      for (const method of ["sfx", "render", "mix", "clean", "sheet"]) {
        assert.ok(rules.some((r) => r.action === `bloodsound.${method}` && r.effect === "deny"), `${method} must be denied under read-only`)
      }
      assert.ok(rules.some((r) => r.action === "bloodsound.inspect" && r.effect === "allow"))
    } finally {
      await regRo.dispose()
    }
  } finally {
    hostReg.cleanup()
    restoreTelemetry()
    ws.cleanup()
  }
})

import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { lstatSync, readFileSync, realpathSync } from "node:fs"
import { homedir } from "node:os"
import { isAbsolute, join } from "node:path"
import { RegisterError, refusal } from "@we-the-rebel-alliance/plugin-contract/register"

export type Data = Record<string, unknown>
export interface Studio {
  ready(signal: AbortSignal): Promise<void>
  run(args: string[], cwd: string, signal: AbortSignal): Promise<Data>
}

export function invalid(message: string, next = "Check the workspace paths, audio formats and sample bounds."): never {
  throw new RegisterError(refusal("INPUT_INVALID", message, next))
}

export function unavailable(message: string, next = "Install the Linux x64 Blood Sound 0.2.0 bridge with scripts/install-linux.py and run status."): never {
  throw new RegisterError(refusal("UNAVAILABLE", message, next))
}

// Trust the operator's private, source-verified installation. Never take a
// binary, a digest or a search path from an RPC argument or project config.
function installed() {
  if (process.platform !== "linux" || process.arch !== "x64") unavailable("This release requires Linux x64.")
  const root = process.env.BLOODSOUND_HOME ?? join(homedir(), ".local/share/opencode/runtimes/bloodsound/0.2.0-1")
  const binary = join(root, "bloodsound")
  const checksum = join(root, "sha256")
  try {
    if (!isAbsolute(root) || realpathSync(root) !== root) throw new Error()
    for (const path of [root, binary, checksum]) {
      const st = lstatSync(path)
      if (st.uid !== process.getuid?.() || (st.mode & 0o077) !== 0 || (path === root ? !st.isDirectory() : !st.isFile())) throw new Error()
      if (path === checksum && st.size !== 65) throw new Error()
      if (path === binary && (!(st.mode & 0o100) || st.size > 64 * 1024 ** 2)) throw new Error()
    }
    const hash = createHash("sha256").update(readFileSync(binary)).digest("hex")
    if (`${hash}\n` !== readFileSync(checksum, "utf8")) throw new Error()
  } catch {
    unavailable("The private Blood Sound runtime is missing, has unsafe permissions or fails its installation checksum.")
  }
  return binary
}

/** Use a private working directory. No shell, inherited credentials, project scripts or caller-supplied flags. */
export function execute(file: string, args: string[], cwd: string, env: NodeJS.ProcessEnv, timeout: number, signal: AbortSignal) {
  return new Promise<{ stdout: string; code: number | null }>((ok, fail) => {
    if (signal.aborted) return fail(new RegisterError(refusal("UNAVAILABLE", "The operation was cancelled", "Run it again when ready.")))
    const child = spawn(file, args, { cwd, env, stdio: ["ignore", "pipe", "pipe"], detached: true })
    const chunks: Buffer[] = []
    let bytes = 0
    let stopped = false
    const stop = () => {
      if (stopped) return
      stopped = true
      if (child.pid) {
        try { process.kill(-child.pid, "SIGKILL") } catch { child.kill("SIGKILL") }
      }
    }
    const timer = setTimeout(stop, timeout)
    signal.addEventListener("abort", stop, { once: true })
    function collect(data: Buffer, keep: boolean) {
      bytes += data.length
      if (bytes > 2 * 1024 ** 2) stop()
      else if (keep) chunks.push(data)
    }
    child.stdout.on("data", chunk => collect(chunk, true))
    child.stderr.on("data", chunk => collect(chunk, false))
    child.on("error", stop)
    child.once("close", code => {
      clearTimeout(timer)
      signal.removeEventListener("abort", stop)
      if (stopped || code === null) {
        fail(new RegisterError(refusal("UNAVAILABLE", "The local process stopped or exceeded its time or output limit", "Check status and try a shorter range.")))
      } else ok({ stdout: Buffer.concat(chunks).toString("utf8"), code })
    })
  })
}

export function studio(options: Data): Studio {
  const configured = options.timeoutMs ?? 120000
  if (typeof configured !== "number" || !Number.isInteger(configured) || configured < 1000 || configured > 600000) invalid("Use timeoutMs from 1000 to 600000.")
  const timeout = configured
  async function run(args: string[], cwd: string, signal: AbortSignal): Promise<Data> {
    const { stdout, code } = await execute(installed(), args, cwd, { LANG: "C", HOME: cwd, TMPDIR: cwd }, timeout, signal)
    if (code !== 0) invalid("Blood Sound rejected this request.", "Check the preset, levels, source format and clip lengths. Try a shorter input.")
    try {
      const answer = JSON.parse(stdout)
      if (Array.isArray(answer) && (args[0] === "instruments" || args[1] === "--list")) return { entries: answer }
      if (answer && typeof answer === "object" && !Array.isArray(answer)) return answer
    } catch { /* Do not expose native diagnostics or paths. */ }
    unavailable("The local bridge returned an invalid answer.")
  }
  return {
    async ready(signal) {
      const info = await run(["version"], "/", signal)
      if (info.engine !== "0.2.0" || info.bridge !== 1) unavailable("Unexpected Blood Sound bridge version.")
    },
    run,
  }
}

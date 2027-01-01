import { Plugin } from "@opencode/plugin"
import { assertHost, register, type HostRegistration } from "@we-the-rebel-alliance/plugin-contract/register"
import { grantWiring } from "./grants.ts"
import { handlersFor } from "./handlers/index.ts"
import { manifest, packageName, version } from "./manifest.ts"
import { studio } from "./provider/runner.ts"
import { readSkills, registerSkills } from "./skills.ts"

export default Plugin.define({
  id: manifest.plugin.name,
  async setup(context, hostRegister?: HostRegistration["register"]) {
    assertHost(context, manifest)
    const skills = readSkills()
    const handlers = handlersFor(context.location.directory, studio(context.options ?? {}), context.app.version)
    const grant = grantWiring(context, packageName)
    const registration = await (hostRegister ?? register)(context, manifest, handlers, {
      ...(grant ? { grant } : {}), telemetry: { version },
    })
    try {
      const guide = await registerSkills(context, skills)
      return async () => {
        await guide.dispose()
        await registration.dispose()
      }
    } catch (error) {
      await registration.dispose()
      throw error
    }
  },
})

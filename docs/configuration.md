# Configuration

Add a plugin entry or use the [installer](getting-started/installation.md). Keep any other entries in the list. The runtime location comes from the operator’s environment or private home directory. There is no project option for an executable. See [access](reference/access.md).

```json
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": [
    {
      "package": "github:we-the-rebel-alliance/bloodsound-plugin#v0.0.1",
      "options": { "access": "ask-changes" }
    }
  ]
}
```

<!-- generated:configuration -->
| Option | Type | Default | Description |
|---|---|---|---|
| `access` | `all` \| `ask-changes` \| `read-only` | `"all"` | How much the plugin methods may do: under all every non-denied method runs under your rules, ask-changes asks before changes, and read-only allows reads only. |
| `allowUntestedHost` | boolean | `false` | Accepted and has no effect. The plugin starts on other OpenCode versions, and status reports them as untested. |
| `timeoutMs` | integer | `120000` | Time limit in milliseconds for each local child process. |
<!-- /generated:configuration -->

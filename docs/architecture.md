# Architecture

`src/index.ts` checks the OpenCode host and registers the manifest, permission rules, grant support and skill. The contract handles plan storage, approval and replay. `src/handlers/` maps the methods to `src/provider/audio.ts`. `src/workspace.ts` stages private copies, hashes them and publishes fresh files. `src/provider/media.ts` checks WAV structure and PNG chunk checksums.

`src/provider/runner.ts` checks the owner, modes and local installation checksum before spawning the compiled Blood entry with bounded arguments. Cancellation stops the process group. Only generated names enter the native command. The engine measures the encoded WAV, so the preview describes what the user will receive. When rendering or measurement fails, no output is published.

[Native assets](reference/native-assets.md) describes the source selection. [Security](security.md) describes the trust boundary.

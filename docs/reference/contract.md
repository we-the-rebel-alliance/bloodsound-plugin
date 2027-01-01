# Contract

- **For:** rendering sound effects and explicit instrument notes, mixing local WAV clips, repairing speech and measuring audio.
- **Not for:** recording, playback, transcription, hosted voice generation, arbitrary Blood programs, operating a DAW or editing video.
- **Publishes:** a GitHub Release with a plugin tarball, `conformance.json` and `SHA256SUMS`. The package contains the server bundle, manifest, skill, presentation and artwork.
- **Consumes:** `plugin-contract` v0.8.4 and a separately built Linux x64 bridge to Blood Sound 0.2.0, using Blood 0.0.29.
- **Run by:** OpenCode, targeting `2.6.7`. The manifest keeps `tested` empty pending full stock binary proof. The plugin checks host APIs at startup.

The wire version is 2. Four reads cover status, catalogue lookup, inspection and comparison. Five local actions each have a separate preview and commit. A preview returns a `planId`, cost, changes and output details. Commit only the matching ID in the same session. Receipts include actual byte count, SHA-256, settings and measurements. Media responses carry `trust: "untrusted"`. No events or sign-in are required.

See [the manifest tables](../capabilities.md) and [file limits](access.md).

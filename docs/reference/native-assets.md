# Native assets

[Blood Sound 0.2.0](https://github.com/anomalyco/blood-sound/tree/930dbf1542c5fe4393a8729065f6dc88f4e59bcc) uses [Blood 0.0.29](https://github.com/anomalyco/blood/releases/tag/v0.0.29). The Linux x64 installer verifies the release commit, a SHA-256 over 696 selected files, and the compiler archive SHA-256 before building. It uses a generic CPU target. The two version pins come from the tagged workspace. Main may require a newer compiler.

The build includes the sound library, WAV and verification packages, stage I/O, the upstream effect and speech handlers, and a narrow entry in `native/bridge.blood`. It omits demos, charts and the interactive studio. One inline drum test depends on an omitted demo and is removed from the temporary build tree. No engine function is patched. The bridge adds explicit note and mix arguments and dispatches to the library. It has no command for running project scripts.

The plugin package contains no native binaries. The separate install keeps upstream MIT licences and third-party notices, including [audio data provenance](https://github.com/anomalyco/blood-sound/blob/v0.2.0/THIRD-PARTY-NOTICES.md). There are no automated updates. Each local build records its own binary checksum. This detects drift after installation. It is not a vendor signature or a promise of byte identity across toolchains.

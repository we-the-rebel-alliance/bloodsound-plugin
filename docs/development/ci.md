# Continuous integration

Pull requests and pushes to `master` run static checks, type checking, bundle comparison, tests, package checks, manifest checks and generated documentation checks. The required `native` job installs Clang in a pinned Ubuntu 24.04 container, builds the bridge and tests the actual package in an isolated OpenCode server. A separate install job uses the target OpenCode CLI to install the pushed commit and check assets.

The generic conformance workspace has neither a managed runtime nor a source WAV. It can mark the five confirmation and five replay probes unproven. The native and host tests exercise the actions, access levels and replays separately. Check both sets of results.

Strict MkDocs, repository standards, workflow lint and brand checks run alongside the package checks. The aggregate `ci` job requires every job to pass. The [release procedure](release.md) starts only from a green commit.

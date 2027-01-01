# Contributing

Read [AGENTS.md](AGENTS.md), the [contract](docs/reference/contract.md) and [security notes](docs/security.md). Use a branch from `master`. Include a test for every new command and verify the bridge built from the tagged engine.

```sh
npm ci --ignore-scripts
npm run fixtures
npm run docs
npm run bundle
npm run check
BLOODSOUND_HOME="$HOME/.local/share/opencode/runtimes/bloodsound/0.2.0-1" npm run test:native
```

Use Node 24. Install the [runtime](docs/getting-started/installation.md) before native tests. Build the site with `mkdocs build --strict` after installing `docs/requirements.txt` in a virtual environment. Commit the bundle and generated docs. Open a pull request, pass `ci` and follow the [release procedure](docs/development/release.md).

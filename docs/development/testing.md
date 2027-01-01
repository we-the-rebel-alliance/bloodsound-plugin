# Testing

Use Node 24. From a clean checkout:

```sh
npm ci --ignore-scripts
npm run check
python3 scripts/install-linux.py
BLOODSOUND_HOME="$HOME/.local/share/opencode/runtimes/bloodsound/0.2.0-1" npm run test:native
```

Skip the install step if the matching runtime is already present. The native suite renders every effect and an isolated note on every playable instrument. It verifies sample placement, levels, loop seams, mono repair, image integrity and preview hashes. The packed host suite exercises all fourteen methods and replays all five actions. No test needs an audio device.

Run `npm run fixtures`, `npm run docs` and `npm run bundle` after changes to the manifest or generated assets. Fixtures use a simulated provider. See [CI](ci.md) for the separate real engine checks.

## Suites

- `test/conformance/fixture.test.ts`
- `test/host/act.test.ts`
- `test/host/host.test.ts`
- `test/host/skills.test.ts`
- `test/unit/docs-drift.test.ts`
- `test/unit/audio.test.ts`
- `test/unit/grants.test.ts`
- `test/unit/lockfile.test.ts`
- `test/unit/notice.test.ts`
- `test/unit/presentation.test.ts`
- `test/unit/skills.test.ts`
- `test/native/audio.ts`
- `test/native/stock.mjs`

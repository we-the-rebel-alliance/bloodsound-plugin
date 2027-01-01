# Blood Sound plugin

Read [the contract](docs/reference/contract.md) and [security](docs/security.md) first. Use Node 24 and `npm ci --ignore-scripts`. The default branch is `master`.

## Changes

- Declare operations and action schemas in `package.json`. Bind each through `src/handlers/` and `register`. Preserve `all`, `ask-changes`, `read-only` and explicit rules.
- Use the typed sound controls, private copies, bounded processes and no-clobber publication. Keep the CLI in `src/provider/`. Treat media, paths and reports as untrusted data.
- Update `skills/bloodsound/SKILL.md`, docs and tests with any behaviour change. Check the real binary before adding flags. Never invoke user code.
- Use `npm run fixtures`, `npm run docs` and `npm run bundle`. Commit generated files. Run `npm run check` and the [native tests](docs/development/testing.md).
- Read [the release procedure](docs/development/release.md) before publishing.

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

<!-- org-baseline:start -->
## Organisation baseline

- **House style:** British English, short sentences, zero contractions and zero em or en dashes in prose.
- **Brand neutrality:** standalone platforms, services, plugins and contracts never name a client brand.
- **Pull requests:** branch from `master`, keep one concern per pull request and pass `ci` before merge.
- **No direct pushes or unapproved tags:** never push directly to `master` and never tag a release without approval.
- **Secrets:** never commit, log or print credentials, tokens or private keys.
- **Standards:** [repository-style.md](https://github.com/we-the-rebel-alliance/principles/blob/master/how-we-work/repository-style.md).
<!-- org-baseline:end -->

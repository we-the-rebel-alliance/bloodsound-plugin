# Blood Sound

<!-- header:start -->
<!-- header:meta {"title":"Blood Sound","tagline_1":"Design a sound.","tagline_2":"Place it on the right frame and check the mix.","strip":"Effects \u00b7 Instruments \u00b7 Speech repair \u00b7 WAV analysis","licence":"MIT","lang":"TypeScript","has_release":true} -->

<div align="center">

[![ci](https://github.com/we-the-rebel-alliance/bloodsound-plugin/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/we-the-rebel-alliance/bloodsound-plugin/actions/workflows/ci.yml)
[![docs](https://img.shields.io/badge/docs-mkdocs%20material-blue.svg)](https://we-the-rebel-alliance.github.io/bloodsound-plugin/)
[![release](https://img.shields.io/github/v/release/we-the-rebel-alliance/bloodsound-plugin?include_prereleases&label=release&logo=github)](https://github.com/we-the-rebel-alliance/bloodsound-plugin/releases)
[![licence](https://img.shields.io/badge/licence-MIT-yellow.svg)](LICENSE)
[![runtime](https://img.shields.io/badge/runtime-TypeScript-orange.svg)](#development)

</div>

```text
 ____  _                 _   ____                        _
| __ )| | ___   ___   __| | / ___|  ___  _   _ _ __   __| |
|  _ \| |/ _ \ / _ \ / _` | \___ \ / _ \| | | | '_ \ / _` |
| |_) | | (_) | (_) | (_| |  ___) | (_) | |_| | | | | (_| |
|____/|_|\___/ \___/ \__,_| |____/ \___/ \__,_|_| |_|\__,_|

   Design a sound.
   Place it on the right frame and check the mix.
```

<div align="center">

**Design a sound. Place it on the right frame and check the mix.**
Effects · Instruments · Speech repair · WAV analysis

[Docs](https://we-the-rebel-alliance.github.io/bloodsound-plugin/) · [Quickstart](#30-second-start) · [Contract](docs/reference/contract.md) · [Development](#development) · [Security](https://github.com/we-the-rebel-alliance/bloodsound-plugin/security/policy)

</div>

<!-- header:end -->

Blood Sound brings [Anomaly’s offline sound engine](https://github.com/anomalyco/blood-sound/releases/tag/v0.2.0) to OpenCode. Make a switch click, place it on an exact video frame, and check the mix before saving. Everything runs locally after installation.

## What it does

- Search 143 procedural sound effects and 113 playable instruments. Render a seeded effect or a part from explicit note events.
- Place up to 24 WAV clips on a 48 kHz timeline. Trim, balance, fade and mix them. Set an optional loudness target.
- Clean a voice recording into a fresh mono file and compare the levels with the original.
- Check LUFS, true peak, clicks, clipping, spectral balance and loop seams. Export a PNG inspection sheet.

## Contract

- **For:** rendering sound effects and explicit instrument notes, mixing local WAV clips, repairing speech and measuring audio.
- **Not for:** recording, playback, transcription, hosted voice generation, arbitrary Blood programs, operating a DAW or editing video.
- **Publishes:** a GitHub Release with a plugin tarball, `conformance.json` and `SHA256SUMS`. The package contains the server bundle, manifest, skill, presentation and artwork.
- **Consumes:** `plugin-contract` v0.8.4 and a separately built Linux x64 bridge to Blood Sound 0.2.0, using Blood 0.0.29.
- **Run by:** OpenCode, targeting `2.6.7`. The manifest keeps `tested` empty pending full stock binary proof. The plugin checks host APIs at startup.

## Highlights

A preview renders privately and reports the measured result. A save renders again, checks the source and output digests, then creates a fresh file. There is no account, service fee or media upload. Use Bloodshot to edit and screen the picture.

## 30-second start

First [build the matching runtime](docs/getting-started/installation.md) on Linux x64. Allow a few minutes for this one-time step.

```sh
git clone --depth 1 --branch v0.0.1 https://github.com/we-the-rebel-alliance/bloodsound-plugin.git
cd bloodsound-plugin
python3 scripts/install-linux.py
opencode plugin add github:we-the-rebel-alliance/bloodsound-plugin#v0.0.1
```

Ask: “Make a toggle switch sound called switch.wav. Give me the exact duration and peak. Save an inspection sheet as switch.png.”

## Documentation

- [Quick start](docs/getting-started/quick-start.md) and [installation](docs/getting-started/installation.md)
- Guides: [design and mix](docs/guides/editing.md) and [repair and measure](docs/guides/quality.md)
- Reference: [contract](docs/reference/contract.md), [configuration](docs/configuration.md), [access](docs/reference/access.md), [security](docs/security.md) and [errors](docs/reference/errors.md)
- Development: [architecture](docs/architecture.md), [testing](docs/development/testing.md) and [CI](docs/development/ci.md)

## Capabilities

<!-- generated:capabilities -->
### Methods

| Method | Class | Accounts | Operations |
|---|---|---|---|
| `status` | read | none | `bloodsound.status` |
| `catalog` | read | none | `bloodsound.read` |
| `inspect` | read | none | `bloodsound.read`, `file.read` |
| `compare` | read | none | `bloodsound.read`, `file.read` |
| `plan_sfx` | read | none | `bloodsound.read` |
| `sfx` | write | none | `bloodsound.sfx`, `file.write` |
| `plan_render` | read | none | `bloodsound.read` |
| `render` | write | none | `bloodsound.render`, `file.write` |
| `plan_mix` | read | none | `bloodsound.read`, `file.read` |
| `mix` | write | none | `bloodsound.mix`, `file.read`, `file.write` |
| `plan_clean` | read | none | `bloodsound.read`, `file.read` |
| `clean` | write | none | `bloodsound.clean`, `file.read`, `file.write` |
| `plan_sheet` | read | none | `bloodsound.read`, `file.read` |
| `sheet` | write | none | `bloodsound.sheet`, `file.read`, `file.write` |

### Sources

| Source | Kind | Reads or output | Method | Category | Private | Operations | Cost |
|---|---|---|---|---|---|---|---|

### Actions

| Action | Effects | Preview | Commit |
|---|---|---|---|
| `bloodsound.sfx` | local | `plan_sfx` | `sfx` |
| `bloodsound.render` | local | `plan_render` | `render` |
| `bloodsound.mix` | local | `plan_mix` | `mix` |
| `bloodsound.clean` | local | `plan_clean` | `clean` |
| `bloodsound.sheet` | local | `plan_sheet` | `sheet` |

### Bus events

None.
<!-- /generated:capabilities -->

## Errors

<!-- generated:errors -->
| Code | Meaning |
|---|---|
| `NEEDS_SIGN_IN` | the account is not signed in |
| `SCOPE_MISSING` | the call needs a scope the person has not confirmed |
| `ACCOUNT_REQUIRED` | the plugin serves several accounts and the call names none |
| `ACCOUNT_UNKNOWN` | the call names an alias the plugin does not serve |
| `ACCOUNT_MISMATCH` | the item belongs to another account |
| `CURSOR_INVALID` | the cursor is malformed, or belongs to another source, account or scope |
| `CURSOR_EXPIRED` | the provider no longer keeps the history the cursor names |
| `RATE_LIMITED` | the provider asked the plugin to slow down |
| `BUDGET_EXCEEDED` | the read would cost more than the person allows |
| `SOURCE_DISABLED` | the person turned this source or action off |
| `TOO_LARGE` | the answer is larger than the source's maxBytes |
| `INPUT_INVALID` | the input does not match the method's schema |
| `SOURCE_UNKNOWN` | the plugin declares no such source |
| `NOT_FOUND` | the requested item does not exist |
| `SCHEMA_VIOLATION` | an answer does not keep the contract's shape |
| `PERMISSION_DENIED` | the person's grant does not cover the call, or the person declined the change |
| `PLAN_INVALID` | the plan is missing, or belongs to another method |
| `PLAN_USED` | the plan is already in flight or failed after starting |
| `GRANT_INVALID` | the action grant did not verify, or was already spent |
| `HOST_UNTESTED` | OpenCode is outside the plugin's tested range |
| `OPTIONS_INVALID` | the plugin's options do not match their schema |
| `UNAVAILABLE` | the provider could not be reached |
<!-- /generated:errors -->

## Development

Use Node 24. See [Contributing](CONTRIBUTING.md) for native tests and release checks.

```sh
npm ci --ignore-scripts
npm run check
```

## Release

An approved annotated `v<version>` tag on a green `master` commit publishes a [GitHub Release](https://github.com/we-the-rebel-alliance/bloodsound-plugin/releases). See the [release procedure](docs/development/release.md).

## Licence

[MIT](LICENSE). See [NOTICE](NOTICE) for bundled packages and [native assets](docs/reference/native-assets.md) for separate tools.

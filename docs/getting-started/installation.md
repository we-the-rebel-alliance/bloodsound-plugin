# Installation

Use Linux x64 with glibc, Git with sparse checkout, curl, Python 3.12 or newer, Clang 16 or newer on `PATH`, C development headers and a writable temporary directory. The reference build uses Ubuntu 24.04 with `build-essential`, `clang` (18) and `lld`. Allow 2 GiB free disk space for compilation. The installer uses three workers. Once these prerequisites are present, run it without administrator privileges.

Review the tagged source and installer. Run the following as the account that runs OpenCode:

```sh
git clone --depth 1 --branch v0.0.1 https://github.com/we-the-rebel-alliance/bloodsound-plugin.git
cd bloodsound-plugin
python3 scripts/install-linux.py
opencode plugin add github:we-the-rebel-alliance/bloodsound-plugin#v0.0.1
```

The [installer](https://github.com/we-the-rebel-alliance/bloodsound-plugin/blob/v0.0.1/scripts/install-linux.py) fetches the pinned engine sources and compiler, checks them, compiles the small offline entry and keeps the executable, checksum and licences. The DAW downloads on Anomaly’s release page serve a different purpose. A GitHub plugin install alone provides the OpenCode integration.

The default directory is `~/.local/share/opencode/runtimes/bloodsound/0.2.0-1`. The installer refuses an existing destination. For a separate install, give it a fresh absolute directory and set `BLOODSOUND_HOME` in the OpenCode server environment to the same canonical directory. Keep it private, with directory and executable mode `0700` and checksum mode `0600`.

Ask for Blood Sound status. Expect `ready` and an empty account list. See [native assets](../reference/native-assets.md) if the build fails. For manual configuration use the [configuration guide](../configuration.md).

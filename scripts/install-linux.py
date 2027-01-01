#!/usr/bin/env python3
"""Build only the offline bridge. Invoked explicitly by the operator, never at plugin load."""
from hashlib import sha256
import os
from pathlib import Path
import platform
import shutil
import subprocess
import sys
import tarfile
import tempfile

NATIVE = Path(__file__).resolve().parents[1] / "native"
COMMIT = "930dbf1542c5fe4393a8729065f6dc88f4e59bcc"
SOURCE_HASH = "ea548134209f657e35cbfb67cb598b48bf9e79f9bd536b115c76c7355e9aa66a"
BLOOD_HASH = "9b79537d6096747979ea1d63d92a14aacd4a041ab8e1b4c6e8e74329ab421083"
INCLUDES = [
    "/pkg/sounds/", "!/pkg/sounds/**/tests/", "!/pkg/sounds/tests/",
    "!**/*_tests.blood", "!/pkg/sounds/synth/drum/demo.blood",
    "!/pkg/sounds/stage/*", "/pkg/sounds/stage/io.blood", "/pkg/sounds/stage/package.blood",
    "/cli/package.blood", "/cli/lab/sfx.blood", "/cli/lab/flags.blood", "/cli/lab/voice.blood",
    "/LICENSE", "/THIRD-PARTY-NOTICES.md",
]


def check(ok, text):
    if not ok:
        raise SystemExit(text)


def fetch(path, url, expected):
    subprocess.run(["curl", "--proto", "=https", "--proto-redir", "=https", "--retry", "3",
                    "-fsSL", "-o", path, url], check=True)
    check(sha256(path.read_bytes()).hexdigest() == expected, "Download checksum mismatch.")


def checkout(src):
    subprocess.run(["git", "clone", "--no-checkout", "--filter=blob:none", "--depth=1", "-b", "v0.2.0",
                    "https://github.com/anomalyco/blood-sound.git", src], check=True)
    git = ["git", "-C", src]
    check(subprocess.check_output([*git, "rev-parse", "HEAD"], text=True).strip() == COMMIT, "Unexpected release.")
    subprocess.run([*git, "sparse-checkout", "set", "--no-cone", "--stdin"],
                   input="\n".join(INCLUDES) + "\n", text=True, check=True)
    subprocess.run([*git, "read-tree", "-mu", "HEAD"], check=True)
    shutil.rmtree(src / ".git")


def prepare(src):
    h = sha256()
    for path in sorted(src.rglob("*")):
        check(not path.is_symlink(), "Unexpected source link.")
        if path.is_file():
            h.update(path.relative_to(src).as_posix().encode() + b"\0" + sha256(path.read_bytes()).digest())
    check(h.hexdigest() == SOURCE_HASH, "Unexpected Blood Sound source files.")
    # Blood resolves test symbols during a build. Omit the inline test which
    # depends on the excluded drum demo. No engine function changes.
    path = src / "pkg/sounds/synth/drum/presets.blood"
    text = path.read_text()
    path.write_text(text[:text.index('test "synth.drum_presets:')] + text[text.index('test "synth.drum_kit:'):])
    shutil.copyfile(NATIVE / "workspace.blood", src / "workspace.blood")
    shutil.copyfile(NATIVE / "bridge.blood", src / "cli/bridge.blood")


def build(tmp, src, compiler):
    home = tmp / "home"
    home.mkdir(exist_ok=True)
    env = dict(PATH=os.environ["PATH"], HOME=str(home), BLOOD_CPU="generic", BLOOD_JOBS="3", LANG="C")
    binary = tmp / "bloodsound"
    subprocess.run([compiler / "blood", "build", "sounds_cli.bridge.main", "--opt", "2",
                    "--lto", "off", "-o", binary], cwd=src, env=env, check=True)
    check(subprocess.check_output([binary, "version"], cwd=tmp, env=env).strip() ==
          b'{"engine":"0.2.0","bridge":1}', "Bridge check failed.")
    return binary


def install(dest):
    check(platform.system() == "Linux" and platform.machine() == "x86_64", "Requires Linux x64.")
    check(not dest.exists(), "Use a fresh destination.")
    check(shutil.which("clang"), "Install Clang 16 or newer and the C development toolchain before building.")
    os.umask(0o077)
    with tempfile.TemporaryDirectory(prefix="bloodsound-build-") as work:
        tmp = Path(work).resolve()
        src, compiler = tmp / "source", tmp / "compiler"
        checkout(src)
        prepare(src)
        archive = tmp / "compiler.tgz"
        fetch(archive, "https://github.com/anomalyco/blood/releases/download/v0.0.29/blood-0.0.29-linux-x86_64.tar.gz", BLOOD_HASH)
        with tarfile.open(archive) as tar:
            tar.extractall(compiler, filter="data")
        binary = build(tmp, src, compiler)
        dest.mkdir(parents=True, mode=0o700)
        try:
            for name in ("LICENSE", "THIRD-PARTY-NOTICES.md"):
                shutil.copyfile(src / name, dest / name)
            for name in ("LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt"):
                shutil.copyfile(compiler / name, dest / ("BLOOD-" + name))
            shutil.copyfile(binary, dest / "bloodsound")
            (dest / "bloodsound").chmod(0o700)
            digest = sha256(binary.read_bytes()).hexdigest()
            (dest / "sha256").write_text(digest + "\n")
            print("Installed Blood Sound 0.2.0 bridge 1:", dest, digest)
        except BaseException:
            shutil.rmtree(dest)
            raise


if __name__ == "__main__":
    check(len(sys.argv) <= 2, "Usage: python3 scripts/install-linux.py [new-directory]")
    install(Path(sys.argv[1]).absolute() if len(sys.argv) == 2 else
            Path.home() / ".local/share/opencode/runtimes/bloodsound/0.2.0-1")

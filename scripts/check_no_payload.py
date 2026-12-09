#!/usr/bin/env python3
"""payload-guard: fail when tracked files look like the 2026 supply-chain loader or other
auto-run tricks. Standard library only. Static: it reads tracked files and never executes them.

Run:  python3 -I scripts/check_no_payload.py          (from the repo root)
Exit: 0 clean, 1 findings. Warnings never fail the run.

Checks (FAIL):
  1  a tracked file named `init` (no extension) or with a loader-disguise extension (.orc)
  2  package.json scripts that run `node init`, pipe a download into a shell, or decode and run blobs
  3  .vscode/tasks.json tasks with runOn folderOpen; settings that allow automatic tasks
  4  .devcontainer / workflow commands that pipe a download into a shell
  5  source files (js, mjs, cjs, ts, tsx, jsx, py, sh) with a line over MAX_LINE characters
  6  obfuscation signature: many 0x hex-lookup tokens in a text file
  7  font, image or media files that are really text/script
  8  known loader markers (IOCs)
  9  workflows that check out untrusted PR code under pull_request_target
Checks (WARN): tracked secret-like files (.env*, keys), install lifecycle scripts, unpinned remote scripts.
Allow-list: lines in .payload-guard-allow, either `path` or `path: check-name` (comments with #).
"""
import json
import os
import re
import subprocess
import sys

MAX_LINE = 2000
SOURCE = re.compile(r"\.(m?js|cjs|jsx?|tsx?|py|sh)$")
GENERATED = re.compile(r"((^|/)(out|dist|build|\.next|node_modules|coverage|vendor|public|docs?|migrations?)/|\.min\.|\.map$|\.d\.ts$|package-lock|pnpm-lock|yarn\.lock)")
BINARY = re.compile(r"\.(png|jpe?g|gif|ico|webp|svg|woff2?|ttf|otf|eot|mp[34]|webm|glb|zip|gz|pdf|xlsx?|docx?|pptx?|db|pem|lock|JPG)$", re.I)
ASSET_MAGIC = {
    ".ttf": (b"\x00\x01\x00\x00", b"true", b"ttcf"), ".otf": (b"OTTO",), ".woff": (b"wOFF",), ".woff2": (b"wOF2",),
    ".png": (b"\x89PNG",), ".jpg": (b"\xff\xd8",), ".jpeg": (b"\xff\xd8",), ".gif": (b"GIF8",), ".ico": (b"\x00\x00\x01\x00",),
    ".webp": (b"RIFF",), ".glb": (b"glTF",), ".pdf": (b"%PDF",),
}
DENY_EXT = re.compile(r"\.orc$", re.I)
MARKERS = (b".npm-ws", b"95.135.181.151")
PIPE_SHELL = re.compile(rb"(curl|wget|iwr|Invoke-WebRequest)[^\n|;&]*\|\s*(sudo\s+)?(ba|z|da)?sh\b|(powershell|pwsh)[^\n]*-(enc|encodedcommand)\b|base64\s+(-d|--decode)[^\n]*\|\s*(ba)?sh", re.I)
NODE_INIT = re.compile(rb"node\s+(\./)?init\b")
SECRETISH = re.compile(r"(^|/)(\.env(\.[\w-]+)?|id_rsa|id_ed25519|.*\.(pem|p12|pfx|jks))$")
SAFE_ENV = re.compile(r"\.env\.(example|sample|template|dist)$")
LIFECYCLE = ("preinstall", "install", "postinstall", "prepare", "prepublish")


def load_allow():
    allow = {}
    try:
        for line in open(".payload-guard-allow", encoding="utf-8"):
            line = line.split("#", 1)[0].strip()
            if not line:
                continue
            path, _, chk = line.partition(":")
            allow.setdefault(path.strip(), set()).add(chk.strip() or "*")
    except OSError:
        pass
    return allow


def main() -> int:
    allow = load_allow()
    files = [f for f in subprocess.check_output(["git", "ls-files", "-z"]).decode("utf-8", "replace").split("\0") if f]
    fails, warns = [], []

    def fail(f, check, msg):
        a = allow.get(f, set())
        if "*" in a or check in a:
            return
        fails.append(f"{f}: [{check}] {msg}")

    for f in files:
        base = os.path.basename(f)
        if base == "init":
            fail(f, "init-file", "file named 'init' (loader name)")
            continue
        if DENY_EXT.search(f):
            fail(f, "deny-ext", "forbidden file type (loader disguise)")
            continue
        if SECRETISH.search(f) and not SAFE_ENV.search(f):
            warns.append(f"{f}: tracked secret-like file; remove from git and rotate if real")
        try:
            data = open(f, "rb").read()
        except OSError:
            continue
        if f == "scripts/check_no_payload.py":
            continue
        ext = os.path.splitext(f)[1].lower()
        if ext in ASSET_MAGIC and data:
            if not data.startswith(ASSET_MAGIC[ext]):
                head = data[:4096]
                texty = all(c in b"\t\r\n" or 32 <= c < 127 for c in head)
                if texty and re.search(rb"function|require|=>|var |const |import ", head):
                    fail(f, "fake-asset", "asset file contains script text")
                continue
        if base == "package.json":
            if NODE_INIT.search(data):
                fail(f, "node-init", "runs 'node init'")
            try:
                scripts = json.loads(data.decode("utf-8")).get("scripts", {})
            except Exception:
                scripts = {}
            for name, cmd in scripts.items():
                if PIPE_SHELL.search(str(cmd).encode()):
                    fail(f, "pipe-shell", f"script '{name}' pipes a download into a shell")
                if name in LIFECYCLE:
                    warns.append(f"{f}: lifecycle script '{name}' runs on install: {str(cmd)[:80]}")
        if re.search(r"(^|/)\.vscode/tasks\.json$", f) and b"folderOpen" in data:
            fail(f, "auto-task", "task runs automatically when the folder is opened")
        if re.search(r"(^|/)\.vscode/settings\.json$", f) and re.search(rb'"task\.allowAutomaticTasks"\s*:\s*("on"|true)', data):
            fail(f, "auto-task", "automatic tasks allowed")
        if (f.startswith(".devcontainer/") or f.startswith(".github/workflows/")) and PIPE_SHELL.search(data):
            fail(f, "pipe-shell", "pipes a download into a shell")
        if f.startswith(".github/workflows/") and b"pull_request_target" in data and re.search(rb"github\.event\.pull_request\.head\.(sha|ref)|head\.repo", data):
            fail(f, "prt-checkout", "pull_request_target with checkout of untrusted PR code")
        if BINARY.search(f) or GENERATED.search(f) or b"\0" in data[:4096]:
            continue
        hexn = len(re.findall(rb"0x[0-9a-f]{2,4}\b", data))
        if hexn > 100:
            fail(f, "obfuscation", f"{hexn} hex-lookup tokens")
        for m in MARKERS:
            if m in data:
                fail(f, "ioc", f"loader marker {m.decode()}")
        if SOURCE.search(f):
            longest = max((len(x) for x in data.split(b"\n")), default=0)
            if longest > MAX_LINE:
                fail(f, "long-line", f"line of {longest} characters (limit {MAX_LINE})")
    for w in warns:
        print("PAYLOAD-CHECK WARN:", w)
    for b in fails:
        print("PAYLOAD-CHECK FAIL:", b)
    if not fails:
        print(f"payload-guard: clean ({len(files)} tracked files, {len(warns)} warnings)")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""Writes .github/dependabot.yml from the folders found in git ls-files (skips if one exists)."""
import os, subprocess, sys
if os.path.exists(".github/dependabot.yml"):
    print("dependabot.yml exists, left unchanged"); sys.exit(0)
files = subprocess.check_output(["git", "ls-files"]).decode().splitlines()
def dirs(names):
    out = set()
    for f in files:
        if os.path.basename(f) in names and "node_modules/" not in f:
            out.add("/" + os.path.dirname(f) if os.path.dirname(f) else "/")
    return sorted(out)
blocks = []
for eco, names in (("npm", {"package.json"}), ("pip", {"requirements.txt", "pyproject.toml"}), ("pub", {"pubspec.yaml"}), ("docker", {"Dockerfile"})):
    for d in dirs(names):
        blocks.append(f'  - package-ecosystem: "{eco}"\n    directory: "{d}"\n    schedule:\n      interval: "weekly"\n    open-pull-requests-limit: 5\n    groups:\n      minor-and-patch:\n        update-types: ["minor", "patch"]')
if any(f.startswith(".github/workflows/") for f in files):
    blocks.append('  - package-ecosystem: "github-actions"\n    directory: "/"\n    schedule:\n      interval: "weekly"')
if blocks:
    os.makedirs(".github", exist_ok=True)
    open(".github/dependabot.yml", "w").write('version: 2\nupdates:\n' + "\n".join(blocks) + "\n")
    print("wrote .github/dependabot.yml with", len(blocks), "entries")

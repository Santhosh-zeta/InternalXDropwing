#!/bin/sh
# Points git at the tracked hooks folder for this clone. Safe to run again.
set -e
cd "$(git rev-parse --show-toplevel)"
chmod +x githooks/pre-commit githooks/pre-push 2>/dev/null || true
git config core.hooksPath githooks
echo "git hooks enabled (core.hooksPath=githooks)"

#!/usr/bin/env bash
# Install the git hooks (once per clone): points git at .githooks/.
# Tenant names are read from ~/.config/sertantai/tenant-names (never in a repo);
# the hub's .githooks/setup.sh creates it if it's missing.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
git config core.hooksPath .githooks
chmod +x .githooks/pre-commit .githooks/pre-push .githooks/commit-msg .githooks/sertantai-light.sh
echo "Hooks installed (core.hooksPath=.githooks): pre-commit, commit-msg, pre-push. Never use --no-verify."

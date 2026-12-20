#!/usr/bin/env bash
set -uo pipefail

HOOK="${1:-unknown}"

if ! command -v bun >/dev/null 2>&1; then
  printf 'atlas: Bun is unavailable; skipping %s hook.\n' "$HOOK" >&2
  exit 0
fi

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
if bun run "$SCRIPT_DIR/run.ts" "$@"; then
  exit 0
else
  STATUS=$?
  printf 'atlas: %s hook runner failed with code %s; allowing tool flow to continue.\n' \
    "$HOOK" "$STATUS" >&2
  exit 0
fi

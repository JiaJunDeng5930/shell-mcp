#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
BOOTSTRAP_TS="${REPO_ROOT}/src/cli/bootstrap.ts"
TSX_BIN="${REPO_ROOT}/node_modules/.bin/tsx"

if [ ! -x "${TSX_BIN}" ]; then
  echo "tsx binary not found. Please run 'npm install' before executing this script." >&2
  exit 1
fi

exec "${TSX_BIN}" "${BOOTSTRAP_TS}" "$@"

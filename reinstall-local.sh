#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

pnpm install --registry https://registry.npmjs.org
pnpm build

(
  cd packages/server
  npm link --no-audit --no-fund
)

exec dom-pointer init

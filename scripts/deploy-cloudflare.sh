#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
npx wrangler@latest pages deploy . --project-name picker --branch main

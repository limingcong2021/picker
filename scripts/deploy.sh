#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
git add -A
if git diff --cached --quiet; then
  echo "没有需要提交的改动"
  exit 0
fi
git commit -m "${1:-chore: update picker site}"
git push origin HEAD:main
echo "已推送，GitHub Pages / Cloudflare Pages workflow 会自动部署"

$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
git add -A
$dirty = git diff --cached --quiet; if ($LASTEXITCODE -eq 0) { Write-Host "没有需要提交的改动"; exit 0 }
$message = if ($args.Count -gt 0) { $args -join " " } else { "chore: update picker site" }
git commit -m $message
git push origin HEAD:main
Write-Host "已推送，GitHub Pages / Cloudflare Pages workflow 会自动部署"

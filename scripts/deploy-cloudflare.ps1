$ErrorActionPreference = "Stop"
Set-Location (Split-Path $PSScriptRoot -Parent)
npx wrangler@latest pages deploy . --project-name picker --branch main

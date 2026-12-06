# 部署到 Cloudflare Pages（只发布站点内容，不含开发文件）
#
# 用法：在仓库根目录执行  pwsh -File scripts/deploy-cf.ps1
#
# 为什么不用 `wrangler pages deploy .`：
#   wrangler 直接上传目录时不会应用 .assetsignore，会把 desktop/、scripts/、
#   wrangler.toml 一起传到公网。这里先把要发布的部分挑到临时目录再上传。

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$tmp = Join-Path $root '.deploy-tmp'
$project = 'picker'
$branch = 'main'

# 白名单：只有这些进入发布产物
$include = @('index.html', 'case', 'genshin', 'functions', '.nojekyll')

Write-Host "[deploy] 准备临时目录 $tmp"
if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
New-Item -ItemType Directory -Path $tmp | Out-Null

foreach ($item in $include) {
  $src = Join-Path $root $item
  if (-not (Test-Path $src)) {
    Write-Host "[deploy] 跳过（不存在）: $item"
    continue
  }
  Copy-Item $src -Destination $tmp -Recurse -Force
}

$size = [math]::Round(((Get-ChildItem $tmp -Recurse -File | Measure-Object Length -Sum).Sum / 1MB), 1)
Write-Host "[deploy] 发布产物大小: ${size} MB"

Push-Location $root
try {
  npx --yes wrangler@latest pages deploy $tmp --project-name=$project --branch=$branch --commit-dirty=true
  if ($LASTEXITCODE -ne 0) { throw "wrangler 退出码 $LASTEXITCODE" }
} finally {
  Pop-Location
  if (Test-Path $tmp) { Remove-Item $tmp -Recurse -Force }
}

Write-Host "[deploy] 完成"

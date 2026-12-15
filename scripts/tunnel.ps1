# 启动 cloudflared quick tunnel，把本地 dev server 暴露为公网 https 地址（免账号、免注册）
# 用法：powershell -NoProfile -ExecutionPolicy Bypass -File scripts/tunnel.ps1 [-Port 3000]
param([int]$Port = 3000)

$ErrorActionPreference = 'Stop'

function Find-Cloudflared {
  $candidates = @(
    (Join-Path $PSScriptRoot '..\tools\cloudflared.exe'),
    'C:\Program Files (x86)\cloudflared\cloudflared.exe',
    'C:\Program Files\cloudflared\cloudflared.exe'
  )
  $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
  if ($cmd) { return $cmd.Source }
  foreach ($c in $candidates) {
    if (Test-Path $c) { return (Resolve-Path $c).Path }
  }
  return $null
}

$bin = Find-Cloudflared
if (-not $bin) {
  Write-Host '未找到 cloudflared。请先安装（免注册）：' -ForegroundColor Yellow
  Write-Host '  winget install --id Cloudflare.cloudflared --accept-source-agreements --accept-package-agreements'
  Write-Host '或下载单文件放到 tools\cloudflared.exe'
  exit 1
}

# 先探本地服务是否在
$local = "http://localhost:$Port/api/health"
try {
  $r = Invoke-WebRequest -Uri $local -UseBasicParsing -TimeoutSec 5
  Write-Host "[tunnel] 本地服务 OK ($local -> HTTP $($r.StatusCode))"
} catch {
  Write-Host "[tunnel] 警告：本地 $local 不可达，请先启动 npm run dev" -ForegroundColor Yellow
}

Write-Host "[tunnel] 使用 $bin 启动 quick tunnel -> http://localhost:$Port"
Write-Host '[tunnel] 首次访问可能显示 Cloudflare 过渡页，稍等几秒即自动跳转。'
& $bin tunnel --no-autoupdate --url "http://localhost:$Port" 2>&1 | ForEach-Object {
  $line = "$_"
  if ($line -match 'https://[a-z0-9-]+\.trycloudflare\.com') {
    Write-Host "[tunnel] PUBLIC_URL=$($Matches[0])" -ForegroundColor Green
  } else {
    Write-Host $line
  }
}

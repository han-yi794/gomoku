# _dbg/rapfi_watchdog.ps1 - 采集看门狗：dump 文件 N 分钟无增长即杀 worker+Rapfi 并重启
# 用法: pwsh -ExecutionPolicy Bypass -File _dbg/rapfi_watchdog.ps1 <worker名> <局数> [停滞分钟数=3]
param(
  [Parameter(Mandatory = $true)][string]$Worker,
  [Parameter(Mandatory = $true)][int]$Games,
  [int]$StaleMin = 3
)
$ErrorActionPreference = 'Stop'
$dump = "D:\gomoku\native\nnue\dump_rapfi_$Worker.txt"
$collect = "D:\gomoku\_dbg\rapfi_collect.js"

function Test-WorkerRunning {
  $p = Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match "rapfi_collect.*$Worker " }
  return [bool]$p
}

while ($true) {
  if (-not (Test-Path $dump)) { New-Item $dump -ItemType File -Force | Out-Null }
  $before = (Get-Item $dump).Length
  $sw = [System.Diagnostics.Stopwatch]::StartNew()
  while ($sw.Elapsed.TotalMinutes -lt $StaleMin) {
    Start-Sleep -Seconds 20
    $now = (Get-Item $dump).Length
    if ($now -gt $before) { $before = $now; $sw.Restart() }
  }
  # 停滞超时：杀 worker 与 Rapfi，重启 worker
  Write-Host "$(Get-Date -Format HH:mm:ss) [$Worker] stalled >$StaleMin min -> restarting"
  Get-CimInstance Win32_Process | Where-Object { $_.Name -match "node|pbrain" -and $_.CommandLine -match "rapfi_collect.*$Worker |pbrain-rapfi" } | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
  }
  Start-Sleep -Seconds 3
  Start-Process -FilePath "node" -ArgumentList "$collect $Worker $Games 400" -WorkingDirectory "D:\gomoku" -WindowStyle Hidden
  Start-Sleep -Seconds 60
}
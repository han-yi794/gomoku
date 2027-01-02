# _dbg/night_loop.ps1 - overnight local collection loop (runs until the deadline)
# Each iteration: collect 10 games (1500ms deep) -> merge new labels into the deep
# tier -> commit -> rebase -> push. Tolerates failures (a bad batch doesn't stop
# the night). Deadline-aware: stops starting new batches before the cutoff.
param(
  [int]$Hours = 11,
  [int]$GamesPerBatch = 10
)
$ErrorActionPreference = 'Continue'
Set-Location D:\gomoku
$env:PATH = 'D:\msys2\msys64\ucrt64\bin;' + $env:PATH
$deadline = (Get-Date).AddHours($Hours)
# 2027-01-02: 批号从既有 localN 最大值 +1 起（防覆写旧批文件）；采集输出 tee 到
# per-batch 日志——心跳必须实时可见（local4 僵 8 小时时心跳被变量捕获吞掉，无法诊断）
$i = 8
$batchResults = @()
while ((Get-Date) -lt $deadline) {
  $name = "local$i"
  Write-Output ("=== batch " + $name + " start " + (Get-Date -Format 'HH:mm') + " ===")
  # 1) collect（tee：实时落盘，心跳可见）
  $log = "native/nnue/collect_$name.log"
  & node _dbg/rapfi_collect.js $name $GamesPerBatch 1500 2>&1 | Tee-Object -FilePath $log | Select-Object -Last 3 | ForEach-Object { Write-Output ("  " + $_) }
  # 2) merge new labels into the deep tier (dedupe by feature string)
  $raw = "native/nnue/dump_rapfi_$name.txt"
  if (Test-Path $raw) {
    $m = & node _dbg/merge_labels.js $raw 2>&1
    $m | Select-Object -Last 1 | ForEach-Object { Write-Output ("  " + $_) }
  }
  # 3) commit + rebase + push (retry twice)
  git add -f _dbg/dump_rapfi_ci.txt 2>$null
  git commit -q -m "data: overnight local batch $name merged into the deep tier" 2>$null
  $pushed = $false
  for ($k = 0; $k -lt 3; $k++) {
    git pull --rebase -q origin handoff/nnue-v7 2>$null
    git push -q origin HEAD:handoff/nnue-v7 2>$null
    if ($LASTEXITCODE -eq 0) { $pushed = $true; break }
    Start-Sleep -Seconds 10
  }
  Write-Output ("  batch " + $name + ": pushed=" + $pushed + " at " + (Get-Date -Format 'HH:mm'))
  $batchResults += ("$name pushed=$pushed")
  $i++
  Start-Sleep -Seconds 30   # 小歇，让 Rapfi/CLI 的子进程彻底退出
}
Write-Output ("=== night loop done: " + ($batchResults -join '; ') + " ===")
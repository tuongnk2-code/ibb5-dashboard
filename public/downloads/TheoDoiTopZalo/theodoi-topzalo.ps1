# THEO DOI TOP ZALO - IBB5 AI Zalo Maps (ban 1.0.0)
# CHI DOC chu tren cua so Top Zalo bang tinh nang doc man hinh cua Windows (UI Automation).
# KHONG bam, KHONG go phim, KHONG gui tin, KHONG di chuot, KHONG dang nhap/dang xuat Zalo.
# Gui ve dashboard: danh sach khach (Ten-SDT, tin cuoi, thoi gian) + tai khoan co tin chua doc.
# Quy tac nhac 5/10/15 phut lay tu may chu (bo quy tac khoa, chi Truong phong thay doi).
param([switch]$Once)
$ErrorActionPreference = 'Continue'
$VERSION = '1.0.0'
$API = 'https://ibb5-dashboard.vercel.app/api/lead-warehouse?mode=device'
$DIR = Join-Path $env:LOCALAPPDATA 'IBB5-TheoDoiTopZalo'
$LOG = Join-Path $DIR 'nhatky.txt'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Security

function Write-Log([string]$s) {
  try {
    if ((Test-Path $LOG) -and (Get-Item $LOG).Length -gt 1MB) { Move-Item $LOG "$LOG.cu" -Force }
    Add-Content -Path $LOG -Value ("{0} {1}" -f (Get-Date -Format 'dd/MM HH:mm:ss'), $s) -Encoding UTF8
  } catch {}
}
function Get-Key {
  $f = Join-Path $DIR 'key.dat'
  if (-not (Test-Path $f)) { return $null }
  $b = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($f), $null, 'CurrentUser')
  return [Text.Encoding]::UTF8.GetString($b)
}
function Send-Dashboard($body, [string]$key) {
  $json = ConvertTo-Json -InputObject $body -Depth 6 -Compress
  $bytes = [Text.Encoding]::UTF8.GetBytes($json)
  return Invoke-RestMethod -Uri $API -Method Post -Headers @{ 'x-device-key' = $key } -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 30
}

# ---- Doc man hinh Top Zalo ----
$walker = [System.Windows.Automation.TreeWalker]::ControlViewWalker
function Get-TopZaloWindows {
  $main = @(Get-Process | Where-Object { $_.MainWindowTitle -match 'Top Zalo' })
  if (-not $main.Count) { return @() }
  $ids = New-Object System.Collections.Generic.HashSet[int]
  foreach ($p in $main) { [void]$ids.Add($p.Id) }
  $all = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId -ErrorAction SilentlyContinue)
  do { $added = 0; foreach ($w in $all) { if ($ids.Contains([int]$w.ParentProcessId) -and $ids.Add([int]$w.ProcessId)) { $added++ } } } while ($added)
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
  $res = @()
  foreach ($w in $wins) { try { if ($ids.Contains([int]$w.Current.ProcessId)) { $res += $w } } catch {} }
  return $res
}
function Read-Window($win) {
  # tra ve danh sach {t=chu; x,y,w = vi tri tuong doi trong cua so}
  $items = New-Object System.Collections.Generic.List[object]
  $wr = $win.Current.BoundingRectangle
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $stack = New-Object System.Collections.Stack
  $stack.Push(@($win, 0))
  $n = 0
  while ($stack.Count -and $n -lt 9000 -and $sw.Elapsed.TotalSeconds -lt 25) {
    $pair = $stack.Pop(); $el = $pair[0]; $d = $pair[1]; $n++
    try {
      $c = $el.Current
      $name = ([string]$c.Name) -replace '\s+', ' '
      if ($name.Trim()) {
        $r = $c.BoundingRectangle
        if ($r.Width -gt 0) { $items.Add([pscustomobject]@{ t = $name.Trim(); x = ($r.X - $wr.X) / [Math]::Max(1, $wr.Width); y = $r.Y; h = $r.Height }) }
      }
    } catch { continue }
    if ($d -lt 60) {
      $kids = New-Object System.Collections.Generic.List[object]
      $ch = $walker.GetFirstChild($el)
      while ($ch -ne $null) { $kids.Add($ch); $ch = $walker.GetNextSibling($ch) }
      for ($i = $kids.Count - 1; $i -ge 0; $i--) { $stack.Push(@($kids[$i], $d + 1)) }
    }
  }
  return $items
}
$PHONE = '(\+?84|0)[35789]([ .]?\d){8}'
$TIME = '^(vừa xong|\d+\s*(giây|phút|giờ|ngày)|hôm qua|\d{1,2}:\d{2})$'
function Get-Snapshot {
  $wins = @(Get-TopZaloWindows)
  if (-not $wins.Count) { return $null }
  $rows = New-Object System.Collections.Generic.List[string]
  $accounts = @{}
  foreach ($w in $wins) {
    $items = @(Read-Window $w)
    $texts = @($items | ForEach-Object { $_.t })
    for ($i = 0; $i -lt $texts.Count; $i++) {
      if ($texts[$i] -match $PHONE -and $texts[$i].Length -lt 400) {
        $end = [Math]::Min($texts.Count - 1, $i + 5)
        $rows.Add(($texts[$i..$end] -join "`n"))
      }
    }
    # cot tai khoan ben trai: con so do (tin chua doc) nam cung hang voi ten tai khoan
    $badges = @($items | Where-Object { $_.x -lt 0.2 -and $_.t -match '^\d{1,3}\+?$' })
    foreach ($b in $badges) {
      $cy = $b.y + $b.h / 2
      $name = @($items | Where-Object { $_.x -lt 0.2 -and $_.t -notmatch '^\d{1,3}\+?$' -and [Math]::Abs(($_.y + $_.h / 2) - $cy) -lt 22 -and $_.t.Length -lt 60 } | Select-Object -First 1)
      if ($name.Count) { $accounts[$name[0].t] = [int]($b.t -replace '\D', '') }
    }
  }
  return @{ rows = $rows; accounts = $accounts }
}

# ---- Vong lap chinh ----
$mutex = New-Object Threading.Mutex($false, 'Global\IBB5-TheoDoiTopZalo')
if (-not $mutex.WaitOne(0)) { exit }
$key = Get-Key
if (-not $key) { Write-Log 'Chua co ma ket noi. Chay CAI-DAT.bat.'; exit }
$rules = @{ remind1 = 5; remind2 = 10; escalate = 15 }
$unreadSince = @{}; $sentLevel = @{}
$lastSig = ''; $lastSend = [datetime]::MinValue; $warmed = $false
Write-Log "Bat dau theo doi (ban $VERSION)"
while ($true) {
  try {
    $snap = Get-Snapshot
    if ($snap -and -not $warmed) { Start-Sleep -Seconds 3; $snap = Get-Snapshot; $warmed = $true }   # lan dau: danh thuc phan doc chu
    $alerts = @()
    $now = Get-Date
    if ($snap) {
      foreach ($a in @($unreadSince.Keys)) { if (-not $snap.accounts.ContainsKey($a) -or $snap.accounts[$a] -le 0) { $unreadSince.Remove($a); $sentLevel.Remove($a) } }
      foreach ($a in $snap.accounts.Keys) {
        if ($snap.accounts[$a] -le 0) { continue }
        if (-not $unreadSince.ContainsKey($a)) { $unreadSince[$a] = $now; $sentLevel[$a] = 0 }
        $mins = [int]($now - $unreadSince[$a]).TotalMinutes
        $lvl = if ($mins -ge $rules.escalate) { 3 } elseif ($mins -ge $rules.remind2) { 2 } elseif ($mins -ge $rules.remind1) { 1 } else { 0 }
        if ($lvl -gt $sentLevel[$a]) { $alerts += @{ account = $a; unread = $snap.accounts[$a]; mins = $mins; level = $lvl }; $sentLevel[$a] = $lvl }
      }
    }
    $rowsArr = if ($snap) { [string[]]$snap.rows } else { [string[]]@() }
    $sig = (($rowsArr | ForEach-Object { $_ -replace '(?m)^(vừa xong|\d+\s*(giây|phút|giờ|ngày).*|\d{1,2}:\d{2})$', '' }) -join '|') + '#' + [bool]$snap
    if ($alerts.Count -or $sig -ne $lastSig -or ($now - $lastSend).TotalMinutes -ge 5) {
      $r = Send-Dashboard @{ op = 'tz'; v = $VERSION; ok = [bool]$snap; rows = $rowsArr; alerts = $alerts } $key
      $lastSig = $sig; $lastSend = $now
      if ($r.rules) { $rules = @{ remind1 = [int]$r.rules.remind1; remind2 = [int]$r.rules.remind2; escalate = [int]$r.rules.escalate } }
      if ($r.synced -or $r.replies -or $r.handled) { Write-Log ("Dong bo {0} khach, {1} phan hoi moi, {2} da xu ly" -f $r.synced, $r.replies, $r.handled) }
      if ($r.ok -eq $false -and $r.error) { Write-Log $r.error }
    }
  } catch {
    Write-Log ("Loi: " + $_.Exception.Message)
    if ($_.Exception.Message -match '401') { Write-Log 'Ma ket noi da bi go. Chay lai CAI-DAT.bat voi ma moi.'; Start-Sleep -Seconds 600 }
  }
  if ($Once) { break }
  Start-Sleep -Seconds 30
}

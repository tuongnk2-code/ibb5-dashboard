# Cập nhật GM Scanner từ dashboard IBB5.
# Bấm đúp CAP-NHAT-GM-SCANNER.bat (làm 1 lần): cập nhật ngay + bật tự tải bản mới. Từ đó về sau nhân viên chỉ bấm ⟳ trong GM Scanner.
# Tắt tự tải: powershell -ExecutionPolicy Bypass -File CAP-NHAT-GM-SCANNER.ps1 -Remove
# Chỉ tải file thay đổi, kiểm tra SHA-256 từng file; đủ và đúng hết mới ghi; manifest.json ghi sau cùng.
param([switch]$Auto, [switch]$Once, [switch]$Remove, [string]$Base = 'https://ibb5-dashboard.vercel.app/gm-update/latest/')
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$dir = $PSScriptRoot
$vbs = Join-Path ([Environment]::GetFolderPath('Startup')) 'IBB5-CapNhatGMScanner.vbs'

function Get-Sha([byte[]]$b) { $s = [Security.Cryptography.SHA256]::Create(); try { ([BitConverter]::ToString($s.ComputeHash($b)) -replace '-', '').ToLower() } finally { $s.Dispose() } }
function Update-Scanner {
  $mf = Join-Path $dir 'manifest.json'
  if (-not (Test-Path -LiteralPath $mf)) { throw 'Khong thay manifest.json - dat file nay trong thu muc cai GM Scanner.' }
  if (Test-Path -LiteralPath (Join-Path $dir 'apps-script')) { throw 'Day la thu muc goc de phat trien, khong tu cap nhat.' }
  $cur = (Get-Content -LiteralPath $mf -Raw -Encoding UTF8 | ConvertFrom-Json).version
  $raw = (Invoke-WebRequest ($Base + 'files.txt?t=' + [DateTime]::Now.Ticks) -UseBasicParsing -TimeoutSec 60).RawContentStream.ToArray()
  $list = [Text.Encoding]::UTF8.GetString($raw) -split "`n" | ForEach-Object { $_.Trim() } | Where-Object { $_ -match '^\S+ \S+$' }
  $ver = [string]($list | Where-Object { $_ -like 'version *' } | Select-Object -First 1) -replace '^version ', ''
  if ($ver -notmatch '^\d+(\.\d+){1,3}$') { throw 'Danh sach ban moi khong hop le.' }
  if ([version]$ver -lt [version]$cur) { return "Ban tren may ($cur) moi hon ban phat ($ver), giu nguyen." }
  $todo = @()
  foreach ($line in $list) {
    $h, $p = $line -split ' ', 2
    if ($h -eq 'version') { continue }
    if ($h -notmatch '^[0-9a-f]{64}$' -or $p -notmatch '^[A-Za-z0-9_\-./]+$' -or $p -match '^/|(^|/)\.\.?(/|$)') { throw "Duong dan khong hop le: $p" }
    $f = Join-Path $dir $p
    if (-not ((Test-Path -LiteralPath $f) -and (Get-Sha ([IO.File]::ReadAllBytes($f))) -eq $h)) { $todo += ,@($h, $p) }
  }
  if (-not $todo.Count) { return "Da la ban moi nhat ($ver)." }
  $got = @()
  foreach ($t in $todo) {
    if (-not $Once) { Write-Host "Tai $($got.Count + 1)/$($todo.Count): $($t[1])" }
    $b = (Invoke-WebRequest ($Base + $t[1] + '?v=' + $ver) -UseBasicParsing -TimeoutSec 120).RawContentStream.ToArray()
    if ((Get-Sha $b) -ne $t[0]) { throw "File $($t[1]) tai ve khong khop. Thu lai sau it phut - may van giu ban cu." }
    $got += ,@($t[1], $b)
  }
  $got = @($got | Where-Object { $_[0] -ne 'manifest.json' }) + @($got | Where-Object { $_[0] -eq 'manifest.json' })
  foreach ($g in $got) {
    $f = Join-Path $dir $g[0]; New-Item -ItemType Directory -Force (Split-Path $f) | Out-Null
    [IO.File]::WriteAllBytes($f, $g[1])
  }
  return "Da tai $($got.Count) file, len ban $ver."
}
function Stop-AutoLoop {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.ProcessId -ne $PID -and $_.CommandLine -match 'CAP-NHAT-GM-SCANNER\.ps1.*-Auto' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
}

if ($Remove) {
  Stop-AutoLoop; Remove-Item -LiteralPath $vbs -Force -ErrorAction SilentlyContinue
  Write-Host 'Da tat tu tai ban moi GM Scanner.'; exit
}
if ($Once) {                       # 1 lượt chạy ngầm; nhật ký giữ dòng cuối cùng
  $log = Join-Path $env:TEMP 'ibb5-gm-cap-nhat.txt'
  try { $m = Update-Scanner; $code = 0 } catch { $m = 'LOI: ' + $_.Exception.Message; $code = 1 }
  Set-Content -LiteralPath $log -Value ((Get-Date -Format 'dd/MM HH:mm') + ' ' + $m) -Encoding UTF8 -ErrorAction SilentlyContinue
  exit $code
}
if ($Auto) {                       # mỗi 30 phút gọi 1 lượt bằng tiến trình mới, nên chính file này cũng tự lên bản mới
  while (Test-Path -LiteralPath (Join-Path $dir 'manifest.json')) {
    try { & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $PSCommandPath -Once } catch { }
    Start-Sleep -Seconds 1800
  }
  exit
}
try {
  Write-Host (Update-Scanner) -ForegroundColor Green
  Stop-AutoLoop
  $q = 'CreateObject("WScript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""' + $PSCommandPath + '"" -Auto", 0, False'
  Set-Content -LiteralPath $vbs -Value $q -Encoding Unicode
  Start-Process wscript.exe -ArgumentList ('"' + $vbs + '"')
  Write-Host ''
  Write-Host 'XONG. Da BAT TU TAI BAN MOI: tu gio co ban moi, may tu tai ve (kiem tra moi 30 phut).' -ForegroundColor Green
  Write-Host 'Ban chi can bam nut "Nang cap" trong GM Scanner, hoac nut tai lai (vong tron) o chrome://extensions.'
} catch {
  Write-Host ''
  Write-Host ('CHUA CAP NHAT DUOC: ' + $_.Exception.Message) -ForegroundColor Red
}
Read-Host 'Nhan Enter de dong'

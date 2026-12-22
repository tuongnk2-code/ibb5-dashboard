# Cai dat "Theo doi + Tro ly Top Zalo" - IBB5 (chi cai 1 lan, may tu chay khi mo Windows)
# Theo doi: chi doc man hinh Top Zalo. Tro ly: dien danh sach + noi dung khi co lenh /xacnhan, bam Chay gui chi khi go /chaytz.
param([switch]$Remove, [switch]$NewKey)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Security
$DIR = Join-Path $env:LOCALAPPDATA 'IBB5-TheoDoiTopZalo'
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'IBB5-TheoDoiTopZalo.vbs'
$startup2 = Join-Path ([Environment]::GetFolderPath('Startup')) 'IBB5-TroLyTopZalo.vbs'
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match '(theodoi|troly)-topzalo\.ps1' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

if ($Remove) {
  Remove-Item $startup, $startup2 -Force -ErrorAction SilentlyContinue
  Remove-Item $DIR -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host 'Da go Theo doi Top Zalo khoi may nay.' -ForegroundColor Yellow
  Write-Host 'Luu y: dashboard se bao "chua dong bo" neu ban van chay chien dich Top Zalo.'
  Read-Host 'Bam Enter de dong'; exit
}

Write-Host '=== CAI DAT THEO DOI + TRO LY TOP ZALO (IBB5) ===' -ForegroundColor Cyan
Write-Host 'Theo doi: CHI DOC man hinh Top Zalo (khach tra loi, tin chua doc).'
Write-Host 'Tro ly: khi ban /xacnhan tren Telegram -> tu dien danh sach so + noi dung + anh vao Top Zalo.'
Write-Host '        Chi bam "Chay gui" khi ban go /chaytz. Khong doi cai dat, khong dang xuat Zalo.'
$old = Join-Path $DIR 'key.dat'
$key = ''
if ((Test-Path $old) -and -not $NewKey) {
  try { $key = [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($old), $null, 'CurrentUser')); Write-Host 'Dung lai ma ket noi da cai truoc do.' } catch { $key = '' }
}
if (-not $key) {
  Write-Host 'Lay ma tren dashboard: Nhan Su So -> AI Zalo Maps -> "+ Ket noi Top Zalo".'
  $key = (Read-Host 'Dan ma ket noi (bat dau bang zm_)').Trim()
}
if ($key -notmatch '^zm_[A-Za-z0-9_-]{20,}$') { Write-Host 'Ma khong dung. Lay ma moi tren dashboard roi chay lai.' -ForegroundColor Red; Read-Host 'Bam Enter de dong'; exit }

$body = [Text.Encoding]::UTF8.GetBytes('{"op":"tz","v":"cai-dat","ok":false,"rows":[],"alerts":[]}')
try {
  $r = Invoke-RestMethod -Uri 'https://ibb5-dashboard.vercel.app/api/lead-warehouse?mode=device' -Method Post -Headers @{ 'x-device-key' = $key } -ContentType 'application/json' -Body $body -TimeoutSec 30
} catch { Write-Host ('Khong ket noi duoc dashboard: ' + $_.Exception.Message) -ForegroundColor Red; Read-Host 'Bam Enter de dong'; exit }
if ($r.ok -eq $false) { Write-Host $r.error -ForegroundColor Red; Read-Host 'Bam Enter de dong'; exit }

New-Item -ItemType Directory -Force -Path $DIR | Out-Null
$enc = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($key), $null, 'CurrentUser')
[IO.File]::WriteAllBytes((Join-Path $DIR 'key.dat'), $enc)
foreach ($pair in @(@('theodoi-topzalo.ps1', $startup), @('troly-topzalo.ps1', $startup2))) {
  Copy-Item (Join-Path $PSScriptRoot $pair[0]) (Join-Path $DIR $pair[0]) -Force
  $ps = Join-Path $DIR $pair[0]
  $vbs = "CreateObject(""WScript.Shell"").Run ""powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """"$ps"""""", 0, False"
  Set-Content -Path $pair[1] -Value $vbs -Encoding ASCII
  Start-Process wscript.exe -ArgumentList "`"$($pair[1])`""
}
Write-Host ''
Write-Host 'DA CAI XONG. Theo doi + Tro ly Top Zalo dang chay va tu chay moi khi mo Windows.' -ForegroundColor Green
Write-Host 'Telegram: go /trangthai -> "Tro ly Top Zalo dang ket noi" sau khoang 1 phut.'
Write-Host "Nhat ky: $DIR\nhatky.txt va troly-nhatky.txt"
Read-Host 'Bam Enter de dong'

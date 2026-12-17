# Cai dat "Theo doi Top Zalo" - IBB5 (chi cai 1 lan, may tu chay khi mo Windows)
param([switch]$Remove)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName System.Security
$DIR = Join-Path $env:LOCALAPPDATA 'IBB5-TheoDoiTopZalo'
$startup = Join-Path ([Environment]::GetFolderPath('Startup')) 'IBB5-TheoDoiTopZalo.vbs'
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match 'theodoi-topzalo\.ps1' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

if ($Remove) {
  Remove-Item $startup -Force -ErrorAction SilentlyContinue
  Remove-Item $DIR -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host 'Da go Theo doi Top Zalo khoi may nay.' -ForegroundColor Yellow
  Write-Host 'Luu y: dashboard se bao "chua dong bo" neu ban van chay chien dich Top Zalo.'
  Read-Host 'Bam Enter de dong'; exit
}

Write-Host '=== CAI DAT THEO DOI TOP ZALO (IBB5) ===' -ForegroundColor Cyan
Write-Host 'Chuong trinh CHI DOC man hinh Top Zalo: khong bam, khong gui tin, khong dang xuat Zalo.'
Write-Host 'Lay ma tren dashboard: Nhan Su So -> AI Zalo Maps -> "+ Ket noi Top Zalo".'
$key = (Read-Host 'Dan ma ket noi (bat dau bang zm_)').Trim()
if ($key -notmatch '^zm_[A-Za-z0-9_-]{20,}$') { Write-Host 'Ma khong dung. Lay ma moi tren dashboard roi chay lai.' -ForegroundColor Red; Read-Host 'Bam Enter de dong'; exit }

$body = [Text.Encoding]::UTF8.GetBytes('{"op":"tz","v":"cai-dat","ok":false,"rows":[],"alerts":[]}')
try {
  $r = Invoke-RestMethod -Uri 'https://ibb5-dashboard.vercel.app/api/lead-warehouse?mode=device' -Method Post -Headers @{ 'x-device-key' = $key } -ContentType 'application/json' -Body $body -TimeoutSec 30
} catch { Write-Host ('Khong ket noi duoc dashboard: ' + $_.Exception.Message) -ForegroundColor Red; Read-Host 'Bam Enter de dong'; exit }
if ($r.ok -eq $false) { Write-Host $r.error -ForegroundColor Red; Read-Host 'Bam Enter de dong'; exit }

New-Item -ItemType Directory -Force -Path $DIR | Out-Null
$enc = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($key), $null, 'CurrentUser')
[IO.File]::WriteAllBytes((Join-Path $DIR 'key.dat'), $enc)
Copy-Item (Join-Path $PSScriptRoot 'theodoi-topzalo.ps1') (Join-Path $DIR 'theodoi-topzalo.ps1') -Force
$ps = Join-Path $DIR 'theodoi-topzalo.ps1'
$vbs = "CreateObject(""WScript.Shell"").Run ""powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """"$ps"""""", 0, False"
Set-Content -Path $startup -Value $vbs -Encoding ASCII
Start-Process wscript.exe -ArgumentList "`"$startup`""
Write-Host ''
Write-Host 'DA CAI XONG. May dang theo doi Top Zalo va tu chay moi khi mo Windows.' -ForegroundColor Green
Write-Host 'Dashboard hien "Theo doi Top Zalo - dang theo doi" sau khoang 1 phut.'
Write-Host "Nhat ky: $DIR\nhatky.txt"
Read-Host 'Bam Enter de dong'

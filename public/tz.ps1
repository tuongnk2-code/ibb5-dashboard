# Cai "AI dong bo" (Theo doi + Tro ly Top Zalo) va cap nhat GM Scanner - dung khi ho tro tu xa.
# Chay: iwr ibb5-dashboard.vercel.app/tz.ps1 -o tz.ps1; powershell -ep bypass .\tz.ps1
$ErrorActionPreference = 'Continue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$base = 'https://ibb5-dashboard.vercel.app'
$tmp = Join-Path $env:TEMP 'IBB5-TZ'
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue; New-Item -ItemType Directory -Force $tmp | Out-Null
Write-Host '=== 1/3 Cap nhat GM Scanner ===' -ForegroundColor Cyan
Invoke-WebRequest "$base/gm.ps1" -OutFile "$tmp\gm.ps1" -UseBasicParsing
& powershell -NoProfile -ExecutionPolicy Bypass -File "$tmp\gm.ps1"
Write-Host '=== 2/3 Cai AI dong bo (Theo doi + Tro ly Top Zalo) ===' -ForegroundColor Cyan
Invoke-WebRequest "$base/downloads/TheoDoiTopZalo.zip" -OutFile "$tmp\tz.zip" -UseBasicParsing
Expand-Archive "$tmp\tz.zip" "$tmp\pkg" -Force
$caidat = Get-ChildItem "$tmp\pkg" -Recurse -Filter cai-dat.ps1 | Select-Object -First 1
& powershell -NoProfile -ExecutionPolicy Bypass -File $caidat.FullName
Write-Host '=== 3/3 Kiem tra chi doc man hinh Top Zalo (khong bam, khong dien) ===' -ForegroundColor Cyan
$t = Join-Path $env:LOCALAPPDATA 'IBB5-TheoDoiTopZalo\troly-topzalo.ps1'
if (Test-Path $t) { & powershell -NoProfile -ExecutionPolicy Bypass -File $t -SelfTest } else { Write-Host 'Chua cai xong tro ly.' -ForegroundColor Red }
Read-Host 'Xong. Bam Enter de dong'

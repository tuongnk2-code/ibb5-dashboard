# Cap nhat ngay Tro ly Top Zalo (khong can doi 6 gio) roi kiem tra chi doc. Dung khi ho tro tu xa.
# Chay: iwr ibb5-dashboard.vercel.app/tzu.ps1 -o tzu.ps1; powershell -ep bypass .\tzu.ps1
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$DIR = Join-Path $env:LOCALAPPDATA 'IBB5-TheoDoiTopZalo'
if (-not (Test-Path (Join-Path $DIR 'key.dat'))) { Write-Host 'May chua cai AI dong bo. Chay tz.ps1 truoc.' -ForegroundColor Red; Read-Host 'Enter de dong'; exit }
$f = Join-Path $DIR 'troly-topzalo.ps1'
$new = (Invoke-WebRequest ('https://ibb5-dashboard.vercel.app/downloads/TheoDoiTopZalo/troly-topzalo.ps1?t=' + [DateTime]::Now.Ticks) -UseBasicParsing).Content
if ($new -is [byte[]]) { $new = [Text.Encoding]::UTF8.GetString($new) }
[IO.File]::WriteAllText($f, $new.TrimStart([char]0xFEFF), (New-Object Text.UTF8Encoding($true)))
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -match 'troly-topzalo\.ps1' -and $_.CommandLine -notmatch 'SelfTest' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
$vbs = Join-Path ([Environment]::GetFolderPath('Startup')) 'IBB5-TroLyTopZalo.vbs'
Start-Process wscript.exe -ArgumentList ('"' + $vbs + '"')
Write-Host ('Da cap nhat tro ly: ban ' + [regex]::Match($new, "VERSION = '([^']+)'").Groups[1].Value) -ForegroundColor Green
& powershell -NoProfile -ExecutionPolicy Bypass -File $f -SelfTest
Read-Host 'Xong. Bam Enter de dong'

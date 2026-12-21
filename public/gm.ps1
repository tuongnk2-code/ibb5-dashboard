# Cap nhat GM Scanner len ban moi nhat tu dashboard IBB5 (dung khi ho tro tu xa).
# Tim thu muc cai GM Scanner tren may (manifest.json co ten chua "Google Maps" hoac "GM Scanner"), tai CAP-NHAT-GM-SCANNER.ps1 vao do roi chay.
# Chay: powershell -ep bypass .\gm.ps1   (sau khi: iwr ibb5-dashboard.vercel.app/gm.ps1 -o gm.ps1)
$ErrorActionPreference = 'Continue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$roots = @($HOME) + @(Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Root -ne 'C:\' -and $_.Free -ne $null } | ForEach-Object { $_.Root })
Write-Host 'Dang tim thu muc cai GM Scanner...' -ForegroundColor Cyan
$found = @()
foreach ($r in $roots) {
  $found += @(Get-ChildItem $r -Recurse -Depth 5 -Filter manifest.json -ErrorAction SilentlyContinue | Where-Object {
    $_.FullName -notmatch '\\(AppData|node_modules|\.git)\\|\.bak' -and (Get-Content $_.FullName -Raw -ErrorAction SilentlyContinue) -match '"name"\s*:\s*"[^"]*(GM Scanner|Google Maps)'
  })
}
if (-not $found.Count) { Write-Host 'Khong tim thay thu muc GM Scanner.' -ForegroundColor Red; Read-Host 'Enter de dong'; exit }
$found | ForEach-Object { Write-Host (' - ' + $_.DirectoryName + '  (ban ' + ((Get-Content $_.FullName -Raw | ConvertFrom-Json).version) + ')') }
foreach ($m in $found) {
  $dir = $m.DirectoryName
  Write-Host ''
  Write-Host "Cap nhat: $dir" -ForegroundColor Cyan
  $ps = Join-Path $dir 'CAP-NHAT-GM-SCANNER.ps1'
  Invoke-WebRequest 'https://ibb5-dashboard.vercel.app/gm-update/latest/CAP-NHAT-GM-SCANNER.ps1' -OutFile $ps -UseBasicParsing
  & powershell -NoProfile -ExecutionPolicy Bypass -File $ps
}

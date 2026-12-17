# Cập nhật GM Scanner từ dashboard IBB5. Chạy bằng file CAP-NHAT-GM-SCANNER.bat (bấm đúp).
# Chỉ tải file thay đổi, kiểm tra SHA-256 từng file; đủ và đúng hết mới ghi; manifest.json ghi sau cùng.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$base = 'https://ibb5-dashboard.vercel.app/gm-update/latest/'
$dir = $PSScriptRoot
try {
  if (-not (Test-Path (Join-Path $dir 'manifest.json'))) { throw "Không thấy manifest.json – đặt file này trong thư mục cài GM Scanner." }
  $cur = (Get-Content (Join-Path $dir 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
  $list = (Invoke-WebRequest ($base + 'files.txt?t=' + [DateTime]::Now.Ticks) -UseBasicParsing).Content -split "`n" | Where-Object { $_ -match '^\S+ \S+$' }
  $ver = ($list | Where-Object { $_ -like 'version *' }) -replace '^version ', ''
  Write-Host "GM Scanner tren may: $cur  ->  ban moi: $ver"
  $sha = [Security.Cryptography.SHA256]::Create()
  $todo = @()
  foreach ($line in $list) {
    $h, $p = $line -split ' ', 2
    if ($h -eq 'version') { continue }
    if ($p -notmatch '^[A-Za-z0-9_\-./]+$' -or $p -match '(^|/)\.\.?(/|$)') { throw "Duong dan khong hop le: $p" }
    $f = Join-Path $dir $p
    $same = (Test-Path $f) -and (([BitConverter]::ToString($sha.ComputeHash([IO.File]::ReadAllBytes($f))) -replace '-', '').ToLower() -eq $h)
    if (-not $same) { $todo += ,@($h, $p) }
  }
  if (-not $todo.Count) { Write-Host "Da la ban moi nhat."; Read-Host "Nhan Enter de dong"; exit }
  $got = @()
  $i = 0
  foreach ($t in $todo) {
    $i++; Write-Host "Tai $i/$($todo.Count): $($t[1])"
    $b = (Invoke-WebRequest ($base + $t[1] + '?v=' + $ver) -UseBasicParsing).RawContentStream.ToArray()
    if ((([BitConverter]::ToString($sha.ComputeHash($b))) -replace '-', '').ToLower() -ne $t[0]) { throw "File $($t[1]) tai ve khong khop. Thu lai sau it phut – may van giu ban cu." }
    $got += ,@($t[1], $b)
  }
  $got = @($got | Where-Object { $_[0] -ne 'manifest.json' }) + @($got | Where-Object { $_[0] -eq 'manifest.json' })
  foreach ($g in $got) {
    $f = Join-Path $dir $g[0]; New-Item -ItemType Directory -Force (Split-Path $f) | Out-Null
    [IO.File]::WriteAllBytes($f, $g[1])
  }
  Write-Host ""
  Write-Host "XONG: da cap nhat $($got.Count) file len ban $ver." -ForegroundColor Green
  Write-Host "Mo chrome://extensions va bam nut tai lai (vong tron) o the GM Scanner."
} catch {
  Write-Host ""
  Write-Host ("CHUA CAP NHAT DUOC: " + $_.Exception.Message) -ForegroundColor Red
}
Read-Host "Nhan Enter de dong"

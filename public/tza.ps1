# Tra vi tri (cac khung cha) cua o noi dung / o anh trong ket qua khao sat Top Zalo tren Desktop. Chi doc.
$d = Get-ChildItem ([Environment]::GetFolderPath('Desktop')) -Directory -Filter 'KhaoSat-TopZalo-*' | Sort-Object LastWriteTime -Descending | Select-Object -First 1
if (-not $d) { Write-Host 'Khong thay thu muc khao sat'; exit }
$targets = 'phone_Content_richbox', 'phone_FilePath_richbx', 'tbxImportSendMessage_PhoneNumber'
foreach ($f in Get-ChildItem $d.FullName -File -Filter *.txt) {
  $stack = @{}
  foreach ($line in [IO.File]::ReadLines($f.FullName)) {
    $p = $line -split ' \| '
    if ($p.Count -lt 9 -or $p[0].Trim() -notmatch '^\d+$') { continue }
    $dep = [int]$p[0].Trim()
    $stack[$dep] = ('{0}:{1}[{2}]' -f $p[1].Trim(), $p[3].Trim(), ($p[2].Trim() -replace '\s+', ' ').Substring(0, [Math]::Min(25, $p[2].Trim().Length)))
    if ($targets -contains $p[3].Trim()) {
      Write-Host ('== ' + $p[3].Trim() + '  (' + $f.Name + ', off=' + $p[8].Trim() + ')') -ForegroundColor Cyan
      for ($k = 0; $k -lt $dep; $k++) { if ($stack.ContainsKey($k)) { Write-Host ('  ' * $k + $stack[$k]) } }
    }
  }
}

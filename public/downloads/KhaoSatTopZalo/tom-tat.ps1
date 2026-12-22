# Tom tat ket qua khao sat Top Zalo (chi doc file da ghi, khong dung toi Top Zalo).
# Chay: iwr -useb https://ibb5-dashboard.vercel.app/downloads/KhaoSatTopZalo/tom-tat.ps1 -o tt.ps1; powershell -ep bypass .\tt.ps1
$dir = Get-ChildItem "$HOME\Desktop" -Directory -Filter 'KhaoSat-TopZalo-*' | Sort-Object LastWriteTime | Select-Object -Last 1
if (-not $dir) { Write-Host 'Khong thay thu muc khao sat tren Desktop.'; exit }
$out = Join-Path $dir.FullName 'TOM-TAT.txt'
$sb = New-Object Text.StringBuilder
[void]$sb.AppendLine("TOM TAT: $($dir.Name)")
$app = Join-Path $dir.FullName '00-ung-dung.txt'
if (Test-Path $app) {
  [void]$sb.AppendLine('== UNG DUNG ==')
  Get-Content $app -Encoding UTF8 | Where-Object { $_ -match '\.exe|Phien ban|Version|Framework|Electron|CEF|WebView|WinForms|WPF|Qt|Selenium|NET|chrome|msedge' } | Select-Object -First 40 | ForEach-Object { [void]$sb.AppendLine($_.Trim()) }
}
$keep = '^(Window|Pane|Button|Edit|Document|CheckBox|ComboBox|Tab|TabItem|Spinner|List|Table|DataGrid|Text|Hyperlink|Custom|Group|ToolBar|MenuItem)$'
foreach ($f in Get-ChildItem $dir.FullName -Filter '*-buoc*-cuaso*.txt' | Sort-Object Name) {
  [void]$sb.AppendLine('')
  [void]$sb.AppendLine("== $($f.Name) ==")
  $seen = @{}
  $rows = 0
  foreach ($line in [IO.File]::ReadLines($f.FullName)) {
    $p = $line -split ' \| '
    if ($p.Count -lt 9 -or $p[0].Trim() -notmatch "^\d+$") { continue }
    $d = [int]($p[0].Trim()); $type = $p[1]; $name = $p[2]; $aid = $p[3]; $cls = $p[4]; $fw = $p[5]; $pos = $p[6]; $off = $p[8]; $pat = $(if ($p.Count -gt 9) { $p[9] } else { "" })
    if ($off -eq 'an' -or $type -notmatch $keep) { continue }
    if ($type -eq 'Text' -and $name.Length -lt 4) { continue }
    if ($name.Length -gt 40) { $name = $name.Substring(0, 40) + "..'" }
    if ($cls.Length -gt 30) { $cls = $cls.Substring(0, 30) }
    $key = "$type|$name|$aid|$cls"
    if ($seen.ContainsKey($key)) { continue }
    $seen[$key] = 1
    [void]$sb.AppendLine(("{0,2} {1,-9} {2,-44} id={3} c={4} fw={5} @{6} [{7}]" -f $d, $type, $name, $aid, $cls, $fw, $pos, $pat))
    $rows++
    if ($rows -ge 260) { [void]$sb.AppendLine('...(cat bot)'); break }
  }
}
[IO.File]::WriteAllText($out, $sb.ToString(), [Text.Encoding]::UTF8)
Write-Host "Da ghi: $out" -ForegroundColor Green
Start-Process notepad.exe $out

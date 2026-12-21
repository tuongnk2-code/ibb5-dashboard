# KHAO SAT TOP ZALO - IBB5 (ban 1.0.0)
# Muc dich: ghi lai CAU TRUC giao dien Top Zalo (nut, o nhap, bang...) de lam tro ly tu bam Top Zalo dieu khien tu Telegram.
# CHI DOC: khong bam, khong go phim, khong gui tin, khong di chuot, khong dang nhap/dang xuat Zalo. Khong gui gi len mang.
# Ket qua: 1 file ZIP tren Desktop -> gui file nay cho Truong phong.
# So dien thoai va day so dai trong ket qua duoc che bang dau #.
$ErrorActionPreference = 'Continue'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Drawing, System.Windows.Forms
$stamp = Get-Date -Format 'yyyyMMdd-HHmm'
$OUT = Join-Path ([Environment]::GetFolderPath('Desktop')) "KhaoSat-TopZalo-$env:COMPUTERNAME-$stamp"
New-Item -ItemType Directory -Force -Path $OUT | Out-Null

function Hide-Data([string]$s) {
  if (-not $s) { return '' }
  $s = ($s -replace '\s+', ' ').Trim()
  $s = $s -replace '\d[\d .]{5,}\d', '#'
  if ($s.Length -gt 80) { $s = $s.Substring(0, 80) + '...' }
  return $s
}

function Get-TopZaloProcesses {
  $main = @(Get-Process | Where-Object { $_.MainWindowTitle -match 'Top ?Zalo' -or $_.ProcessName -match 'top.?zalo' })
  $ids = New-Object System.Collections.Generic.HashSet[int]
  foreach ($p in $main) { [void]$ids.Add($p.Id) }
  $all = @(Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name, ExecutablePath -ErrorAction SilentlyContinue)
  do { $added = 0; foreach ($w in $all) { if ($ids.Contains([int]$w.ParentProcessId) -and $ids.Add([int]$w.ProcessId)) { $added++ } } } while ($added)
  return @{ main = $main; ids = $ids; all = $all }
}

function Write-AppInfo($P) {
  $lines = New-Object System.Collections.Generic.List[string]
  $lines.Add("May: $env:COMPUTERNAME  Windows: " + [Environment]::OSVersion.VersionString + "  64bit: " + [Environment]::Is64BitOperatingSystem)
  $lines.Add("Thoi diem: " + (Get-Date -Format 'dd/MM/yyyy HH:mm:ss'))
  foreach ($w in $P.all) {
    if (-not $P.ids.Contains([int]$w.ProcessId)) { continue }
    $lines.Add('')
    $lines.Add("Tien trinh: $($w.Name) (PID $($w.ProcessId), cha $($w.ParentProcessId))")
    $exe = $w.ExecutablePath
    if ($exe) {
      $lines.Add("  Duong dan: $exe")
      try { $v = [Diagnostics.FileVersionInfo]::GetVersionInfo($exe); $lines.Add("  San pham: $($v.ProductName) | Hang: $($v.CompanyName) | Phien ban: $($v.FileVersion)") } catch {}
    }
  }
  foreach ($p in $P.main) {
    try {
      $exe = $p.MainModule.FileName
      $dir = Split-Path $exe
      $lines.Add('')
      $lines.Add("Cua so chinh: '" + (Hide-Data $p.MainWindowTitle) + "'  exe: $exe")
      $lines.Add("  Electron (resources\app.asar): " + (Test-Path (Join-Path $dir 'resources\app.asar')))
      $lines.Add("  CEF (libcef.dll): " + (Test-Path (Join-Path $dir 'libcef.dll')) + "  CefSharp: " + [bool](Get-ChildItem $dir -Filter 'CefSharp*.dll' -ErrorAction SilentlyContinue))
      $lines.Add("  WebView2: " + [bool](Get-ChildItem $dir -Recurse -Depth 2 -Filter 'Microsoft.Web.WebView2*.dll' -ErrorAction SilentlyContinue))
      $lines.Add("  Selenium/ChromeDriver: " + [bool](Get-ChildItem $dir -Recurse -Depth 2 -Include 'WebDriver*.dll', 'chromedriver*.exe' -ErrorAction SilentlyContinue))
      $mods = @()
      try { $mods = @($p.Modules | ForEach-Object { $_.ModuleName }) } catch {}
      $lines.Add("  .NET: " + [bool]($mods -match '^(clr|coreclr)\.dll$') + "  WinForms: " + [bool]($mods -match 'System\.Windows\.Forms') + "  WPF: " + [bool]($mods -match 'PresentationFramework') + "  Qt: " + [bool]($mods -match '^Qt\d'))
      $lines.Add("  Tep trong thu muc cai dat:")
      Get-ChildItem $dir -ErrorAction SilentlyContinue | Select-Object -First 120 | ForEach-Object { $lines.Add("    " + $_.Name + $(if ($_.PSIsContainer) { '\' } else { '' })) }
    } catch { $lines.Add("  (khong doc duoc thong tin tien trinh: " + $_.Exception.Message + ")") }
  }
  Set-Content -Path (Join-Path $OUT '00-ung-dung.txt') -Value $lines -Encoding UTF8
}

$walker = [System.Windows.Automation.TreeWalker]::RawViewWalker
function Get-Windows($P) {
  $root = [System.Windows.Automation.AutomationElement]::RootElement
  $wins = $root.FindAll([System.Windows.Automation.TreeScope]::Children, [System.Windows.Automation.Condition]::TrueCondition)
  $res = @()
  foreach ($w in $wins) { try { if ($P.ids.Contains([int]$w.Current.ProcessId)) { $res += $w } } catch {} }
  return $res
}
function Get-Patterns($el) {
  try { return (@($el.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName -replace 'PatternIdentifiers\.Pattern', '' -replace 'Pattern$', '' }) -join ',') } catch { return '' }
}
function Dump-Window($win, [string]$file) {
  $sb = New-Object System.Text.StringBuilder
  $wr = $win.Current.BoundingRectangle
  [void]$sb.AppendLine("CUA SO: '" + (Hide-Data $win.Current.Name) + "' class=" + $win.Current.ClassName + " khung=" + [int]$wr.X + "," + [int]$wr.Y + " " + [int]$wr.Width + "x" + [int]$wr.Height)
  [void]$sb.AppendLine("Cot: cap | loai | ten (da che so) | AutomationId | Class | Framework | vi tri x,y,rong,cao (tuong doi cua so) | bat/tat | an | thao tac ho tro")
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $stack = New-Object System.Collections.Stack
  $stack.Push(@($win, 0))
  $n = 0
  while ($stack.Count -and $n -lt 20000 -and $sw.Elapsed.TotalSeconds -lt 90) {
    $pair = $stack.Pop(); $el = $pair[0]; $d = $pair[1]; $n++
    try {
      $c = $el.Current; $r = $c.BoundingRectangle
      $pos = if ($r.Width -gt 0) { "{0},{1},{2},{3}" -f [int]($r.X - $wr.X), [int]($r.Y - $wr.Y), [int]$r.Width, [int]$r.Height } else { '-' }
      $type = $c.ControlType.ProgrammaticName -replace '^ControlType\.', ''
      [void]$sb.AppendLine(("{0}{1} | {2} | '{3}' | {4} | {5} | {6} | {7} | {8} | {9} | {10}" -f ('  ' * [Math]::Min($d, 40)), $d, $type, (Hide-Data $c.Name), $c.AutomationId, $c.ClassName, $c.FrameworkId, $pos, $(if ($c.IsEnabled) { 'bat' } else { 'tat' }), $(if ($c.IsOffscreen) { 'an' } else { '' }), (Get-Patterns $el)))
    } catch { continue }
    if ($d -lt 80) {
      $kids = New-Object System.Collections.Generic.List[object]
      try { $ch = $walker.GetFirstChild($el); while ($ch -ne $null) { $kids.Add($ch); $ch = $walker.GetNextSibling($ch) } } catch {}
      for ($i = $kids.Count - 1; $i -ge 0; $i--) { $stack.Push(@($kids[$i], ($d + 1))) }
    }
  }
  [void]$sb.AppendLine("Tong: $n phan tu, $([int]$sw.Elapsed.TotalSeconds) giay" + $(if ($n -ge 20000) { ' (DA CAT BOT)' } else { '' }))
  Set-Content -Path $file -Value $sb.ToString() -Encoding UTF8
  return $n
}
function Save-Shot($win, [string]$file) {
  try {
    $r = $win.Current.BoundingRectangle
    if ($r.Width -lt 50 -or $r.Height -lt 50) { return $false }
    $bmp = New-Object System.Drawing.Bitmap ([int]$r.Width), ([int]$r.Height)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.CopyFromScreen([int]$r.X, [int]$r.Y, 0, 0, $bmp.Size)
    $bmp.Save($file, [System.Drawing.Imaging.ImageFormat]::Png); $g.Dispose(); $bmp.Dispose(); return $true
  } catch { return $false }
}

Write-Host '=== KHAO SAT TOP ZALO (IBB5) ===' -ForegroundColor Cyan
Write-Host 'Chuong trinh CHI DOC giao dien Top Zalo, khong bam, khong gui tin, khong gui gi len mang.'
Write-Host 'Ket qua luu tai:' $OUT
$P = Get-TopZaloProcesses
if (-not $P.main.Count) { Write-Host 'Khong thay Top Zalo dang mo. Mo Top Zalo, dang nhap xong roi chay lai.' -ForegroundColor Red; Read-Host 'Bam Enter de dong'; exit }
Write-AppInfo $P
Write-Host ''
Write-Host 'Co chup anh man hinh Top Zalo kem theo khong? (anh co the thay ten/tin nhan khach)' -ForegroundColor Yellow
$shots = (Read-Host 'Go C = co, K = khong (mac dinh K)').Trim().ToUpper() -eq 'C'

$steps = @(
  'Man hinh chinh khi vua mo Top Zalo',
  'Man hinh CHIEN DICH / GUI TIN THEO SO DIEN THOAI (noi nap file danh sach)',
  'Bam nut chon / nap file danh sach (de mo hop chon file), roi DONG hop chon file lai',
  'O soan NOI DUNG tin nhan (va noi dinh kem anh neu co)',
  'Phan CAI DAT gui: chon tai khoan Zalo, gian cach, so luong...',
  'Man hinh dang CHAY chien dich (neu dang chay) hoac nut Chay / Bat dau'
)
$k = 0
foreach ($s in $steps) {
  $k++
  Write-Host ''
  Write-Host ("Buoc {0}/{1}: Tren Top Zalo, tu mo: {2}" -f $k, $steps.Count, $s) -ForegroundColor Green
  $ans = (Read-Host 'Mo xong bam Enter de ghi lai (go B de bo qua buoc nay)').Trim().ToUpper()
  if ($ans -eq 'B') { continue }
  Start-Sleep -Milliseconds 800
  $P = Get-TopZaloProcesses
  $wins = @(Get-Windows $P)
  $j = 0
  foreach ($w in $wins) {
    $j++
    $name = "{0:D2}-buoc{1}-cuaso{2}" -f ($k * 10 + $j), $k, $j
    Write-Host "  Dang doc cua so $j/$($wins.Count)..." -NoNewline
    $n = Dump-Window $w (Join-Path $OUT "$name.txt")
    if ($shots) { [void](Save-Shot $w (Join-Path $OUT "$name.png")) }
    Write-Host " $n phan tu"
  }
  Add-Content -Path (Join-Path $OUT '00-cac-buoc.txt') -Value ("Buoc {0}: {1} -> {2} cua so" -f $k, $s, $wins.Count) -Encoding UTF8
}
Write-Host ''
$note = Read-Host 'Ghi chu them (vd: ten nut Chay, cach nap file thuong lam) - Enter de bo qua'
if ($note) { Add-Content -Path (Join-Path $OUT '00-cac-buoc.txt') -Value ("Ghi chu: " + $note) -Encoding UTF8 }
$zip = "$OUT.zip"
Compress-Archive -Path (Join-Path $OUT '*') -DestinationPath $zip -Force
Write-Host ''
Write-Host "XONG. Gui file nay cho Truong phong: $zip" -ForegroundColor Green
Start-Process explorer.exe "/select,`"$zip`""
Read-Host 'Bam Enter de dong'

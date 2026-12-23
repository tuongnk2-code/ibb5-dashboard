# TRO LY TOP ZALO - IBB5 AI Zalo Maps (ban 1.0.0)
# Nhan lenh tu dashboard (chi lenh cua dung nhan su, qua ma ket noi "Theo doi Top Zalo"):
#   tz_fill : DIEN danh sach so + noi dung kich ban + anh vao Top Zalo (tab "Danh sach so dien thoai" -> "Danh sach gui tin nhan tu file").
#             KHONG bam Chay gui. Bo tick cac dong cu de khong gui lai. Khong doi cai dat gian cach / gioi han.
#   tz_run  : bam "Chay gui" (chi khi nhan su go /chaytz tren Telegram).
#   tz_stop : bam "Dung gui" (/dungtz).
# Khong dang nhap/dang xuat Zalo, khong doi tai khoan, khong di chuot / go phim (dung UI Automation cua Windows).
param([switch]$Once, [switch]$SelfTest, [switch]$Drill, [string]$ProcName = 'TopZaloSupport')
$ErrorActionPreference = 'Continue'
$VERSION = '1.2.1'
$SB = 'https://qqmhcjoqubimhmggbtme.supabase.co'
$ANON = 'sb_publishable_TpzkK7K1TMrvcjXO45OSgw_ye9HEP52'
$API = 'https://ibb5-dashboard.vercel.app/api/lead-warehouse?mode=device'
$PKG = 'https://ibb5-dashboard.vercel.app/downloads/TheoDoiTopZalo/'
$DIR = Join-Path $env:LOCALAPPDATA 'IBB5-TheoDoiTopZalo'
$LOG = Join-Path $DIR 'troly-nhatky.txt'
$IMG = Join-Path $DIR 'anh'
$FILLED = Join-Path $DIR 'vua-dien.txt'   # so dong cho gui sau lan dien gan nhat cua tro ly
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Security
Add-Type -Namespace IBB5 -Name W32 -MemberDefinition @'
[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, string l, uint f, uint t, out IntPtr r);
[DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
'@
$AE = [System.Windows.Automation.AutomationElement]
$TS = [System.Windows.Automation.TreeScope]

function Write-Log([string]$s) {
  try {
    New-Item -ItemType Directory -Force -Path $DIR | Out-Null
    if ((Test-Path $LOG) -and (Get-Item $LOG).Length -gt 1MB) { Move-Item $LOG "$LOG.cu" -Force }
    Add-Content -Path $LOG -Value ("{0} {1}" -f (Get-Date -Format 'dd/MM HH:mm:ss'), $s) -Encoding UTF8
  } catch {}
}
function Get-Key {
  $f = Join-Path $DIR 'key.dat'
  if (-not (Test-Path $f)) { return $null }
  return [Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($f), $null, 'CurrentUser'))
}
function Post-Json([string]$url, $body, $headers) {
  $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json -InputObject $body -Depth 6 -Compress))
  return Invoke-RestMethod -Uri $url -Method Post -Headers $headers -ContentType 'application/json; charset=utf-8' -Body $bytes -TimeoutSec 30
}
function Send-Result([int64]$id, [bool]$ok, [string]$text) {
  try { [void](Post-Json $API @{ op = 'result'; id = $id; result = @{ ok = $ok; text = $text } } @{ 'x-device-key' = $script:key }) }
  catch { Write-Log ('Khong gui duoc ket qua: ' + $_.Exception.Message) }
}
function Send-Event([string]$text) {
  try { [void](Post-Json $API @{ op = 'event'; kind = 'topzalo'; text = $text } @{ 'x-device-key' = $script:key }) } catch {}
}

# ---------- Tim cac o tren Top Zalo ----------
function Get-Main {
  # cua so chinh Top Zalo: AutomationId "MainForm" (du phong: tieu de co "Top Zalo")
  $alt = $null
  foreach ($p in @(Get-Process -Name $ProcName -ErrorAction SilentlyContinue)) {
    foreach ($w in @($AE::RootElement.FindAll($TS::Children, [System.Windows.Automation.PropertyCondition]::new($AE::ProcessIdProperty, [int]$p.Id)))) {
      if ($w.Current.AutomationId -eq 'MainForm') { return $w }
      if (-not $alt -and $w.Current.Name -match 'Top ?Zalo') { $alt = $w }
    }
  }
  return $alt
}
# O RichEdit (noi dung, anh) co the bao ma so thay vi ten: tim theo nut dung canh trong cung khung
$SIB = @{ phone_Content_richbox = 'btnImportSendMessage_CaNhanHoaImPort'; phone_FilePath_richbx = 'btnImportSendMessage_BrowseFile' }
function Find-Id($root, [string]$id) {
  if (-not $root) { return $null }
  if ($SIB.ContainsKey($id)) {
    $b = Find-Id $root $SIB[$id]
    if ($b) {
      $wk0 = [System.Windows.Automation.TreeWalker]::RawViewWalker
      $par = $wk0.GetParent($b)
      $c = if ($par) { $wk0.GetFirstChild($par) } else { $null }
      while ($c) {
        if ($c.Current.ControlType -eq [System.Windows.Automation.ControlType]::Document -or $c.Current.ClassName -match 'RICHEDIT') { return $c }
        $c = $wk0.GetNextSibling($c)
      }
    }
  }
  $e = $root.FindFirst($TS::Descendants, ([System.Windows.Automation.PropertyCondition]::new($AE::AutomationIdProperty, $id)))
  if ($e) { return $e }
  # Du phong: duyet cay "raw" (mot so o cua Top Zalo - khung UserControl, o RichEdit - khong nam trong cay thuong)
  $wk = [System.Windows.Automation.TreeWalker]::RawViewWalker
  $q = New-Object System.Collections.Queue; $q.Enqueue($root); $n = 0
  while ($q.Count -and $n -lt 20000) {
    $c = $wk.GetFirstChild($q.Dequeue())
    while ($c) {
      $n++
      if ($c.Current.AutomationId -eq $id) { return $c }
      # bo qua bang danh sach so (hang nghin o) cho nhanh
      $ct = $c.Current.ControlType
      if ($ct -ne [System.Windows.Automation.ControlType]::DataGrid -and $ct -ne [System.Windows.Automation.ControlType]::Table -and $c.Current.ClassName -notmatch 'DataGridView') { $q.Enqueue($c) }
      $c = $wk.GetNextSibling($c)
    }
  }
  return $null
}
# So sanh ten khong dau (tranh lech kieu go dau tieng Viet)
function Fold([string]$s) { return ((($s.Normalize([Text.NormalizationForm]::FormD) -replace '\p{Mn}', '') -replace '[đĐ]', 'd').ToLower() -replace '\s+', ' ').Trim() }
function Find-Tab($tabControl, [string]$fold) {
  if (-not $tabControl) { return $null }
  $items = $tabControl.FindAll($TS::Children, ([System.Windows.Automation.PropertyCondition]::new($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem)))
  foreach ($t in $items) { if ((Fold $t.Current.Name) -eq $fold) { return $t } }
  return $null
}
function Select-Tab($tabControl, [string]$fold, $page) {
  if ($page -and -not $page.Current.IsOffscreen) { return }      # the dang mo san
  $t = Find-Tab $tabControl $fold
  if (-not $t) { throw "Khong thay the `"$fold`" tren Top Zalo" }
  $t.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
  Start-Sleep -Milliseconds 700
}
function Open-SendPage($main) {
  # Tp1 = hang the tren cung (tai khoan, Ban Zalo, ..., Danh sach so dien thoai); tabControl4 = 2 the con
  Select-Tab (Find-Id $main 'Tp1') 'danh sach so dien thoai' (Find-Id $main 'sendMessagePhoneNumber_tp')
  $t4 = Find-Id $main 'tabControl4'
  if (-not $t4) { throw 'Khong mo duoc man hinh Danh sach so dien thoai' }
  Select-Tab $t4 'danh sach gui tin nhan tu file' (Find-Id $t4 'tabPage6')
  $p6 = Find-Id $t4 'tabPage6'
  if ($p6) { return $p6 }
  return $t4
}
function Get-Account($main) {
  $tp1 = Find-Id $main 'Tp1'
  if (-not $tp1) { return '' }
  $first = $tp1.FindFirst($TS::Children, ([System.Windows.Automation.PropertyCondition]::new($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::TabItem)))
  if ($first) { return [string]$first.Current.Name }
  return ''
}
function Need($root, [string]$id) {
  $e = Find-Id $root $id
  if (-not $e) { throw "Khong thay o `"$id`" tren Top Zalo (Top Zalo doi giao dien?)" }
  return $e
}
function Set-Text($el, [string]$text) {
  $text = $text -replace "`r?`n", "`r`n"
  try {
    $vp = $el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern)
    if (-not $vp.Current.IsReadOnly) { $vp.SetValue($text); if ((Get-Text $el) -eq $text) { return } }
  } catch {}
  $h = [IntPtr]$el.Current.NativeWindowHandle
  if ($h -eq [IntPtr]::Zero) { throw 'Khong ghi duoc chu vao o' }
  $r = [IntPtr]::Zero
  [void][IBB5.W32]::SendMessageTimeout($h, 0x000C, [IntPtr]::Zero, $text, 2, 5000, [ref]$r)   # WM_SETTEXT
  # bao cho WinForms biet chu da doi (EN_CHANGE qua WM_COMMAND toi cua so cha)
}
function Get-Text($el) {
  try { return [string]$el.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch { return [string]$el.Current.Name }
}
function Click($el) {
  if (-not $el.Current.IsEnabled) { throw ('Nut "' + $el.Current.Name + '" dang bi khoa') }
  # Bam bang UI Automation trong luong phu: neu Top Zalo mo hop thong bao (cho bam OK) thi tro ly khong bi treo
  $ps = [powershell]::Create().AddScript({ param($e) $e.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() }).AddArgument($el)
  $h = $ps.BeginInvoke()
  [void]$h.AsyncWaitHandle.WaitOne(3000)
  if ($h.IsCompleted -and $ps.HadErrors) {
    $hw = [IntPtr]$el.Current.NativeWindowHandle
    if ($hw -eq [IntPtr]::Zero) { throw ('Khong bam duoc nut "' + $el.Current.Name + '"') }
    $r = [IntPtr]::Zero
    [void][IBB5.W32]::SendMessageTimeout($hw, 0x00F5, [IntPtr]::Zero, [IntPtr]::Zero, 2, 1500, [ref]$r)   # BM_CLICK
  }
  Start-Sleep -Milliseconds 800
}
# Hop thong bao cua Top Zalo (MessageBox): doc chu roi bam OK/Yes de dong
function Close-Dialogs([int]$tries = 4) {
  $msgs = @()
  for ($k = 0; $k -lt $tries; $k++) {
    $found = $false
    foreach ($p in @(Get-Process -Name $ProcName -ErrorAction SilentlyContinue)) {
      $c = [System.Windows.Automation.AndCondition]::new(
        ([System.Windows.Automation.PropertyCondition]::new($AE::ProcessIdProperty, [int]$p.Id)),
        ([System.Windows.Automation.PropertyCondition]::new($AE::ClassNameProperty, '#32770')))
      $dlgs = @($AE::RootElement.FindAll($TS::Children, $c))
      foreach ($d in $dlgs) {
        $found = $true
        $texts = @($d.FindAll($TS::Descendants, ([System.Windows.Automation.PropertyCondition]::new($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Text))) | ForEach-Object { $_.Current.Name } | Where-Object { $_ })
        $msgs += ($d.Current.Name + ': ' + ($texts -join ' ')).Trim(': ')
        $btn = $null
        foreach ($b in @($d.FindAll($TS::Descendants, ([System.Windows.Automation.PropertyCondition]::new($AE::ControlTypeProperty, [System.Windows.Automation.ControlType]::Button))))) {
          if ($b.Current.Name -match '^(OK|Ok|Yes|Có|Đồng ý|Đóng|Close)$') { $btn = $b; break }
        }
        if ($btn) { try { $btn.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke() } catch {} }
      }
    }
    if (-not $found) { break }
    Start-Sleep -Milliseconds 700
  }
  return $msgs
}
# Dem so dong chua gui (cot "Trang thai" trong). Top Zalo gui lan luot cac dong nay, khong theo dau tick.
function Get-Pending($uc) {
  $g = Find-Id $uc 'Phone_SendMessage_dvg'
  if (-not $g) { return -1 }
  try {
    $wk = [System.Windows.Automation.TreeWalker]::RawViewWalker
    # Bang trong: Top Zalo bo TablePattern -> bang bao 0 dong VA khong co "Row N" nao thi la 0 so cho gui
    if ((Get-Grid $uc) -eq 0) {
      $r = $wk.GetFirstChild($g); $co = $false
      while ($r) { if ($r.Current.Name -match '^Row \d+') { $co = $true; break }; $r = $wk.GetNextSibling($r) }
      if (-not $co) { return 0 }
    }
    $col = -1
    $hs = $g.GetCurrentPattern([System.Windows.Automation.TablePattern]::Pattern).Current.GetColumnHeaders()
    for ($k = 0; $k -lt $hs.Count; $k++) { if ((Fold $hs[$k].Current.Name) -eq 'trang thai') { $col = $k; break } }
    if ($col -lt 0) { return -1 }
    # GetItem cua bang Top Zalo bi loi -> duyet tung dong "Row N", lay o thu $col
    $n = 0; $rows = 0
    $r = $wk.GetFirstChild($g)
    while ($r) {
      if ($r.Current.Name -match '^Row \d+') {
        $rows++
        $c = $wk.GetFirstChild($r); for ($k = 0; $c -and $k -lt $col; $k++) { $c = $wk.GetNextSibling($c) }
        $v = ''; if ($c) { try { $v = [string]$c.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch { $v = '' } }
        if ($v -match '^\s*(\(null\))?\s*$') { $n++ }
      }
      $r = $wk.GetNextSibling($r)
    }
    if ($rows -eq 0 -and (Get-Grid $uc) -gt 0) { return -1 }
    return $n
  } catch { return -1 }
}
function Save-Backup($uc) {
  # Luu noi dung + anh dang co tren Top Zalo truoc khi dien de (de khoi phuc neu can)
  $bk = Join-Path $DIR 'saoluu'; New-Item -ItemType Directory -Force -Path $bk | Out-Null
  Get-ChildItem $bk -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-30) } | Remove-Item -Force -ErrorAction SilentlyContinue
  $c = Find-Id $uc 'phone_Content_richbox'; $i = Find-Id $uc 'phone_FilePath_richbx'
  $txt = "NOI DUNG:`r`n" + $(if ($c) { Get-Text $c } else { '' }) + "`r`n`r`nANH:`r`n" + $(if ($i) { Get-Text $i } else { '' })
  $f = Join-Path $bk ('noidung-truoc-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.txt')
  [IO.File]::WriteAllText($f, $txt, (New-Object Text.UTF8Encoding($true)))
  return $f
}
function Get-Grid($uc) {
  $g = Find-Id $uc 'Phone_SendMessage_dvg'
  if (-not $g) { return -1 }
  try { return [int]$g.GetCurrentPattern([System.Windows.Automation.GridPattern]::Pattern).Current.RowCount } catch { return -1 }
}
function Get-State {
  $main = Get-Main
  if (-not $main) { return @{ found = $false } }
  $st = @{ found = $true; account = (Get-Account $main) }
  $uc = Find-Id $main 'tabControl4'
  if ($uc) {
    $start = Find-Id $uc 'Phone_SendMessage_Start_btn'
    if ($start) { $st.running = -not $start.Current.IsEnabled }
    foreach ($p in @(@('sent', 'phone_totalLimit_lbl'), @('ok', 'phone_succeedLimit_lbl'), @('fail', 'phone_failedLimit_lbl'), @('next', 'phone_SendMessage_NextTime_lbl'))) {
      $e = Find-Id $uc $p[1]
      if ($e) { $st[$p[0]] = [string]$e.Current.Name }
    }
  }
  return $st
}

# ---------- Lenh ----------
function Save-Images($images) {
  New-Item -ItemType Directory -Force -Path $IMG | Out-Null
  Get-ChildItem $IMG -File -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-7) } | Remove-Item -Force -ErrorAction SilentlyContinue
  $paths = @()
  $i = 0
  foreach ($im in @($images)) {
    $i++
    $ext = [IO.Path]::GetExtension([string]$im.name); if ($ext -notmatch '^\.(jpe?g|png|gif|webp|bmp)$') { $ext = '.jpg' }
    $f = Join-Path $IMG ((Get-Date -Format 'yyyyMMdd-HHmmss') + "-$i$ext")
    Invoke-WebRequest -Uri ([string]$im.url) -OutFile $f -UseBasicParsing -TimeoutSec 60
    $paths += $f
  }
  return $paths
}
function Do-Fill($job) {
  $main = Get-Main
  if (-not $main) { return @($false, 'Khong thay cua so Top Zalo. Mo Top Zalo, dang nhap tai khoan gui roi gui lai lenh.') }
  $uc = Open-SendPage $main
  $start = Need $uc 'Phone_SendMessage_Start_btn'
  if (-not $start.Current.IsEnabled) { return @($false, 'Top Zalo DANG CHAY mot chien dich khac - tro ly khong dien de tranh ghi de. Doi chay xong hoac /dungtz roi gui lai.') }
  $phones = @($job.phones | ForEach-Object { [string]$_ })
  $before = Get-Grid $uc
  # 1) Con dong chua gui -> khong dien (Top Zalo se gui tiep cac dong do truoc, bang noi dung moi)
  $pend = Get-Pending $uc
  if ($pend -gt 0) { return @($false, "Top Zalo còn $pend số CHƯA GỬI trong danh sách cũ. Trợ lý không điền để tránh gửi nội dung mới cho danh sách cũ.`nChạy hết danh sách cũ, hoặc tự xoá các dòng chưa gửi trên Top Zalo, rồi gõ /dientz để điền lại (trong 30 phút).") }
  if ($pend -lt 0) { return @($false, 'Không đọc được cột Trạng thái của bảng Top Zalo - trợ lý không điền để an toàn. Báo Trưởng phòng kiểm tra.') }
  $backup = Save-Backup $uc
  # 2) Danh sach so: dan vao o, bam Them
  $box = Need $uc 'tbxImportSendMessage_PhoneNumber'
  Set-Text $box ($phones -join "`n")
  Click (Need $uc 'btnImportSendMessage_ThemVaoDanhSachChoGui')
  $msgs = @(Close-Dialogs)
  Start-Sleep -Seconds 2
  $after = Get-Grid $uc
  # 3) Noi dung kich ban
  $content = [string]$job.content
  $note = @()
  if ($content) { Set-Text (Need $uc 'phone_Content_richbox') $content } else { $note += 'khong co noi dung kich ban (giu noi dung dang co tren Top Zalo)' }
  # 4) Anh: thay duong dan anh (khong co anh -> xoa anh cu de khong gui nham)
  $paths = @()
  if (@($job.images).Count) { $paths = @(Save-Images $job.images) }
  Set-Text (Need $uc 'phone_FilePath_richbx') ($paths -join "`n")
  $acc = Get-Account $main
  $added = if ($before -ge 0 -and $after -ge 0) { $after - $before } else { -1 }
  $lines = @("✅ Trợ lý Top Zalo đã điền xong ($($job.label)):",
    "• Tài khoản gửi đang chọn: $acc",
    "• Danh sách: $($phones.Count) số" + $(if ($added -ge 0) { " (bảng thêm $added dòng, tổng $after)" } else { '' }),
    "• Nội dung: " + $(if ($content) { 'kịch bản ' + $(if ($job.scriptCode) { $job.scriptCode } else { '' }) + ' (' + $content.Length + ' ký tự)' } else { 'giữ nguyên' }),
    "• Ảnh: " + $(if ($paths.Count) { "$($paths.Count) ảnh" } else { 'không có' }))
  $lines += "• Nội dung + ảnh cũ đã lưu: $backup"
  if ($msgs.Count) { $lines += '• Top Zalo báo: ' + ($msgs -join ' | ') }
  if ($added -ge 0 -and $added -lt $phones.Count) { $lines += "⚠️ Bảng chỉ thêm $added/$($phones.Count) số (Top Zalo tự lọc trùng hoặc số không hợp lệ) - kiểm tra lại trước khi chạy." }
  if ($note.Count) { $lines += '• Lưu ý: ' + ($note -join '; ') }
  # Ghi lai so dong tro ly vua them: /chaytz chi chay khi bang khong con so nao khac
  $pendNow = Get-Pending $uc
  [IO.File]::WriteAllText($FILLED, [string]$pendNow)
  if ($pendNow -lt 1) { $lines += '⚠️ Bảng không có số nào chờ gửi sau khi điền - /chaytz sẽ không chạy. Kiểm tra lại danh sách.' }
  $lines += '', 'Kiểm tra trên Top Zalo (tài khoản gửi, nội dung, ảnh) rồi gõ /chaytz để bấm Chạy gửi.'
  return @($true, ($lines -join "`n"))
}
function Do-Run {
  $main = Get-Main
  if (-not $main) { return @($false, 'Khong thay cua so Top Zalo.') }
  $uc = Open-SendPage $main
  $start = Need $uc 'Phone_SendMessage_Start_btn'
  if (-not $start.Current.IsEnabled) { return @($false, '⚠️ Top Zalo đang chạy rồi (nút Chạy gửi đang khóa).') }
  # Chi chay danh sach do tro ly dien: con nhieu so hon luc dien = co danh sach khac -> khong bam
  $nDien = 0
  if (Test-Path $FILLED) { [void][int]::TryParse(([IO.File]::ReadAllText($FILLED)).Trim(), [ref]$nDien) }
  if ($nDien -lt 1) { return @($false, '⚠️ Trợ lý chưa điền danh sách nào nên không bấm Chạy gửi. Gõ /gui … rồi /xacnhan trước.') }
  $pend = Get-Pending $uc
  if ($pend -lt 0) { return @($false, '⚠️ Không đọc được cột Trạng thái của bảng Top Zalo - trợ lý không bấm Chạy gửi để an toàn.') }
  if ($pend -eq 0) { return @($false, 'Danh sách trên Top Zalo đã gửi hết, không còn số nào chờ gửi.') }
  if ($pend -gt $nDien) { return @($false, "⚠️ Bảng còn $pend số chờ gửi, nhiều hơn $nDien số trợ lý đã điền. Trợ lý không bấm Chạy gửi để tránh gửi nhầm danh sách khác.") }
  Click $start
  $msgs = @(Close-Dialogs)
  Start-Sleep -Seconds 4
  $st = Get-State
  $script:watchRun = $true
  $t = "▶️ Đã bấm Chạy gửi trên Top Zalo (tài khoản $($st.account))." + $(if ($st.running) { ' Đang gửi…' } else { ' ⚠️ Chưa thấy Top Zalo chuyển sang trạng thái đang gửi – kiểm tra màn hình.' })
  if ($msgs.Count) { $t += "`nTop Zalo báo: " + ($msgs -join ' | ') }
  $t += "`nGiãn cách, giới hạn/ngày theo cài đặt Tùy chỉnh của bạn. Gõ /dungtz để dừng. Xong sẽ báo lại."
  return @($true, $t)
}
function Do-Stop {
  $main = Get-Main
  if (-not $main) { return @($false, 'Khong thay cua so Top Zalo.') }
  $uc = Open-SendPage $main
  $stop = Need $uc 'Phone_SendMessage_Stop_btn'
  if (-not $stop.Current.IsEnabled) { return @($false, 'Top Zalo không chạy (nút Dừng gửi đang khóa).') }
  Click $stop
  [void](Close-Dialogs)
  Start-Sleep -Seconds 2
  $st = Get-State
  return @($true, "⏹ Đã bấm Dừng gửi. $($st.sent) · $($st.ok) · $($st.fail)")
}

# ---------- Tu cap nhat ----------
function Update-Self {
  try {
    foreach ($n in @('troly-topzalo.ps1', 'theodoi-topzalo.ps1')) {
      $new = (Invoke-WebRequest ($PKG + $n + '?t=' + [DateTime]::Now.Ticks) -UseBasicParsing -TimeoutSec 30).Content
      if ($new -is [byte[]]) { $new = [Text.Encoding]::UTF8.GetString($new) }
      $f = Join-Path $DIR $n
      if (-not $new -or $new.Length -lt 500 -or $new -notmatch 'IBB5') { continue }
      $old = if (Test-Path $f) { [IO.File]::ReadAllText($f) } else { '' }
      $new = $new.TrimStart([char]0xFEFF)
      if ($old.TrimStart([char]0xFEFF) -ne $new) {
        [IO.File]::WriteAllText($f, $new, (New-Object Text.UTF8Encoding($true)))
        Write-Log "Cap nhat $n"
        if ($n -eq 'troly-topzalo.ps1') { $script:restart = $true }
      }
    }
  } catch { Write-Log ('Khong kiem tra duoc ban moi: ' + $_.Exception.Message) }
}

if ($SelfTest) {
  $s = Get-State
  $s | ConvertTo-Json -Compress
  $m = Get-Main
  if ($m) {   # chi doc: khong chon the, khong bam
    $ids = 'Tp1','tabControl4','tbxImportSendMessage_PhoneNumber','btnImportSendMessage_ThemVaoDanhSachChoGui','btnImportSendMessage_UnCheckAll','Phone_SendMessage_dvg','phone_Content_richbox','phone_FilePath_richbx','Phone_SendMessage_Start_btn','Phone_SendMessage_Stop_btn','phone_totalLimit_lbl'
    $t4 = Find-Id $m 'tabControl4'; $sw = [Diagnostics.Stopwatch]::StartNew()
    $ok = 0; foreach ($id in $ids) { $e = if ($id -in 'Tp1', 'tabControl4' -or -not $t4) { Find-Id $m $id } else { Find-Id $t4 $id }; if ($e) { $ok++; $v = ''; try { $v = [string]$e.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.IsReadOnly } catch {}; 'OK   ' + $id + ' en=' + $e.Current.IsEnabled + ' h=' + ($e.Current.NativeWindowHandle -ne 0) + ' ro=' + $v } else { 'THIEU ' + $id } }
    'TIM THAY ' + $ok + '/' + $ids.Count + ' trong ' + [int]$sw.Elapsed.TotalSeconds + ' giay'
    if ($t4) { $sw.Restart(); $g = Get-Grid $t4; $pd = Get-Pending $t4; "BANG: $g dong, CHUA GUI: $pd (doc trong $([int]$sw.Elapsed.TotalSeconds) giay)" }
  }
  if ($Drill) {      # chay thu tren cua so gia lap (khong dung tren Top Zalo that)
    $r = Do-Fill @{ label = 'KHTN'; scriptCode = 3; phones = @('0905000001', '0905000002', '0905000003'); content = "Xin chao @name`nDong 2"; images = @() }
    "FILL: $($r[0])"; $r[1]
    $r = Do-Fill @{ label = 'KHTN'; phones = @('0905000004'); content = 'x'; images = @() }
    "FILL2: $($r[0])"; $r[1]
    $r = Do-Run; "RUN: $($r[0])"; $r[1]
    $r = Do-Fill @{ label = 'KHTN'; phones = @('0905000005'); content = 'y'; images = @() }; "FILL-WHILE-RUN: $($r[0])"; $r[1]
    $r = Do-Stop; "STOP: $($r[0])"; $r[1]
  }
  exit
}

# ---------- Vong lap chinh ----------
$mutex = New-Object Threading.Mutex($false, 'Global\IBB5-TroLyTopZalo')
if (-not $mutex.WaitOne(0)) { exit }
$script:key = Get-Key
if (-not $script:key) { Write-Log 'Chua co ma ket noi. Chay CAI-DAT.bat.'; exit }
$script:watchRun = $false; $script:restart = $false
$wasRunning = $false; $lastState = $null; $lastStateAt = [datetime]::MinValue; $lastUpdate = [datetime]::MinValue
Write-Log "Bat dau tro ly (ban $VERSION)"
while ($true) {
  try {
    $now = Get-Date
    if (($now - $lastUpdate).TotalHours -ge 6) { $lastUpdate = $now; Update-Self; if ($script:restart) { Write-Log 'Khoi dong lai sau cap nhat'; $mutex.ReleaseMutex(); Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$(Join-Path $DIR 'troly-topzalo.ps1')`""; exit } }
    if (-not $lastState -or ($now - $lastStateAt).TotalSeconds -ge 60) { $lastState = Get-State; $lastStateAt = $now }
    $st = $lastState
    # Bao khi Top Zalo chay xong (sau lenh /chaytz)
    if ($script:watchRun -and $wasRunning -and $st.found -and -not $st.running) {
      Send-Event "🏁 Top Zalo đã dừng gửi ($($st.account)): $($st.sent) · $($st.ok) · $($st.fail)"
      $script:watchRun = $false
    }
    if ($st.found) { $wasRunning = [bool]$st.running }
    $r = Post-Json "$SB/rest/v1/rpc/zm_tz_poll" @{ p_key = $script:key; p_status = $st; p_version = $VERSION } @{ apikey = $ANON; Authorization = "Bearer $ANON" }
    if ($r.error -eq 'key') { Write-Log 'Ma ket noi da bi go. Chay lai CAI-DAT.bat voi ma moi.'; Start-Sleep -Seconds 600; continue }
    if ($r.error -eq 'kind') { Write-Log 'Ma nay la cua GM Scanner - can ma "Theo doi Top Zalo".'; Start-Sleep -Seconds 600; continue }
    if ($r.cmd) {
      $c = $r.cmd
      Write-Log ("Lenh {0} #{1}" -f $c.type, $c.id)
      try {
        $res = switch ($c.type) { 'tz_fill' { Do-Fill $c.args } 'tz_run' { Do-Run } 'tz_stop' { Do-Stop } default { @($false, 'Lenh khong ho tro: ' + $c.type) } }
      } catch { $res = @($false, '⚠️ Trợ lý Top Zalo gặp lỗi: ' + $_.Exception.Message) }
      Write-Log ("Ket qua: {0} {1}" -f $res[0], ($res[1] -split "`n")[0])
      Send-Result ([int64]$c.id) ([bool]$res[0]) ([string]$res[1])
      $lastState = $null
      continue
    }
  } catch {
    Write-Log ('Loi: ' + $_.Exception.Message)
    Start-Sleep -Seconds 20
  }
  if ($Once) { break }
  Start-Sleep -Seconds 10
}

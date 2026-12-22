# In cay "raw" cua the "Danh sach gui tin nhan tu file" tren Top Zalo (chi doc, khong bam). Dung khi ho tro tu xa.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]
$wk = [System.Windows.Automation.TreeWalker]::RawViewWalker
$p = Get-Process TopZaloSupport -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $p) { 'Khong thay Top Zalo'; exit }
$m = $AE::RootElement.FindFirst($TS::Children, [System.Windows.Automation.PropertyCondition]::new($AE::ProcessIdProperty, [int]$p.Id))
$t4 = $m.FindFirst($TS::Descendants, [System.Windows.Automation.PropertyCondition]::new($AE::AutomationIdProperty, 'tabControl4'))
if (-not $t4) { 'Khong thay tabControl4'; exit }
function Show($e, $d) {
  if ($d -gt 7) { return }
  $c = $wk.GetFirstChild($e)
  while ($c) {
    $x = $c.Current
    '{0}{1} | {2} | {3} | {4} | off={5}' -f ('  ' * $d), $x.ControlType.ProgrammaticName.Replace('ControlType.', ''), $x.AutomationId, $x.ClassName, $x.Name.Substring(0, [Math]::Min(20, $x.Name.Length)), $x.IsOffscreen
    if ($x.ControlType -ne [System.Windows.Automation.ControlType]::Table -and $x.ControlType -ne [System.Windows.Automation.ControlType]::DataGrid) { Show $c ($d + 1) }
    $c = $wk.GetNextSibling($c)
  }
}
Show $t4 0 | Select-Object -First 60

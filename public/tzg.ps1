# In cau truc bang danh sach so cua Top Zalo (vai dong dau). Chi doc, khong bam.
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
$AE = [System.Windows.Automation.AutomationElement]; $TS = [System.Windows.Automation.TreeScope]
$wk = [System.Windows.Automation.TreeWalker]::RawViewWalker
$p = Get-Process TopZaloSupport -ErrorAction SilentlyContinue | Select-Object -First 1
$m = $AE::RootElement.FindFirst($TS::Children, [System.Windows.Automation.PropertyCondition]::new($AE::ProcessIdProperty, [int]$p.Id))
$g = $m.FindFirst($TS::Descendants, [System.Windows.Automation.PropertyCondition]::new($AE::AutomationIdProperty, 'Phone_SendMessage_dvg'))
if (-not $g) { 'Khong thay bang'; exit }
'Patterns: ' + (($g.GetSupportedPatterns() | ForEach-Object { $_.ProgrammaticName }) -join ', ')
try { $gp = $g.GetCurrentPattern([System.Windows.Automation.GridPattern]::Pattern); 'Grid rows=' + $gp.Current.RowCount + ' cols=' + $gp.Current.ColumnCount
  for ($k = 0; $k -lt [Math]::Min(6, $gp.Current.ColumnCount); $k++) { $c = $gp.GetItem(0, $k); $v = ''; try { $v = $c.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch {}; "  item(0,$k) name='$($c.Current.Name)' value='$v'" } } catch { 'Grid loi: ' + $_.Exception.Message }
try { $hs = $g.GetCurrentPattern([System.Windows.Automation.TablePattern]::Pattern).Current.GetColumnHeaders(); 'Headers: ' + (($hs | ForEach-Object { $_.Current.Name }) -join ' | ') } catch { 'Table loi: ' + $_.Exception.Message }
$r = $wk.GetFirstChild($g); $i = 0
while ($r -and $i -lt 4) {
  "ROW {0} | {1} | {2}" -f $r.Current.ControlType.ProgrammaticName, $r.Current.Name, $r.Current.AutomationId
  $c = $wk.GetFirstChild($r); $j = 0
  while ($c -and $j -lt 5) { $v = ''; try { $v = $c.GetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern).Current.Value } catch {}; "   {0} | name='{1}' | value='{2}'" -f $c.Current.ControlType.ProgrammaticName, $c.Current.Name, $v; $c = $wk.GetNextSibling($c); $j++ }
  $r = $wk.GetNextSibling($r); $i++
}

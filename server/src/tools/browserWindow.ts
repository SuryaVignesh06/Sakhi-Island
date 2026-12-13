import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
export type BrowserWindowAction = 'list' | 'focus' | 'tab' | 'navigate' | 'file-tab';
export type WindowBrowser = 'chrome' | 'firefox' | 'msedge' | 'brave' | 'opera' | 'vivaldi';
interface WindowResult { ok: boolean; missing?: boolean; handle?: string; title?: string; tabs?: string[]; error?: string }

// The handle identifies one window even when two profiles share a browser process.
const script = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms
Add-Type @"
using System;
using System.Runtime.InteropServices;
public static class BrowserWindow {
 [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
 [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hwnd, int cmd);
}
"@
$p = ConvertFrom-Json $env:SAKHI_BROWSER_REQUEST
$ae = [System.Windows.Automation.AutomationElement]
$scope = [System.Windows.Automation.TreeScope]
$any = [System.Windows.Automation.Condition]::TrueCondition
$ids = @(Get-Process -Name $p.browser -ErrorAction SilentlyContinue | ForEach-Object Id)
$windows = @($ae::RootElement.FindAll($scope::Children, $any) | Where-Object { $ids -contains $_.Current.ProcessId -and $_.Current.Name })
if (!$windows.Count) { @{ok=$false;missing=$true} | ConvertTo-Json -Compress; exit }
$w = $windows[0]
if ($p.handle) {
 $w = $windows | Where-Object { "$($_.Current.NativeWindowHandle)" -eq $p.handle } | Select-Object -First 1
 if (!$w) { @{ok=$false;error='That browser window has closed.'} | ConvertTo-Json -Compress; exit }
}
if ($p.action -eq 'file-tab') {
 $condition = [System.Windows.Automation.PropertyCondition]::new($ae::ControlTypeProperty,[System.Windows.Automation.ControlType]::TabItem)
 $selector = [string]$p.tab
 if ($selector -match '^(first|second|third|[0-9]+(?:st|nd|rd|th)?)$' -or $selector -in @('active','current')) {
   $foreground = [BrowserWindow]::GetForegroundWindow().ToInt64()
   $activeWindow = $windows | Where-Object { $_.Current.NativeWindowHandle -eq $foreground } | Select-Object -First 1
   if ($activeWindow) { $w = $activeWindow }
   elseif (!$p.handle -and $windows.Count -gt 1) { throw 'Several Chrome windows are open. Give the tab title.' }
   $tabs = @($w.FindAll($scope::Descendants,$condition))
   if ($selector -notin @('active','current')) {
     $numbers = @{first=1;second=2;third=3}
     $number = if ($numbers.ContainsKey($selector)) { $numbers[$selector] } else { [int]($selector -replace '\D','') }
     if ($number -lt 1 -or $number -gt $tabs.Count) { throw 'Tab number not found' }
     $chosen = $tabs[$number - 1]
   }
 } else {
   $matchesFound = @(foreach ($win in $windows) {
     foreach ($tab in $win.FindAll($scope::Descendants,$condition)) {
       if ($tab.Current.Name -eq $selector) { @{window=$win;tab=$tab} }
     }
   })
   if ($matchesFound.Count -ne 1) { throw 'Tab name missing or ambiguous' }
   $w = $matchesFound[0].window
   $chosen = $matchesFound[0].tab
 }
}
$hw = [IntPtr]$w.Current.NativeWindowHandle
$result = @{ok=$true;handle="$hw";title=$w.Current.Name}
if ($p.action -eq 'list') {
 $condition = [System.Windows.Automation.PropertyCondition]::new($ae::ControlTypeProperty,[System.Windows.Automation.ControlType]::TabItem)
 $result.tabs = @(foreach ($win in $windows) { foreach ($tab in $win.FindAll($scope::Descendants,$condition)) { if ($tab.Current.Name) { $tab.Current.Name } } })
} else {
 if ([BrowserWindow]::IsIconic($hw)) { [void][BrowserWindow]::ShowWindow($hw,9) }
 [void][BrowserWindow]::SetForegroundWindow($hw)
 function CheckFocus { if ([BrowserWindow]::GetForegroundWindow() -ne $hw) { throw 'Browser focus changed. Please select the browser window and retry.' } }
 CheckFocus
 if ($chosen) {
   $chosen.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select()
 }
 if ($p.action -in @('tab','navigate','file-tab')) {
  if ($p.action -ne 'file-tab') { [System.Windows.Forms.SendKeys]::SendWait('^t') }
  if ($p.action -in @('navigate','file-tab')) {
   Start-Sleep -Milliseconds 140
   CheckFocus
   [System.Windows.Forms.SendKeys]::SendWait('^l')
   $keys = $p.url -replace '([+^%~(){}\[\]])','{$1}'
   CheckFocus
   [System.Windows.Forms.SendKeys]::SendWait($keys)
   CheckFocus
   [System.Windows.Forms.SendKeys]::SendWait('{ENTER}')
  }
 }
}
$result | ConvertTo-Json -Depth 3 -Compress
`;

export async function browserWindow(browser: WindowBrowser, action: BrowserWindowAction, handle?: string, url?: string, signal?: AbortSignal, tab?: string): Promise<WindowResult> {
  if (process.platform !== 'win32') return { ok: false, error: 'Desktop browser control requires Windows.' };
  if (action === 'navigate' && (!url || !/^https?:\/\//i.test(url))) throw new Error('A web address is required.');
  if (action === 'file-tab' && (!url || !url.startsWith('file:///') || !tab)) throw new Error('A local file and a Chrome tab are required.');
  try {
    const { stdout } = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], {
      windowsHide: true, timeout: 12000, signal, env: { ...process.env, SAKHI_BROWSER_REQUEST: JSON.stringify({ browser, action, handle, url, tab }) },
    });
    return JSON.parse(stdout.trim());
  } catch {
    return { ok: false, error: action === 'file-tab' ? 'I could not verify that Chrome tab. Try its exact title or ask for a new Chrome tab.' : 'I could not verify the browser window. Select it and try again.' };
  }
}

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { focusApp, typeTextIntoApp, sendKey } from './desktopControl.js';
import { controlGenericApp } from './desktopControl.js';

const execFileAsync = promisify(execFile);

/**
 * Working INSIDE another app's window: find a button, tab, link or text box
 * by what it says, and use it — "go to Projects in Claude", "type hello in
 * Claude's chat box".
 *
 * Windows UI Automation does this without screen coordinates, so it keeps
 * working when a window moves or is resized. Chromium- and Electron-based
 * apps (Claude, VS Code, Slack, Discord, Chrome…) only build their
 * accessibility tree once an assistive tool asks for it, so the render
 * windows are sent WM_GETOBJECT first — the same request a screen reader
 * makes — which switches their tree on.
 *
 * Everything runs through powershell.exe with the script passed as one
 * argument and all user text embedded as a single-quoted literal, so nothing
 * the user says is ever evaluated.
 */

const IS_WIN = process.platform === 'win32';

const lit = (s: string) => `'${String(s).replace(/'/g, "''")}'`;

/** Shared prologue: find the app's main window and wake its accessibility tree. */
function prologue(app: string, foregroundPid?: number): string {
  return `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class SkUia {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  public static uint ForegroundPid() { uint pid; GetWindowThreadProcessId(GetForegroundWindow(), out pid); return pid; }
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  public static int Wake(IntPtr top) {
    int n = 0;
    EnumChildWindows(top, (h, l) => {
      var sb = new StringBuilder(256);
      GetClassName(h, sb, 256);
      if (sb.ToString().StartsWith("Chrome_RenderWidgetHostHWND")) {
        IntPtr r;
        SendMessageTimeout(h, 0x003D, IntPtr.Zero, new IntPtr(-4), 2, 500, out r);
        n++;
      }
      return true;
    }, IntPtr.Zero);
    return n;
  }
  public static void Click(int x, int y) {
    SetCursorPos(x, y);
    mouse_event(0x02, 0, 0, 0, UIntPtr.Zero);
    mouse_event(0x04, 0, 0, 0, UIntPtr.Zero);
  }
}
"@ -ErrorAction SilentlyContinue
$app = ${lit(app)}
$proc = Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and ($_.ProcessName -like "*$app*" -or $_.MainWindowTitle -like "*$app*") } | Select-Object -First 1
if (-not $proc) { @{ ok = $false; error = "no open window for $app" } | ConvertTo-Json -Compress; exit }
$h = $proc.MainWindowHandle
${foregroundPid === undefined ? '' : `if ([SkUia]::ForegroundPid() -ne ${foregroundPid}) { throw 'Foreground application changed' }; $h = [SkUia]::GetForegroundWindow()`}
$woke = [SkUia]::Wake($h)
if ($woke -gt 0) { Start-Sleep -Milliseconds 450 }
$root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
$CT = [System.Windows.Automation.ControlType]
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
# A Chromium tree switched on just now is built asynchronously: until it is,
# only the title-bar buttons exist. Give it a moment, a few times.
# Re-read until the element count stops growing (at most ~2.5s).
$tries = 0
$prev = -1
while ($woke -gt 0 -and $all.Count -ne $prev -and $tries -lt 4) {
  $prev = $all.Count
  Start-Sleep -Milliseconds 600
  $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
  $tries++
}
`;
}

async function runPs(script: string, timeout = 20_000, signal?: AbortSignal): Promise<any> {
  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', script],
    { windowsHide: true, timeout, signal, maxBuffer: 8 * 1024 * 1024 }
  );
  const line = stdout.trim().split(/\r?\n/).filter(Boolean).pop() ?? '';
  try { return JSON.parse(line); } catch { return { ok: false, error: line.slice(0, 300) || 'no output' }; }
}

/** Opens the app if it is not already running, and brings it to the front. */
async function ensureApp(app: string): Promise<{ ok: boolean; error?: string }> {
  const f = await focusApp(app);
  if (f.success) return { ok: true };
  const r = await controlGenericApp(app, 'focus');
  if (!r.success) return { ok: false, error: r.message };
  /* A freshly launched app needs a moment to draw its window. */
  await new Promise((res) => setTimeout(res, 2500));
  await focusApp(app);
  return { ok: true };
}

export interface UiElement { name: string; type: string }

/** What can be clicked or typed into in an app — for the model to look before acting. */
export async function listElements(app: string, opts: { focus?: boolean; foregroundPid?: number; signal?: AbortSignal; includeText?: boolean } = {}): Promise<{ ok: boolean; elements?: UiElement[]; error?: string }> {
  if (opts.foregroundPid !== undefined && (!Number.isInteger(opts.foregroundPid) || opts.foregroundPid <= 0)) return { ok: false, error: 'Invalid foreground process.' };
  if (!IS_WIN) return { ok: false, error: 'In-app control is available on Windows only.' };
  if (opts.focus !== false) {
    const opened = await ensureApp(app);
    if (!opened.ok) return { ok: false, error: opened.error };
  }
  const script = prologue(app, opts.foregroundPid) + `
$want = @('Button','Hyperlink','ListItem','MenuItem','TabItem','TreeItem','Edit','Document','CheckBox','ComboBox','RadioButton')
${opts.includeText ? "$want += 'Text'" : ''}
$seen = @{}
$out = New-Object System.Collections.ArrayList
foreach ($e in $all) {
  try {
    $n = $e.Current.Name
    $t = $e.Current.ControlType.ProgrammaticName -replace 'ControlType.', ''
    if (-not $n -or $n.Length -gt ${opts.includeText ? 2000 : 80} -or $e.Current.IsOffscreen) { continue }
    if ($want -notcontains $t) { continue }
    $k = "$t|$n"
    if ($seen.ContainsKey($k)) { continue }
    $seen[$k] = 1
    [void]$out.Add(@{ name = $n; type = $t })
    if ($out.Count -ge 80) { break }
  } catch {}
}
@{ ok = $true; elements = $out } | ConvertTo-Json -Compress -Depth 4
`;
  return runPs(script, 20_000, opts.signal);
}

/**
 * Clicks the element whose visible name best matches `target` — exact match
 * first, then starts-with, then contains; buttons, links and tabs are
 * preferred over plain text. Invoke/Select patterns are used where the
 * element supports them, a real click at its centre otherwise.
 */
export async function clickElement(app: string, target: string): Promise<{ ok: boolean; clicked?: string; type?: string; error?: string; candidates?: string[] }> {
  if (!IS_WIN) return { ok: false, error: 'In-app control is available on Windows only.' };
  const opened = await ensureApp(app);
  if (!opened.ok) return { ok: false, error: opened.error };
  const script = prologue(app) + `
$target = ${lit(target)}.ToLower().Trim()
$pref = @{ 'Button' = 5; 'Hyperlink' = 5; 'TabItem' = 5; 'ListItem' = 4; 'MenuItem' = 4; 'TreeItem' = 4; 'Text' = 1 }
$best = $null; $bestScore = 0
$names = New-Object System.Collections.ArrayList
foreach ($e in $all) {
  try {
    if ($e.Current.IsOffscreen) { continue }
    $n = $e.Current.Name
    if (-not $n) { continue }
    $ln = $n.ToLower().Trim()
    $t = $e.Current.ControlType.ProgrammaticName -replace 'ControlType.', ''
    $score = 0
    if ($ln -eq $target) { $score = 30 }
    elseif ($ln.StartsWith($target)) { $score = 20 }
    elseif ($ln.Contains($target)) { $score = 10 }
    elseif ($target.Contains($ln) -and $ln.Length -ge 3) { $score = 6 }
    if ($score -eq 0) { continue }
    if ($pref.ContainsKey($t)) { $score += $pref[$t] }
    if ($score -gt $bestScore) { $best = $e; $bestScore = $score }
    if ($names.Count -lt 12) { [void]$names.Add("$n ($t)") }
  } catch {}
}
if (-not $best) { @{ ok = $false; error = "nothing named '$target' is visible"; candidates = $names } | ConvertTo-Json -Compress; exit }
$name = $best.Current.Name
$type = $best.Current.ControlType.ProgrammaticName -replace 'ControlType.', ''
$done = $false
try { $best.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); $done = $true } catch {}
if (-not $done) { try { $best.GetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern).Select(); $done = $true } catch {} }
if (-not $done) { try { $best.GetCurrentPattern([System.Windows.Automation.ExpandCollapsePattern]::Pattern).Expand(); $done = $true } catch {} }
if (-not $done) {
  $r = $best.Current.BoundingRectangle
  if ($r.Width -gt 0) { [SkUia]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2)); $done = $true }
}
@{ ok = $done; clicked = $name; type = $type } | ConvertTo-Json -Compress
`;
  return runPs(script);
}

/**
 * Types into an app's text box: its chat input, search box or editor.
 *
 * Picks the editable element that best fits `field` when one is named
 * ("search", "message"), otherwise the lowest one on screen — in chat apps
 * the composer is at the bottom. Focuses it, types, and presses Enter when
 * `submit` is set.
 */
export async function typeInto(
  app: string,
  text: string,
  opts: { field?: string; submit?: boolean } = {}
): Promise<{ ok: boolean; field?: string; error?: string }> {
  if (!IS_WIN) {
    await typeTextIntoApp(text, app);
    if (opts.submit) await sendKey('enter');
    return { ok: true };
  }
  const opened = await ensureApp(app);
  if (!opened.ok) return { ok: false, error: opened.error };
  const script = prologue(app) + `
$field = ${lit(opts.field ?? '')}.ToLower()
$hint = 'message|prompt|chat|reply|write|ask|type|search|compose|input|talk'
$best = $null; $bestScore = -1
foreach ($e in $all) {
  try {
    $t = $e.Current.ControlType
    if ($t -ne $CT::Edit -and $t -ne $CT::Document) { continue }
    if ($e.Current.IsOffscreen -or -not $e.Current.IsEnabled -or -not $e.Current.IsKeyboardFocusable -or $e.Current.IsPassword) { continue }
    $label = ($e.Current.Name + ' ' + $e.Current.HelpText + ' ' + $e.Current.AutomationId).ToLower()
    if ($field -and -not $label.Contains($field)) { continue }
    $r = $e.Current.BoundingRectangle
    if ($r.Width -lt 40) { continue }
    $score = [int]($r.Y / 10)
    if ($field -and $label.Contains($field)) { $score += 10000 }
    elseif ($label -match $hint) { $score += 2000 }
    if ($t -eq $CT::Edit) { $score += 50 }
    if ($score -gt $bestScore) { $best = $e; $bestScore = $score }
  } catch {}
}
if (-not $best) { @{ ok = $false; error = 'no text box found' } | ConvertTo-Json -Compress; exit }
try { $best.SetFocus() } catch {
  $r = $best.Current.BoundingRectangle
  [SkUia]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
}
@{ ok = $true; field = $best.Current.Name } | ConvertTo-Json -Compress
`;
  const found = await runPs(script);
  if (!found.ok) {
    return { ok: false, error: found.error || 'no text box found' };
  }
  await new Promise((r) => setTimeout(r, 150));
  await typeTextIntoApp(text);
  if (opts.submit) {
    await new Promise((r) => setTimeout(r, 120));
    await sendKey('enter');
  }
  return { ok: true, field: found.field || 'text box' };
}

/**
 * Presses one button, found by its exact name, in the window in front — and
 * only if exactly one enabled, visible button has that name. For the autopilot
 * (remote/autopilot.ts), which calls it only after the gateway allowed this
 * exact press. No fuzzy matching, no coordinates.
 */
export async function invokeExact(app: string, foregroundPid: number, name: string, signal?: AbortSignal): Promise<{ ok: boolean; error?: string }> {
  if (!IS_WIN) return { ok: false, error: 'In-app control is available on Windows only.' };
  if (!Number.isInteger(foregroundPid) || foregroundPid <= 0) return { ok: false, error: 'Invalid foreground process.' };
  const script = prologue(app, foregroundPid) + `
$target = ${lit(name)}
$hits = @($all | Where-Object { try { (-not $_.Current.IsOffscreen) -and $_.Current.IsEnabled -and ($_.Current.Name -ceq $target) -and ($_.Current.ControlType.ProgrammaticName -match 'Button') } catch { $false } })
if ($hits.Count -ne 1) { @{ ok = $false; error = "$($hits.Count) buttons have exactly that name" } | ConvertTo-Json -Compress; exit }
try { $hits[0].GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); @{ ok = $true } | ConvertTo-Json -Compress }
catch { @{ ok = $false; error = 'the button cannot be invoked' } | ConvertTo-Json -Compress }
`;
  return runPs(script, 15_000, signal);
}

/**
 * Focuses an editable control in the active foreground window (by field label
 * or primary search/input box), types `text`, and optionally presses Enter.
 */
export async function typeIntoForeground(
  text: string,
  opts: { field?: string; submit?: boolean; directIfFocused?: boolean } = {}
): Promise<{ ok: boolean; window?: string; field?: string; error?: string }> {
  if (!IS_WIN) {
    await typeTextIntoApp(text);
    if (opts.submit) await sendKey('enter');
    return { ok: true };
  }
  if (opts.directIfFocused && !opts.field) {
    try {
      const { inputHelper } = await import('../remote/inputHelper.js');
      if (inputHelper.available()) {
        const raw = await inputHelper.send('F', 1000);
        const f = JSON.parse(raw);
        if (f?.editable && !f?.password) {
          await typeTextIntoApp(text);
          if (opts.submit) {
            await new Promise((r) => setTimeout(r, 90));
            await sendKey('enter');
          }
          return { ok: true, field: f.name || 'focused box' };
        }
      }
    } catch {}
  }
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class SkUiaFg {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
  [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, UIntPtr e);
  public delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr p, EnumProc cb, IntPtr l);
  [DllImport("user32.dll")] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, IntPtr w, IntPtr l, uint f, uint t, out IntPtr r);
  public static string Title(IntPtr h) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); return sb.ToString(); }
  public static int Wake(IntPtr top) {
    int n = 0;
    EnumChildWindows(top, (h, l) => {
      var sb = new StringBuilder(256);
      GetClassName(h, sb, 256);
      if (sb.ToString().StartsWith("Chrome_RenderWidgetHostHWND")) {
        IntPtr r;
        SendMessageTimeout(h, 0x003D, IntPtr.Zero, new IntPtr(-4), 2, 300, out r);
        n++;
      }
      return true;
    }, IntPtr.Zero);
    return n;
  }
  public static void Click(int x, int y) {
    SetCursorPos(x, y);
    mouse_event(0x02, 0, 0, 0, UIntPtr.Zero);
    mouse_event(0x04, 0, 0, 0, UIntPtr.Zero);
  }
}
"@ -ErrorAction SilentlyContinue
$h = [SkUiaFg]::GetForegroundWindow()
if ($h -eq [IntPtr]::Zero) { @{ ok = $false; error = 'no active foreground window' } | ConvertTo-Json -Compress; exit }
$winTitle = [SkUiaFg]::Title($h)
$woke = [SkUiaFg]::Wake($h)
if ($woke -gt 0) { Start-Sleep -Milliseconds 180 }
$root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
$CT = [System.Windows.Automation.ControlType]
$cond = New-Object System.Windows.Automation.OrCondition(
  (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $CT::Edit)),
  (New-Object System.Windows.Automation.OrCondition(
    (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $CT::ComboBox)),
    (New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ControlTypeProperty, $CT::Document))
  ))
)
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $cond)
$field = ${lit(opts.field ?? '')}.ToLower().Trim()
$hint = 'search|find|query|address|url|message|chat|prompt|reply|write|ask|compose|input|type'
$best = $null; $bestScore = -1
foreach ($e in $all) {
  try {
    if ($e.Current.IsOffscreen -or -not $e.Current.IsEnabled -or -not $e.Current.IsKeyboardFocusable -or $e.Current.IsPassword) { continue }
    $r = $e.Current.BoundingRectangle
    if ($r.Width -lt 40 -or $r.Height -lt 10) { continue }
    $name = ($e.Current.Name + ' ' + $e.Current.HelpText + ' ' + $e.Current.AutomationId).ToLower()
    if ($field -and -not $name.Contains($field)) { continue }
    $score = 100
    if ($field -and $name.Contains($field)) { $score += 10000 }
    elseif ($name -match $hint) { $score += 2000 }
    if ($field -eq 'search' -and $r.Y -lt 320) { $score += 500 }
    elseif (-not $field) { $score += [int]($r.Y / 10) }
    if ($e.Current.ControlType -eq $CT::Edit) { $score += 50 }
    if ($score -gt $bestScore) { $best = $e; $bestScore = $score }
  } catch {}
}
if (-not $best) { @{ ok = $false; window = $winTitle; error = 'no editable field found in current window' } | ConvertTo-Json -Compress; exit }
try { $best.SetFocus() } catch {
  $r = $best.Current.BoundingRectangle
  [SkUiaFg]::Click([int]($r.X + $r.Width / 2), [int]($r.Y + $r.Height / 2))
}
@{ ok = $true; window = $winTitle; field = ($best.Current.Name ? $best.Current.Name : 'input box') } | ConvertTo-Json -Compress
`;
  const found = await runPs(script, 8_000);
  if (!found.ok) return { ok: false, window: found.window, error: found.error || 'no editable field found' };
  await new Promise((r) => setTimeout(r, 90));
  await typeTextIntoApp(text);
  if (opts.submit) {
    await new Promise((r) => setTimeout(r, 90));
    await sendKey('enter');
  }
  return { ok: true, window: found.window, field: found.field };
}

/**
 * Fast snapshot of visible UI controls & labels in the active foreground window,
 * enabling text-only local models and screen queries to know what is on screen.
 */
export async function listForegroundSummary(): Promise<{ ok: boolean; window?: string; items?: string[] }> {
  if (!IS_WIN) return { ok: false };
  const script = `
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
Add-Type -TypeDefinition @"
using System;
using System.Text;
using System.Runtime.InteropServices;
public class SkUiaSum {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  public static string Title(IntPtr h) { var sb = new StringBuilder(256); GetWindowText(h, sb, 256); return sb.ToString(); }
}
"@ -ErrorAction SilentlyContinue
$h = [SkUiaSum]::GetForegroundWindow()
if ($h -eq [IntPtr]::Zero) { @{ ok = $false } | ConvertTo-Json -Compress; exit }
$title = [SkUiaSum]::Title($h)
$root = [System.Windows.Automation.AutomationElement]::FromHandle($h)
$all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, [System.Windows.Automation.Condition]::TrueCondition)
$want = @('Button','Hyperlink','TabItem','Edit','Document','MenuItem','Text','ListItem')
$seen = @{}
$items = New-Object System.Collections.ArrayList
foreach ($e in $all) {
  try {
    if ($e.Current.IsOffscreen) { continue }
    $n = $e.Current.Name
    if (-not $n -or $n.Length -gt 120) { continue }
    $t = $e.Current.ControlType.ProgrammaticName -replace 'ControlType.', ''
    if ($want -notcontains $t) { continue }
    $k = "$t|$n"
    if ($seen.ContainsKey($k)) { continue }
    $seen[$k] = 1
    [void]$items.Add("$n [$t]")
    if ($items.Count -ge 35) { break }
  } catch {}
}
@{ ok = $true; window = $title; items = $items } | ConvertTo-Json -Compress -Depth 3
`;
  return runPs(script, 4500);
}

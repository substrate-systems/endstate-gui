# Writes one line for each window that comes up on the desktop, with a picture of the desktop, until the file STOP is there.
# A console that an app opens for a moment is what a person sees and no page of the app says.
param([Parameter(Mandatory)][string]$Out)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force $Out | Out-Null
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
public static class Desk {
  delegate bool Each(IntPtr window, IntPtr more);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each each, IntPtr more);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr window);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr window, StringBuilder text, int most);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr window, StringBuilder text, int most);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr window, out uint process);
  [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr window, out Box box);
  [StructLayout(LayoutKind.Sequential)] struct Box { public int Left, Top, Right, Bottom; }
  public class Window { public long Id; public uint Process; public string Class; public string Title; public int X, Y, Width, Height; }
  public static List<Window> Now() {
    var found = new List<Window>();
    EnumWindows((window, more) => {
      Box box;
      if (!IsWindowVisible(window) || !GetWindowRect(window, out box) || box.Right - box.Left < 2 || box.Bottom - box.Top < 2) return true;
      var title = new StringBuilder(300); var kind = new StringBuilder(300); uint process;
      GetWindowText(window, title, 300); GetClassName(window, kind, 300); GetWindowThreadProcessId(window, out process);
      found.Add(new Window { Id = window.ToInt64(), Process = process, Class = kind.ToString(), Title = title.ToString(), X = box.Left, Y = box.Top, Width = box.Right - box.Left, Height = box.Bottom - box.Top });
      return true;
    }, IntPtr.Zero);
    return found;
  }
}
'@
$log = Join-Path $Out 'windows.jsonl'
$seen = @{}
$pictures = 0
$isFirst = $true
while (-not (Test-Path (Join-Path $Out 'STOP'))) {
  $now = [Desk]::Now()
  $ids = @{}
  foreach ($window in $now) {
    $ids[$window.Id] = $true
    if ($seen.ContainsKey($window.Id)) { continue }
    $seen[$window.Id] = $true
    $at = (Get-Date).ToUniversalTime()
    $picture = $null
    if (-not $isFirst -and $pictures -lt 80) {
      try {
        $screen = [System.Windows.Forms.Screen]::PrimaryScreen.Bounds
        $bitmap = New-Object System.Drawing.Bitmap $screen.Width, $screen.Height
        $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
        $graphics.CopyFromScreen($screen.Location, [System.Drawing.Point]::Empty, $screen.Size)
        $picture = "desktop-$($at.ToString('HHmmss-fff')).png"
        $bitmap.Save((Join-Path $Out $picture), [System.Drawing.Imaging.ImageFormat]::Png)
        $graphics.Dispose(); $bitmap.Dispose()
        $pictures++
      } catch { $picture = "no picture: $($_.Exception.Message)" }
    }
    $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$($window.Process)" -ErrorAction SilentlyContinue
    $parent = if ($owner) { Get-CimInstance Win32_Process -Filter "ProcessId=$($owner.ParentProcessId)" -ErrorAction SilentlyContinue }
    [ordered]@{
      at = $at.ToString('o'); before = $isFirst; class = $window.Class; title = $window.Title; process = $owner.Name; command = $owner.CommandLine; parent = $parent.Name
      x = $window.X; y = $window.Y; width = $window.Width; height = $window.Height; picture = $picture
    } | ConvertTo-Json -Compress | Add-Content -Encoding utf8 $log
  }
  # The system gives the number of a closed window to a new one.
  foreach ($id in @($seen.Keys)) { if (-not $ids.ContainsKey($id)) { $seen.Remove($id) } }
  $isFirst = $false
  Start-Sleep -Milliseconds 80
}

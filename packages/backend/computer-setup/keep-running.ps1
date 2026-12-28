# Keeps Eva's Linux running while the person is signed in, and the computer
# awake while it is plugged in. When the person removes the computer in Eva,
# this deletes everything that the setup made.
$env:WSL_UTF8 = '1'
$folder = Join-Path $env:LOCALAPPDATA 'Eva'
$lidFile = Join-Path $folder 'lid'
$wsl = Join-Path $env:ProgramFiles 'WSL\wsl.exe'
$disk = Join-Path $folder 'disk\ext4.vhdx'
$shrunk = Join-Path $folder 'shrunk'
$removed = 42
$shrink = 43

$onlyOne = New-Object Threading.Mutex($false, 'EvaKeepRunning')
if (-not $onlyOne.WaitOne(0)) { exit }

Add-Type -AssemblyName System.Windows.Forms
Add-Type -Namespace Eva -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
$allowSleep = [uint32]2147483648
$stayAwake = [uint32]2147483649

function Remove-Eva {
  & $wsl --unregister Eva
  if (Test-Path $lidFile) {
    powercfg.exe /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION (Get-Content $lidFile)
    powercfg.exe /setactive SCHEME_CURRENT
  }
  Remove-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run' 'Eva' -ErrorAction SilentlyContinue
  Remove-Item $folder -Recurse -Force
}

# The disk file of Linux grows and never gets smaller by itself. Linux asks for this
# when much of the file is free and no chat is awake.
function Compress-Disk {
  & $wsl --terminate Eva
  & $wsl --manage Eva --compact
  Set-Content $shrunk $(if ($LASTEXITCODE -eq 0) { '0' } else { '' })
}

# Linux counts from this size, and does not ask when there is none. For a week after a
# try it counts from zero. When the try failed, for example with an old WSL, it rests.
function Get-DiskSize {
  if ((Test-Path $shrunk) -and (Get-Item $shrunk).LastWriteTime -gt (Get-Date).AddDays(-7)) { return Get-Content $shrunk }
  (Get-Item $disk).Length
}

while ($true) {
  $eva = Start-Process $wsl -ArgumentList "-d Eva -u root --exec /usr/local/bin/eva-run $(Get-DiskSize)" -NoNewWindow -PassThru
  $null = $eva.Handle
  do {
    $pluggedIn = [Windows.Forms.SystemInformation]::PowerStatus.PowerLineStatus -ne 'Offline'
    $null = [Eva.Power]::SetThreadExecutionState($(if ($pluggedIn) { $stayAwake } else { $allowSleep }))
  } until ($eva.WaitForExit(30000))
  if ($eva.ExitCode -eq $removed) { Remove-Eva; exit }
  if ($eva.ExitCode -eq $shrink) { Compress-Disk }
  Start-Sleep 10
}

# Runs the real Windows setup on this computer, against a fake Eva. It checks
# that Eva starts, comes back after a stop, and leaves nothing after a removal.
$ErrorActionPreference = 'Stop'
$env:WSL_UTF8 = '1'
$server = Join-Path $PSScriptRoot 'fakeEva.ts'
$address = (Find-NetRoute -RemoteIPAddress '1.1.1.1')[0].IPAddress
$site = "http://${address}:8787"
$folder = Join-Path $env:LOCALAPPDATA 'Eva'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'

function Get-State { Invoke-RestMethod "$site/state" }

function Wait-Until([string]$what, [int]$seconds, [scriptblock]$test) {
  $end = (Get-Date).AddSeconds($seconds)
  while (-not (& $test)) {
    if ((Get-Date) -gt $end) {
      Get-State | ConvertTo-Json | Write-Host
      wsl.exe -l -v
      wsl.exe -d Eva -u root --exec sh -c 'tail -n 40 /var/log/dockerd.log; docker ps -a; docker logs --tail 30 eva'
      throw "Not in time: $what"
    }
    Start-Sleep 2
  }
  Write-Host "OK: $what"
}

function Invoke-Setup([string]$letter = 'a') {
  $file = Join-Path $env:TEMP 'eva-setup.cmd'
  Set-Content $file "@$(bun $server $address command windows $letter)" -Encoding Ascii
  cmd.exe /c $file | Out-Host
  $LASTEXITCODE -eq 0
}

# Linux reaches the fake Eva through the firewall of this computer. The real Eva is on the internet.
$null = New-NetFirewallRule -DisplayName 'Fake Eva' -Direction Inbound -Protocol TCP -LocalPort 8787 -Action Allow
$fake = Start-Process bun -ArgumentList $server, $address -NoNewWindow -PassThru
try {
  Wait-Until 'the fake Eva answers' 30 { try { Get-State } catch { $false } }

  $watch = [Diagnostics.Stopwatch]::StartNew()
  if (-not (Invoke-Setup)) { throw 'The setup failed' }
  Wait-Until 'the runner starts and reaches Docker' 120 { (Get-State).starts.Count -eq 1 }
  Write-Host "Set up in $([int]$watch.Elapsed.TotalSeconds) seconds"
  $state = Get-State
  if ($state.starts[0] -ne '?docker=200&eva=true') { throw "The runner has no access: $($state.starts[0])" }
  $steps = ($state.progress | ConvertFrom-Json | ForEach-Object step) -join ','
  if ($steps -ne 'linux,docker,connect') { throw "Wrong steps: $steps" }
  if (-not (Get-ItemProperty $runKey).Eva) { throw 'Eva does not start with Windows' }

  $starts = (Get-State).starts.Count
  wsl.exe --terminate Eva
  Wait-Until 'the runner comes back after Linux stopped' 120 { (Get-State).starts.Count -gt $starts }

  $starts = (Get-State).starts.Count
  if (-not (Invoke-Setup)) { throw 'The second setup failed' }
  Wait-Until 'the setup can run again' 120 { (Get-State).starts.Count -gt $starts }

  if (Invoke-Setup 'b') { throw 'A second link replaced the first' }
  if ((Get-State).progress[-1] -notmatch 'already in Eva') { throw 'The refusal does not say why' }

  Invoke-RestMethod "$site/remove" -Method Post
  Wait-Until 'the folder is gone after the removal' 120 { -not (Test-Path $folder) }
  if ((wsl.exe -l -q) -contains 'Eva') { throw 'Linux is still there' }
  if ((Get-ItemProperty $runKey).Eva) { throw 'Eva still starts with Windows' }
  Write-Host 'OK: nothing is left'
} finally {
  Stop-Process $fake -Force
}

# Runs the real Windows setup on this computer, against three fake Evas. It checks
# that Eva starts, comes back after a stop and with a smaller disk file, that a second Eva does not disturb the
# first, and that nothing is left after the last removal, or after the uninstall
# command that works without Eva.
$ErrorActionPreference = 'Stop'
$env:WSL_UTF8 = '1'
$server = Join-Path $PSScriptRoot 'fakeEva.ts'
$address = (Find-NetRoute -RemoteIPAddress '1.1.1.1')[0].IPAddress
$folder = Join-Path $env:LOCALAPPDATA 'Eva'
$runKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Run'
$one = 8787
$two = 8788
$three = 8789

function Get-State([int]$eva) { Invoke-RestMethod "http://${address}:$eva/state" }
function Get-Starts([int]$eva) { (Get-State $eva).starts }
function Remove-Link([int]$eva) { Invoke-RestMethod "http://${address}:$eva/remove" -Method Post }

function Wait-Until([string]$what, [int]$seconds, [scriptblock]$test) {
  $end = (Get-Date).AddSeconds($seconds)
  while (-not (& $test)) {
    if ((Get-Date) -gt $end) {
      foreach ($eva in $one, $two, $three) { Get-State $eva | ConvertTo-Json | Write-Host }
      wsl.exe -l -v
      wsl.exe -d Eva -u root --exec sh -c 'tail -n 40 /var/log/dockerd.log; ls /eva; docker ps -a; for c in $(docker ps -aq); do docker logs --tail 30 $c; done'
      throw "Not in time: $what"
    }
    Start-Sleep 2
  }
  Write-Host "OK: $what"
}

function Invoke-Setup([int]$eva, [string]$letter = 'a') {
  $env:FAKE_EVA_PORT = $eva
  $file = Join-Path $env:TEMP 'eva-setup.cmd'
  Set-Content $file "@$(bun $server $address command windows $letter)" -Encoding Ascii
  cmd.exe /c $file | Out-Host
  $LASTEXITCODE -eq 0
}

function Get-Containers { wsl.exe -d Eva -u root --exec docker ps --format '{{.Names}}' }
function Assert-ChatRuns([string]$when) {
  if ((Get-Containers) -notcontains 'eva-chat') { throw "The chat stopped: $when" }
  Write-Host "OK: the chat still runs $when"
}

function Assert-NothingLeft([string]$after) {
  Wait-Until "the folder is gone after $after" 120 { -not (Test-Path $folder) }
  if ((wsl.exe -l -q) -contains 'Eva') { throw 'Linux is still there' }
  if ((Get-ItemProperty $runKey).Eva) { throw 'Eva still starts with Windows' }
  Write-Host "OK: nothing is left after $after"
}

# Linux reaches the fake Evas through the firewall of this computer. The real Eva is on the internet.
$null = New-NetFirewallRule -DisplayName 'Fake Eva' -Direction Inbound -Protocol TCP -LocalPort $one, $two, $three -Action Allow
$fakes = foreach ($eva in $one, $two, $three) {
  $env:FAKE_EVA_PORT = $eva
  Start-Process bun -ArgumentList $server, $address -NoNewWindow -PassThru
}
try {
  Wait-Until 'the fake Evas answer' 30 { try { (Get-State $one) -and (Get-State $two) -and (Get-State $three) } catch { $false } }

  $watch = [Diagnostics.Stopwatch]::StartNew()
  if (-not (Invoke-Setup $one)) { throw 'The setup failed' }
  Wait-Until 'the connector starts and reaches Docker' 120 { (Get-Starts $one) -eq 1 }
  Write-Host "Set up in $([int]$watch.Elapsed.TotalSeconds) seconds"
  $state = Get-State $one
  $steps = ($state.progress | ConvertFrom-Json | ForEach-Object step) -join ','
  if ($steps -ne 'linux,docker,connect') { throw "Wrong steps: $steps" }
  if (-not (Get-ItemProperty $runKey).Eva) { throw 'Eva does not start with Windows' }

  $starts = Get-Starts $one
  wsl.exe --terminate Eva
  Wait-Until 'the connector comes back after Linux stopped' 120 { (Get-Starts $one) -gt $starts }

  $disk = Join-Path $folder 'disk\ext4.vhdx'
  wsl.exe -d Eva -u root --exec sh -c 'dd if=/dev/urandom of=/big bs=1M count=3000 2>/dev/null; sync; rm /big; sync'
  $size = (Get-Item $disk).Length
  $starts = Get-Starts $one
  $watch.Restart()
  wsl.exe -d Eva -u root --exec sh -c 'test -s /eva/disk-size && touch /eva/shrink'
  if ($LASTEXITCODE -ne 0) { throw 'Linux does not know the size of its disk file' }
  Wait-Until 'the connector comes back after the disk file was made smaller' 300 { (Get-Starts $one) -gt $starts }
  $freed = [math]::Round(($size - (Get-Item $disk).Length) / 1GB, 1)
  Write-Host "The disk file is $freed GB smaller after $([int]$watch.Elapsed.TotalSeconds) seconds"
  if ($freed -lt 2) { throw 'The disk file did not get smaller' }

  $null = wsl.exe -d Eva -u root --exec docker run -d --name eva-chat node:24-slim sleep infinity
  $starts = Get-Starts $one
  if (-not (Invoke-Setup $one)) { throw 'The second setup failed' }
  Wait-Until 'the setup can run again' 120 { (Get-Starts $one) -gt $starts }
  Assert-ChatRuns 'after the setup ran again'

  if (Invoke-Setup $one 'b') { throw 'A second link to one Eva replaced the first' }
  if ((Get-State $one).progress[-1] -notmatch 'already linked') { throw 'The refusal does not say why' }

  $starts = Get-Starts $one
  if (Invoke-Setup $two 'c') { throw 'A setup that ended in a removal succeeded' }
  Assert-ChatRuns 'after another Eva was removed during its setup'
  if (-not (Invoke-Setup $two)) { throw 'The setup for another Eva failed' }
  Wait-Until 'the connector of another Eva starts' 120 { (Get-Starts $two) -eq 1 }
  Assert-ChatRuns 'after the setup for another Eva'
  if ((Get-Starts $one) -ne $starts) { throw 'Another Eva restarted the first connector' }

  Remove-Link $one
  Wait-Until 'only the connector of the other Eva is left' 60 { @(Get-Containers | Where-Object { $_ -like 'eva-link-*' }).Count -eq 1 }
  Start-Sleep 15
  Assert-ChatRuns 'after the removal of one Eva'
  if (-not (Test-Path $folder)) { throw 'The removal of one Eva undid the setup of the other' }

  $null = wsl.exe -d Eva -u root --exec docker rm -f eva-chat
  Remove-Link $two
  Assert-NothingLeft 'the last removal'

  if (-not (Invoke-Setup $three)) { throw 'The setup after a removal failed' }
  Wait-Until 'the connector runs after a new setup' 120 { (Get-Starts $three) -eq 1 }
  Invoke-Expression (bun $server $address uninstall windows)
  Assert-NothingLeft 'the uninstall command'
} finally {
  $fakes | Stop-Process -Force
}

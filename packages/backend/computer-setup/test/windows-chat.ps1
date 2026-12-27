# Sets this computer up with the real script, then runs a real chat with its own
# Docker in Eva's Linux, in a container like that of the connector. Before that it puts
# back the scripts from an older set-up, which the connector must repair.
$ErrorActionPreference = 'Stop'
$env:WSL_UTF8 = '1'
$server = Join-Path $PSScriptRoot 'fakeEva.ts'
$address = (Find-NetRoute -RemoteIPAddress '1.1.1.1')[0].IPAddress
$null = New-NetFirewallRule -DisplayName 'Fake Eva' -Direction Inbound -Protocol TCP -LocalPort 8787 -Action Allow
$fake = Start-Process bun -ArgumentList $server, $address -NoNewWindow -PassThru
try {
  Start-Sleep 5
  $file = Join-Path $env:TEMP 'eva-setup.cmd'
  Set-Content $file "@$(bun $server $address command windows)" -Encoding Ascii
  cmd.exe /c $file | Out-Host
  if ($LASTEXITCODE -ne 0) { throw 'The setup failed' }
  $waitForDocker = 'uname -r; until docker info >/dev/null 2>&1; do sleep 1; done; ps -o args | grep [d]ockerd'
  $run = '-v /var/run/docker.sock:/var/run/docker.sock -v /eva:/eva -v /root/chat-tests.mjs:/chat-tests.mjs -e EVA_SITE=https://eva-contract.example node:24-slim node /chat-tests.mjs computer' -split ' '
  wsl.exe -d Eva -u root --exec sh -c $waitForDocker
  cmd.exe /c 'wsl.exe -d Eva -u root --exec sh -c "cat >/root/chat-tests.mjs" < chat-tests.mjs'
  wsl.exe -d Eva -u root --exec sed -i 's/^start unshare.*/start dockerd/; /reboot/d' /usr/local/bin/eva-run
  wsl.exe -d Eva -u root --exec sed -i 's/enabled=true/enabled=false/' /etc/wsl.conf
  $keepRunning = Join-Path $env:LOCALAPPDATA 'Eva\keep-running.ps1'
  $newest = Get-Content $keepRunning -Raw
  Add-Content $keepRunning '# old'
  wsl.exe --terminate Eva
  Start-Sleep 15
  wsl.exe -d Eva -u root --exec sh -c $waitForDocker
  wsl.exe -d Eva -u root --exec docker run --name repair @run no-tests
  $waitForRepair = 'until [ -f /eva/interop ] && docker info >/dev/null 2>&1; do sleep 1; done'
  do { Start-Sleep 5; wsl.exe -d Eva -u root --exec sh -c $waitForRepair } until ($LASTEXITCODE -eq 0)
  wsl.exe -d Eva -u root --exec docker logs repair
  wsl.exe -d Eva -u root --exec grep '^start unshare' /usr/local/bin/eva-run
  if ($LASTEXITCODE -ne 0) { throw 'The connector did not repair the start of Docker' }
  if ((Get-Content $keepRunning -Raw) -ne $newest) { throw 'The connector did not repair the script on Windows' }
  wsl.exe -d Eva -u root --exec docker run --rm @run docker lifecycle control
  if ($LASTEXITCODE -ne 0) { throw 'The chat tests failed' }
} finally {
  $fake | Stop-Process -Force
}

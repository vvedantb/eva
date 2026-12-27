# Sets this computer up with the real script, then runs a real chat with its own
# Docker in Eva's Linux, in a container like that of the connector.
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
  wsl.exe -d Eva -u root --exec sh -c 'uname -r; until docker info >/dev/null 2>&1; do sleep 1; done'
  cmd.exe /c 'wsl.exe -d Eva -u root --exec sh -c "cat >/root/chat-tests.mjs" < chat-tests.mjs'
  wsl.exe -d Eva -u root --exec docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v /eva:/eva -v /root/chat-tests.mjs:/chat-tests.mjs -e EVA_SITE=https://eva-contract.example node:24-slim node /chat-tests.mjs computer docker lifecycle
  if ($LASTEXITCODE -ne 0) { throw 'The chat tests failed' }
} finally {
  $fake | Stop-Process -Force
}

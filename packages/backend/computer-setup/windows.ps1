# Links a Windows computer to Eva. Runs in Windows PowerShell 5.1, as the person
# who uses the computer. Safe to run again: each step skips what is there.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$env:WSL_UTF8 = '1'

$site = '__SITE__'
$token = '__TOKEN__'
$auth = @{ Authorization = "Bearer $token" }
$folder = Join-Path $env:LOCALAPPDATA 'Eva'
$restarted = Join-Path $folder 'restarted'
$lidFile = Join-Path $folder 'lid'
# Not the wsl.exe on the path: without WSL that one waits for a key press.
$wsl = Join-Path $env:ProgramFiles 'WSL\wsl.exe'
$archive = Join-Path $folder 'linux.tar.gz'
$minFreeGb = 20
# setupScript.ts ends the Linux part with this code when the computer is gone from Eva.
$expired = 42

$arch = (Get-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Control\Session Manager\Environment').PROCESSOR_ARCHITECTURE
if ($arch -eq 'ARM64') {
  $wslArch = 'arm64'; $linuxArch = 'aarch64'
  $linuxHash = 'ec3045bc27d4fdb0a6f4405f7f8a71058477832225c03f853f062e949d442964'
} else {
  $wslArch = 'x64'; $linuxArch = 'x86_64'
  $linuxHash = 'b1382140c8e6c1b83d2aa7a1e2f1ea96d049110e9e75f79ea64af63ec0fa5a53'
}
$wslInstaller = "https://github.com/microsoft/WSL/releases/download/3.0.5/wsl.3.0.5.0.$wslArch.msi"
$linux = "https://dl-cdn.alpinelinux.org/alpine/v3.25/releases/$linuxArch/alpine-minirootfs-3.25.1-$linuxArch.tar.gz"

function Send-Progress([string]$problem) {
  $body = @{ name = $env:COMPUTERNAME; step = $script:step; problem = $problem } | ConvertTo-Json
  try {
    $null = Invoke-RestMethod "$site/computer/progress" -Method Post -Headers $auth -ContentType 'application/json' -Body ([Text.Encoding]::UTF8.GetBytes($body))
  } catch { }
}

function Start-Step([string]$name, [string]$text) {
  $script:step = $name
  Write-Host "- $text"
  Send-Progress ''
}

# Native errors on stderr would end the script under 'Stop' in PowerShell 5.1.
function Invoke-Wsl {
  $ErrorActionPreference = 'Continue'
  & $wsl @args 2>&1 | ForEach-Object { "$_".Trim() } | Where-Object { $_ }
}

# With a hypervisor in use, Windows says that the processor has none to offer.
function Test-Virtualisation {
  if ((Get-CimInstance Win32_ComputerSystem).HypervisorPresent) { return $true }
  @((Get-CimInstance Win32_Processor).VirtualizationFirmwareEnabled) -contains $true
}

function Test-EvaLinux {
  $null = Invoke-Wsl -d Eva -u root --exec true
  $LASTEXITCODE -eq 0
}

# The computer can also be linked to another Eva, whose chats live in the same Linux.
function Get-EvaContainers {
  Invoke-Wsl -d Eva -u root --exec sh -c 'ls -A /var/lib/docker/containers 2>/dev/null'
}

function Test-KeepRunning {
  $mutex = $null
  if (-not [Threading.Mutex]::TryOpenExisting('EvaKeepRunning', [ref]$mutex)) { return $false }
  $mutex.Dispose()
  $true
}

function Get-Verified([string]$url, [string]$file, [string]$hash) {
  Invoke-WebRequest $url -OutFile $file -UseBasicParsing
  if ((Get-FileHash $file -Algorithm SHA256).Hash -ne $hash) { throw "The download of $url is damaged. Run the command again." }
}

function Install-Wsl {
  Write-Host '  Windows may need to restart after this. This window asks you first.'
  Write-Host '  Windows asks for permission now. Select Yes.'
  $elevated = @"
`$ErrorActionPreference = 'Stop'
`$ProgressPreference = 'SilentlyContinue'
try {
  dism.exe /online /enable-feature /featurename:VirtualMachinePlatform /all /norestart /quiet
  `$feature = `$LASTEXITCODE
  if (`$feature -ne 0 -and `$feature -ne 3010) { exit `$feature }
  `$file = Join-Path `$env:TEMP 'eva-wsl.msi'
  Invoke-WebRequest '$wslInstaller' -OutFile `$file -UseBasicParsing
  if ((Get-AuthenticodeSignature `$file).Status -ne 'Valid') { exit 2 }
  `$setup = Start-Process msiexec.exe -ArgumentList '/i', `$file, '/qn', '/norestart' -Wait -PassThru
  Remove-Item `$file -Force
  if (`$setup.ExitCode -ne 0) { exit `$setup.ExitCode }
  exit `$feature
} catch { exit 1 }
"@
  $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($elevated))
  try {
    $process = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $encoded
  } catch {
    throw 'Windows did not get permission to install. Run the command again and select Yes.'
  }
  if ($process.ExitCode -eq 0) { return $false }
  if ($process.ExitCode -eq 3010) { return $true }
  throw "Windows could not install WSL (code $($process.ExitCode)). Run Windows Update, then run the command again."
}

# Returns the reason when Linux could not start, and nothing when it did.
function Import-EvaLinux {
  $output = Invoke-Wsl --import Eva (Join-Path $folder 'disk') $archive --version 2
  if ($LASTEXITCODE -ne 0) { return "$output" }
  Remove-Item $archive -Force
}

# A new Windows account does not have these keys yet.
function Start-AtSignIn([string]$key, [string]$command) {
  $path = "HKCU:\Software\Microsoft\Windows\CurrentVersion\$key"
  if (-not (Test-Path $path)) { $null = New-Item $path -Force }
  Set-ItemProperty $path 'Eva' $command
}

# A letter, because an Enter that was pressed during the installation also counts
# as an answer. Without /f, a program with unsaved work can stop the restart.
function Restart-WhenAsked {
  Write-Host '  Save your work first. To do it later, close this window and choose Restart in Windows within a day.'
  do { $answer = Read-Host '  Type R and press Enter to restart now' } until ($answer -eq 'R')
  shutdown.exe /r /t 0
  if ($LASTEXITCODE -ne 0) { throw 'Windows did not restart. Restart it yourself. The setup then continues after you sign in.' }
}

function Restart-ToContinue {
  $setup = Join-Path $folder 'setup.ps1'
  Invoke-WebRequest "$site/computer/setup/windows" -Headers $auth -OutFile $setup -UseBasicParsing
  New-Item $restarted -ItemType File -Force | Out-Null
  Start-AtSignIn 'RunOnce' "powershell -ExecutionPolicy Bypass -File `"$setup`""
  Start-Step 'restart' 'Windows must restart. The setup continues by itself after you sign in.'
  Restart-WhenAsked
  exit
}

function Test-Restarted {
  if (-not (Test-Path $restarted)) { return $false }
  (Get-Item $restarted).LastWriteTime -lt (Get-CimInstance Win32_OperatingSystem).LastBootUpTime
}

function Install-EvaLinux {
  $hasWsl = Test-Path $wsl
  if ($hasWsl -and (Test-EvaLinux)) { return }
  Get-Verified $linux $archive $linuxHash
  $problem = 'WSL is not installed.'
  if ($hasWsl) {
    $problem = Import-EvaLinux
    if (-not $problem) { return }
  }
  if (Test-Restarted) {
    Remove-Item $restarted -Force
    throw "Linux did not start. $problem"
  }
  # The person signed out and in, or shut down, which Windows does not count as a restart.
  if (Test-Path $restarted) { Restart-ToContinue }
  if ((Install-Wsl) -or (Import-EvaLinux)) { Restart-ToContinue }
}

# The computer must work with its lid closed, but only while it is plugged in.
# keep-running.ps1 puts the old value back when the person removes the computer.
function Set-LidStaysAwake {
  if (Test-Path $lidFile) { return }
  $values = [regex]::Matches((powercfg.exe /qh SCHEME_CURRENT SUB_BUTTONS LIDACTION | Out-String), '0x[0-9a-fA-F]{8}')
  if ($values.Count -lt 2) { return }
  Set-Content $lidFile ([Convert]::ToInt32($values[$values.Count - 2].Value, 16))
  powercfg.exe /setacvalueindex SCHEME_CURRENT SUB_BUTTONS LIDACTION 0
  powercfg.exe /setactive SCHEME_CURRENT
}

function Start-Eva {
  $script = Join-Path $folder 'keep-running.ps1'
  Invoke-WebRequest "$site/computer/setup/keep-running" -Headers $auth -OutFile $script -UseBasicParsing
  $arguments = "--headless powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$script`""
  Start-AtSignIn 'Run' "conhost.exe $arguments"
  Start-Process conhost.exe -ArgumentList $arguments -WindowStyle Hidden
}

function Install-Eva {
  if ([Environment]::OSVersion.Version.Build -lt 19041) {
    throw 'This version of Windows is too old. Run Windows Update, then run the command again.'
  }
  if (-not (Test-Virtualisation)) {
    throw 'Virtualisation is off. Turn it on in the BIOS of this computer (its name is often Intel VT-x, AMD-V or SVM), then run the command again.'
  }
  $drive = Get-PSDrive ($env:LOCALAPPDATA.Substring(0, 1))
  if ($drive.Free / 1GB -lt $minFreeGb) { throw "This computer needs $minFreeGb GB of free disk space." }
  New-Item $folder -ItemType Directory -Force | Out-Null

  Start-Step 'linux' 'Setting up Linux'
  Install-EvaLinux

  Start-Step 'docker' 'Installing Docker'
  $output = Invoke-Wsl -d Eva -u root --exec sh -c "set -o pipefail; wget -qO- --header 'Authorization: Bearer $token' '$site/computer/setup/wsl' | sh"
  $code = $LASTEXITCODE
  if ($code -eq $expired -and -not (Get-EvaContainers)) {
    $null = Invoke-Wsl --unregister Eva
    Remove-Item $folder -Recurse -Force
  }
  if ($code -ne 0) { throw (($output | Select-Object -Last 3) -join ' ') }
  if (-not (Test-KeepRunning)) { $null = Invoke-Wsl --terminate Eva }

  Start-Step 'connect' 'Connecting to Eva'
  Set-LidStaysAwake
  Start-Eva
  Remove-Item $restarted -Force -ErrorAction SilentlyContinue
}

try {
  Install-Eva
  Write-Host ''
  Write-Host 'Done. Eva shows this computer as Online after some minutes.' -ForegroundColor Green
} catch {
  $problem = $_.Exception.Message
  Send-Progress $problem
  Write-Host ''
  Write-Host $problem -ForegroundColor Red
  if (-not $PSCommandPath) { exit 1 }
}
# After a restart Windows opened this window itself, and would close it at once.
if ($PSCommandPath) { $null = Read-Host 'Press Enter to close' }

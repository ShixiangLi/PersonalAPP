param(
  [ValidateSet('all', 'agent', 'web')]
  [string]$Target = 'all',
  [int]$AgentPort = 8787,
  [int]$WebPort = 5173,
  [string]$HostName = '0.0.0.0'
)

$ErrorActionPreference = 'Stop'

function Stop-PortProcess {
  param(
    [Parameter(Mandatory = $true)]
    [int]$Port
  )

  $connections = Get-NetTCPConnection -LocalPort $Port -ErrorAction SilentlyContinue |
    Where-Object { $_.State -in @('Listen', 'Established', 'Bound') -or $_.OwningProcess }

  $processIds = $connections |
    Select-Object -ExpandProperty OwningProcess -Unique |
    Where-Object { $_ -and $_ -ne $PID }

  foreach ($processId in $processIds) {
    try {
      $process = Get-Process -Id $processId -ErrorAction Stop
      Write-Host "Stopping PID $processId on port $Port ($($process.ProcessName))"
      Stop-Process -Id $processId -Force
    } catch {
      Write-Warning "Unable to stop PID $processId on port $Port`: $($_.Exception.Message)"
    }
  }
}

function Start-HiddenService {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Name,
    [Parameter(Mandatory = $true)]
    [string]$Command,
    [Parameter(Mandatory = $true)]
    [int]$Port
  )

  if (-not (Test-Path '.\logs')) {
    New-Item -Path '.\logs' -ItemType Directory | Out-Null
  }

  $timestamp = Get-Date -Format 'yyyyMMdd-HHmmss'
  $logPath = Join-Path (Resolve-Path '.\logs') "$Name-$timestamp.log"
  $arguments = @(
    '-NoProfile',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    "$Command *> '$logPath'"
  )

  $process = Start-Process -FilePath 'powershell' `
    -ArgumentList $arguments `
    -WorkingDirectory (Get-Location) `
    -WindowStyle Hidden `
    -PassThru

  Write-Host "Started $Name on port $Port, PID $($process.Id), log: $logPath"
}

function Wait-Port {
  param(
    [Parameter(Mandatory = $true)]
    [int]$Port,
    [string]$Path = '/',
    [int]$TimeoutSeconds = 20
  )

  $deadline = (Get-Date).AddSeconds($TimeoutSeconds)
  do {
    try {
      $uri = "http://127.0.0.1:$Port$Path"
      Invoke-WebRequest -Uri $uri -UseBasicParsing -TimeoutSec 2 | Out-Null
      Write-Host "Ready: $uri"
      return
    } catch {
      Start-Sleep -Milliseconds 500
    }
  } while ((Get-Date) -lt $deadline)

  Write-Warning "Port $Port did not respond within $TimeoutSeconds seconds."
}

$root = Resolve-Path (Join-Path $PSScriptRoot '..')
Set-Location $root

$env:PORT = [string]$AgentPort
$env:HOST = $HostName

if ($Target -in @('all', 'agent')) {
  Stop-PortProcess -Port $AgentPort
}

if ($Target -in @('all', 'web')) {
  Stop-PortProcess -Port $WebPort
}

Start-Sleep -Milliseconds 400

if ($Target -in @('all', 'agent')) {
  Start-HiddenService -Name 'agent-api' -Command 'npm run agent:dev' -Port $AgentPort
  Wait-Port -Port $AgentPort -Path '/api/health'
}

if ($Target -in @('all', 'web')) {
  Start-HiddenService -Name 'vite-web' -Command "npm run dev -- --host 0.0.0.0 --port $WebPort" -Port $WebPort
  Wait-Port -Port $WebPort
}

Write-Host ''
Write-Host 'Dev services restarted.'
if ($Target -in @('all', 'agent')) {
  Write-Host "Agent API: http://127.0.0.1:$AgentPort/api/health"
}
if ($Target -in @('all', 'web')) {
  Write-Host "Web app:   http://127.0.0.1:$WebPort"
}

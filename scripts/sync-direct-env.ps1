param(
  [string]$BaseUrl = "https://api.siliconflow.cn/v1",
  [string]$Model = "Qwen/Qwen3-32B"
)

$ErrorActionPreference = "Stop"

function Read-DotEnv($Path) {
  $map = [ordered]@{}
  if (Test-Path -LiteralPath $Path) {
    foreach ($line in Get-Content -LiteralPath $Path -Encoding UTF8) {
      if ($line -match '^\s*#' -or $line.Trim() -eq '') { continue }
      if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') {
        $map[$Matches[1]] = $Matches[2].Trim()
      }
    }
  }
  return $map
}

function Write-DotEnv($Path, [hashtable]$Updates) {
  $lines = @()
  $seen = @{}

  if (Test-Path -LiteralPath $Path) {
    foreach ($line in Get-Content -LiteralPath $Path -Encoding UTF8) {
      if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=') {
        $key = $Matches[1]
        if ($Updates.ContainsKey($key)) {
          $lines += "$key=$($Updates[$key])"
          $seen[$key] = $true
          continue
        }
      }
      $lines += $line
    }
  }

  foreach ($key in $Updates.Keys) {
    if (-not $seen.ContainsKey($key)) {
      $lines += "$key=$($Updates[$key])"
    }
  }

  Set-Content -LiteralPath $Path -Value $lines -Encoding UTF8
}

$apiKey = [Environment]::GetEnvironmentVariable("SILICONFLOW_API_KEY", "Process")
if (-not $apiKey) { $apiKey = [Environment]::GetEnvironmentVariable("SILICONFLOW_API_KEY", "User") }
if (-not $apiKey) { $apiKey = [Environment]::GetEnvironmentVariable("SILICONFLOW_API_KEY", "Machine") }

if (-not $apiKey) {
  throw "SILICONFLOW_API_KEY was not found in Process/User/Machine environment variables."
}

$rootEnv = ".env"
$mobileEnv = "mobile\.env"

$rootValues = Read-DotEnv $rootEnv
$mobileValues = Read-DotEnv $mobileEnv

Write-DotEnv $rootEnv @{
  VITE_DATA_SOURCE = "supabase"
  VITE_AGENT_PROVIDER = "direct"
  VITE_LLM_BASE_URL = $BaseUrl
  VITE_LLM_API_KEY = $apiKey
  VITE_LLM_MODEL = $Model
}

Write-DotEnv $mobileEnv @{
  EXPO_PUBLIC_AGENT_PROVIDER = "direct"
  EXPO_PUBLIC_LLM_BASE_URL = $BaseUrl
  EXPO_PUBLIC_LLM_API_KEY = $apiKey
  EXPO_PUBLIC_LLM_MODEL = $Model
  EXPO_PUBLIC_SUPABASE_URL = $mobileValues.EXPO_PUBLIC_SUPABASE_URL
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = $mobileValues.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  EXPO_PUBLIC_WORKSPACE_ID = $mobileValues.EXPO_PUBLIC_WORKSPACE_ID
  EXPO_PUBLIC_USER_ID = $mobileValues.EXPO_PUBLIC_USER_ID
}

Write-Host "Direct env synced. Key length:" $apiKey.Length
Write-Host "PC agent: direct, Mobile agent: direct, model:" $Model

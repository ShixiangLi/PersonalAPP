param(
  [ValidateSet('auto', 'proxy', 'direct')]
  [string]$Mode = 'auto',
  [int]$TimeoutSec = 25
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Net.Http

function Read-DotEnv {
  $path = Join-Path (Get-Location) '.env'
  $values = @{}
  if (-not (Test-Path $path)) { return $values }

  Get-Content -Encoding UTF8 $path | ForEach-Object {
    if ($_ -match '^\s*#') { return }
    if ($_ -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$') {
      $key = $Matches[1]
      $value = $Matches[2].Trim().Trim('"').Trim("'")
      $values[$key] = $value
    }
  }

  return $values
}

function Sanitize-Text([string]$Text) {
  if ($null -eq $Text) { return $null }
  return ($Text -replace 'sk-[A-Za-z0-9_-]+', 'sk-***') -replace 'Bearer\s+[^"\s}]+', 'Bearer ***'
}

function Mask-Key([string]$Key) {
  if ([string]::IsNullOrWhiteSpace($Key)) { return 'missing' }
  $head = $Key.Substring(0, [Math]::Min(3, $Key.Length))
  $tailLength = [Math]::Min(4, $Key.Length)
  $tail = $Key.Substring($Key.Length - $tailLength, $tailLength)
  return "$head***$tail (length=$($Key.Length))"
}

function Get-WindowsProxy {
  try {
    $settings = Get-ItemProperty -Path 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Internet Settings'
    if ($settings.ProxyEnable -ne 1 -or [string]::IsNullOrWhiteSpace($settings.ProxyServer)) {
      return $null
    }

    $server = [string]$settings.ProxyServer
    if ($server -match 'https=([^;]+)') { $server = $Matches[1] }
    elseif ($server -match 'http=([^;]+)') { $server = $Matches[1] }
    if ($server -notmatch '^https?://') { $server = "http://$server" }
    return $server
  } catch {
    return $null
  }
}

function Invoke-JsonRequest {
  param(
    [string]$Label,
    [string]$Url,
    [string]$Method,
    [object]$Body,
    [string]$ApiKey,
    [bool]$UseProxy,
    [string]$ProxyUrl,
    [int]$TimeoutSec
  )

  $handler = [System.Net.Http.HttpClientHandler]::new()
  $handler.UseProxy = $UseProxy
  if ($UseProxy -and -not [string]::IsNullOrWhiteSpace($ProxyUrl)) {
    $handler.Proxy = [System.Net.WebProxy]::new($ProxyUrl)
  }

  $client = [System.Net.Http.HttpClient]::new($handler)
  $client.Timeout = [TimeSpan]::FromSeconds($TimeoutSec)

  $request = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::$Method, $Url)
  $request.Headers.Authorization = [System.Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $ApiKey)
  $request.Headers.TryAddWithoutValidation('Accept', 'application/json') | Out-Null

  if ($null -ne $Body) {
    $json = $Body | ConvertTo-Json -Depth 20 -Compress
    $request.Content = [System.Net.Http.StringContent]::new($json, [System.Text.Encoding]::UTF8, 'application/json')
  }

  $started = Get-Date
  try {
    $response = $client.SendAsync($request).GetAwaiter().GetResult()
    $text = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    $parsed = $null
    if (-not [string]::IsNullOrWhiteSpace($text)) {
      try { $parsed = $text | ConvertFrom-Json } catch { $parsed = Sanitize-Text $text }
    }
    if ($Label -eq 'GET /models' -and $parsed -and $parsed.data) {
      $parsed = [pscustomobject]@{
        object = $parsed.object
        modelCount = @($parsed.data).Count
        sampleModels = @($parsed.data | Select-Object -First 10 | ForEach-Object { $_.id })
      }
    }

    return [pscustomobject]@{
      label = $Label
      url = $Url
      ok = $response.IsSuccessStatusCode
      status = [int]$response.StatusCode
      reasonPhrase = $response.ReasonPhrase
      elapsedMs = [int]((Get-Date) - $started).TotalMilliseconds
      body = $parsed
    }
  } catch {
    $inner = $_.Exception
    while ($inner.InnerException) { $inner = $inner.InnerException }
    return [pscustomobject]@{
      label = $Label
      url = $Url
      ok = $false
      status = $null
      elapsedMs = [int]((Get-Date) - $started).TotalMilliseconds
      networkError = Sanitize-Text $_.Exception.Message
      rootCause = Sanitize-Text $inner.Message
      errorType = $inner.GetType().FullName
    }
  } finally {
    $client.Dispose()
    $handler.Dispose()
  }
}

$dotEnv = Read-DotEnv
$processKey = [Environment]::GetEnvironmentVariable('SILICONFLOW_API_KEY', 'Process')
$machineKey = [Environment]::GetEnvironmentVariable('SILICONFLOW_API_KEY', 'Machine')
$userKey = [Environment]::GetEnvironmentVariable('SILICONFLOW_API_KEY', 'User')

$apiKey = $processKey
$keySource = 'Process'
if ([string]::IsNullOrWhiteSpace($apiKey)) {
  $apiKey = $machineKey
  $keySource = 'Machine'
}
if ([string]::IsNullOrWhiteSpace($apiKey)) {
  $apiKey = $userKey
  $keySource = 'User'
}
if ([string]::IsNullOrWhiteSpace($apiKey) -and $dotEnv.ContainsKey('SILICONFLOW_API_KEY')) {
  $apiKey = $dotEnv['SILICONFLOW_API_KEY']
  $keySource = '.env'
}

$baseUrl = 'https://api.siliconflow.com/v1'
if ($dotEnv.ContainsKey('SILICONFLOW_BASE_URL') -and -not [string]::IsNullOrWhiteSpace($dotEnv['SILICONFLOW_BASE_URL'])) {
  $baseUrl = $dotEnv['SILICONFLOW_BASE_URL']
}
if (-not [string]::IsNullOrWhiteSpace($env:SILICONFLOW_BASE_URL)) { $baseUrl = $env:SILICONFLOW_BASE_URL }
$baseUrl = $baseUrl.TrimEnd('/')

$model = 'Qwen/Qwen3-32B'
if ($dotEnv.ContainsKey('SILICONFLOW_MODEL') -and -not [string]::IsNullOrWhiteSpace($dotEnv['SILICONFLOW_MODEL'])) {
  $model = $dotEnv['SILICONFLOW_MODEL']
}
if (-not [string]::IsNullOrWhiteSpace($env:SILICONFLOW_MODEL)) { $model = $env:SILICONFLOW_MODEL }

$proxyUrl = Get-WindowsProxy
$modes = @()
if ($Mode -eq 'auto') {
  if ($proxyUrl) { $modes += @{ name = 'proxy'; useProxy = $true } }
  $modes += @{ name = 'direct'; useProxy = $false }
} elseif ($Mode -eq 'proxy') {
  $modes += @{ name = 'proxy'; useProxy = $true }
} else {
  $modes += @{ name = 'direct'; useProxy = $false }
}

$result = [ordered]@{
  startedAt = (Get-Date).ToString('o')
  mode = $Mode
  keySource = $keySource
  key = Mask-Key $apiKey
  baseUrl = $baseUrl
  model = $model
  windowsProxy = if ($proxyUrl) { $proxyUrl } else { 'disabled-or-missing' }
  checks = @()
}

if ([string]::IsNullOrWhiteSpace($apiKey)) {
  $result.summary = @{ ok = $false; reason = 'SILICONFLOW_API_KEY is missing.' }
  $result | ConvertTo-Json -Depth 20
  exit 1
}

foreach ($entry in $modes) {
  $modeName = $entry.name
  $useProxy = [bool]$entry.useProxy
  if ($useProxy -and [string]::IsNullOrWhiteSpace($proxyUrl)) {
    $result.checks += [pscustomobject]@{ mode = $modeName; ok = $false; reason = 'Windows proxy is not configured.' }
    continue
  }

  $modelsCheck = Invoke-JsonRequest `
    -Label 'GET /models' `
    -Url "$baseUrl/models" `
    -Method 'GET' `
    -Body $null `
    -ApiKey $apiKey `
    -UseProxy $useProxy `
    -ProxyUrl $proxyUrl `
    -TimeoutSec $TimeoutSec
  $modelsCheck | Add-Member -NotePropertyName mode -NotePropertyValue $modeName
  $result.checks += $modelsCheck

  $chatBody = @{
    model = $model
    messages = @(
      @{ role = 'system'; content = 'Return compact JSON only.' },
      @{ role = 'user'; content = '输出 {"ok":true,"type":"healthcheck"}' }
    )
    temperature = 0
    max_tokens = 80
    response_format = @{ type = 'json_object' }
  }
  $chatCheck = Invoke-JsonRequest `
    -Label 'POST /chat/completions' `
    -Url "$baseUrl/chat/completions" `
    -Method 'POST' `
    -Body $chatBody `
    -ApiKey $apiKey `
    -UseProxy $useProxy `
    -ProxyUrl $proxyUrl `
    -TimeoutSec $TimeoutSec
  $chatCheck | Add-Member -NotePropertyName mode -NotePropertyValue $modeName
  $result.checks += $chatCheck

  if ($chatCheck.ok) {
    $result.summary = @{ ok = $true; mode = $modeName; reason = 'SiliconFlow chat completion succeeded.' }
    $result | ConvertTo-Json -Depth 20
    exit 0
  }
}

$firstFailure = $result.checks | Where-Object { -not $_.ok } | Select-Object -First 1
$reason = 'Unknown failure.'
if ($firstFailure.status -eq 401) {
  $reason = 'Authentication failed. SiliconFlow rejected this API key.'
} elseif ($firstFailure.status -eq 403) {
  $reason = 'Permission denied. The key may not have access to this endpoint or model.'
} elseif ($firstFailure.status -eq 404) {
  $reason = 'Endpoint or model not found. Check SILICONFLOW_BASE_URL and SILICONFLOW_MODEL.'
} elseif ($firstFailure.status -eq 429) {
  $reason = 'Rate limited or quota exhausted.'
} elseif ($firstFailure.networkError) {
  $reason = 'Network error. Check Windows proxy, DNS, firewall, or TLS interception.'
}

$result.summary = @{ ok = $false; failedAt = $firstFailure.label; mode = $firstFailure.mode; reason = $reason }
$result | ConvertTo-Json -Depth 20
exit 1

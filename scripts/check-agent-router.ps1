param(
  [string]$BaseUrl = 'http://127.0.0.1:8787/api',
  [int]$TimeoutSeconds = 35
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.UTF8Encoding]::new()

function Convert-UnicodeLiteral {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Escaped
  )

  ConvertFrom-Json -InputObject "`"$Escaped`""
}

$cases = @()
$cases += [pscustomobject]@{ Name = 'travel schedule'; Input = Convert-UnicodeLiteral '\u8fd9\u5468\u4e94\u8981\u4ece\u5317\u4eac\u5357\u7ad9\u53bb\u5f90\u5dde\u7ad9'; ExpectedType = 'daily' }
$cases += [pscustomobject]@{ Name = 'expense'; Input = Convert-UnicodeLiteral '\u4eca\u5929\u6253\u8f66\u82b1\u4e8630'; ExpectedType = 'bookkeeping' }
$cases += [pscustomobject]@{ Name = 'research plan'; Input = Convert-UnicodeLiteral '\u5e2e\u6211\u751f\u6210\u4e00\u7248\u5de5\u4e1a\u65f6\u5e8f\u4e16\u754c\u6a21\u578b\u7684\u7814\u7a76\u8ba1\u5212'; ExpectedType = 'research' }
$cases += [pscustomobject]@{ Name = 'project plan'; Input = Convert-UnicodeLiteral '\u5e2e\u6211\u89c4\u5212 iPhone \u7aef\u8054\u8c03\u9879\u76ee\uff0c\u62c6\u4efb\u52a1\u548c\u91cc\u7a0b\u7891'; ExpectedType = 'project' }
$cases += [pscustomobject]@{ Name = 'memo'; Input = Convert-UnicodeLiteral '\u8bb0\u5f55\u4e00\u4e2a\u7075\u611f\uff1a\u4e3b\u9875\u53ef\u4ee5\u52a0\u65f6\u95f4\u8f74'; ExpectedType = 'memo' }

function Invoke-AgentRoute {
  param(
    [Parameter(Mandatory = $true)]
    [string]$InputText
  )

  $body = @{ input = $InputText } | ConvertTo-Json -Depth 8 -Compress
  $bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
  Invoke-RestMethod `
    -Uri "$BaseUrl/agent/route" `
    -Method Post `
    -ContentType 'application/json; charset=utf-8' `
    -Body $bytes `
    -TimeoutSec $TimeoutSeconds
}

Write-Host "Checking Agent Router at $BaseUrl"
Write-Host ''

$failures = 0
$rows = foreach ($case in $cases) {
  try {
    $result = Invoke-AgentRoute -InputText $case.Input
    $actualType = [string]$result.route.type
    $passed = $actualType -eq $case.ExpectedType
    if (-not $passed) { $failures += 1 }

    [pscustomobject]@{
      Case = $case.Name
      Expected = $case.ExpectedType
      Actual = $actualType
      Intent = [string]$result.route.intent
      Confidence = '{0:N2}' -f [double]$result.route.confidence
      Corrected = [bool]$result.route.corrected
      Passed = $passed
    }
  } catch {
    $failures += 1
    [pscustomobject]@{
      Case = $case.Name
      Expected = $case.ExpectedType
      Actual = 'ERROR'
      Intent = ''
      Confidence = ''
      Corrected = $false
      Passed = $false
    }
    Write-Warning "Case '$($case.Name)' failed: $($_.Exception.Message)"
  }
}

$rows | Format-Table -AutoSize

if ($failures -gt 0) {
  throw "$failures router case(s) failed."
}

Write-Host ''
Write-Host 'All router cases passed.'

import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const loadDotEnv = () => {
  const envPath = resolve(process.cwd(), '.env')
  if (!existsSync(envPath)) return {}

  const values = {}
  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
    if (!match) continue
    values[match[1]] = match[2].trim().replace(/^['"]|['"]$/g, '')
  }
  return values
}

const sanitize = (value) =>
  String(value)
    .replace(/sk-[A-Za-z0-9_-]+/g, 'sk-***')
    .replace(/Bearer\s+[^"\s}]+/g, 'Bearer ***')

const maskKey = (key) => {
  if (!key) return 'missing'
  const head = key.slice(0, 3)
  const tail = key.slice(-4)
  return `${head}***${tail} (length=${key.length})`
}

const redactHeaders = (headers) => {
  const out = {}
  for (const [key, value] of headers.entries()) {
    out[key] = /authorization|key|token/i.test(key) ? '***' : value
  }
  return out
}

const jsonOrText = async (response) => {
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

const dotEnv = loadDotEnv()
const useSystemKey = process.argv.includes('--system-key')
const disableProxy = !process.argv.includes('--use-proxy')

const envKey = process.env.SILICONFLOW_API_KEY
const fileKey = dotEnv.SILICONFLOW_API_KEY
const apiKey = useSystemKey ? envKey : envKey || fileKey
const keySource = useSystemKey ? 'process/system environment' : envKey ? 'process/system environment' : fileKey ? '.env' : 'missing'

const baseUrl = process.env.SILICONFLOW_BASE_URL || dotEnv.SILICONFLOW_BASE_URL || 'https://api.siliconflow.com/v1'
const model = process.env.SILICONFLOW_MODEL || dotEnv.SILICONFLOW_MODEL || 'Qwen/Qwen3-32B'
const timeoutMs = Number(process.env.SILICONFLOW_CHECK_TIMEOUT_MS || 20000)

const proxyNames = ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy', 'NO_PROXY', 'no_proxy']
const proxySnapshot = Object.fromEntries(proxyNames.map((name) => [name, process.env[name] ? 'present' : 'missing']))

if (disableProxy) {
  for (const name of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) {
    delete process.env[name]
  }
  process.env.NO_PROXY = '*'
  process.env.no_proxy = '*'
  process.env.NODE_USE_ENV_PROXY = '0'
}

const result = {
  startedAt: new Date().toISOString(),
  node: process.version,
  keySource,
  key: maskKey(apiKey),
  baseUrl,
  model,
  proxy: {
    disabledForCheck: disableProxy,
    before: proxySnapshot,
  },
  checks: [],
}

const requestJson = async (label, path, init) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const url = `${baseUrl.replace(/\/$/, '')}${path}`
  const started = Date.now()

  try {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    })
    const body = await jsonOrText(response)
    const check = {
      label,
      url,
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      elapsedMs: Date.now() - started,
      responseHeaders: redactHeaders(response.headers),
      body: typeof body === 'string' ? sanitize(body) : body,
    }
    result.checks.push(check)
    return check
  } catch (error) {
    const cause = error instanceof Error ? error.cause : undefined
    const check = {
      label,
      url,
      ok: false,
      elapsedMs: Date.now() - started,
      networkError: error instanceof Error ? sanitize(error.message) : sanitize(error),
      errorName: error instanceof Error ? error.name : 'UnknownError',
      cause: cause
        ? {
            name: cause.name,
            message: sanitize(cause.message ?? cause),
            code: cause.code,
            errno: cause.errno,
            syscall: cause.syscall,
            hostname: cause.hostname,
          }
        : undefined,
    }
    result.checks.push(check)
    return check
  } finally {
    clearTimeout(timer)
  }
}

if (!apiKey) {
  result.summary = {
    ok: false,
    reason: 'SILICONFLOW_API_KEY is missing. Set it in system environment or .env.',
  }
  console.log(JSON.stringify(result, null, 2))
  process.exit(1)
}

const modelsCheck = await requestJson('GET /models', '/models', { method: 'GET' })
const chatCheck = await requestJson('POST /chat/completions', '/chat/completions', {
  method: 'POST',
  body: JSON.stringify({
    model,
    messages: [
      { role: 'system', content: 'Return compact JSON only.' },
      { role: 'user', content: '输出 {"ok":true,"type":"healthcheck"}' },
    ],
    temperature: 0,
    max_tokens: 80,
    response_format: { type: 'json_object' },
  }),
})

const firstFailure = result.checks.find((check) => !check.ok)
if (!firstFailure) {
  result.summary = {
    ok: true,
    reason: 'SiliconFlow API is reachable and chat completion succeeded.',
  }
  console.log(JSON.stringify(result, null, 2))
  process.exit(0)
}

const bodyText = sanitize(JSON.stringify(firstFailure.body ?? firstFailure.networkError ?? ''))
const reason = firstFailure.status === 401
  ? 'Authentication failed. SiliconFlow rejected the API key used by this process.'
  : firstFailure.status === 403
    ? 'Permission denied. Key is recognized but lacks access to this endpoint or model.'
    : firstFailure.status === 404
      ? 'Endpoint or model not found. Check SILICONFLOW_BASE_URL and SILICONFLOW_MODEL.'
      : firstFailure.status === 429
        ? 'Rate limited or quota exhausted.'
        : firstFailure.networkError
          ? 'Network error. Check proxy, DNS, firewall, or TLS interception.'
          : `HTTP ${firstFailure.status}: ${bodyText}`

result.summary = {
  ok: false,
  failedAt: firstFailure.label,
  reason,
}

console.log(JSON.stringify(result, null, 2))
process.exit(1)

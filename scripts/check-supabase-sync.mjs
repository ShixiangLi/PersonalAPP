import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'

const loadEnvFile = () => {
  const envPath = resolve(process.cwd(), '.env')
  if (!existsSync(envPath)) return

  const lines = readFileSync(envPath, 'utf8').split(/\r?\n/)
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const match = trimmed.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
    if (!match) continue
    const [, key, rawValue] = match
    if (process.env[key]) continue
    process.env[key] = rawValue.trim().replace(/^['"]|['"]$/g, '')
  }
}

loadEnvFile()

const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY
const missing = [
  !process.env.VITE_SUPABASE_URL ? 'VITE_SUPABASE_URL' : '',
  !supabaseKey ? 'VITE_SUPABASE_PUBLISHABLE_KEY (or legacy VITE_SUPABASE_ANON_KEY)' : '',
  !process.env.VITE_WORKSPACE_ID ? 'VITE_WORKSPACE_ID' : '',
  !process.env.VITE_USER_ID ? 'VITE_USER_ID' : '',
].filter(Boolean)
if (missing.length) {
  console.error(`Missing required env vars: ${missing.join(', ')}`)
  process.exit(1)
}

const supabase = createClient(process.env.VITE_SUPABASE_URL, supabaseKey)
const workspaceId = process.env.VITE_WORKSPACE_ID
const userId = process.env.VITE_USER_ID
const checkId = `sync-check-${Date.now()}`
const now = new Date().toISOString()

const row = {
  id: checkId,
  workspace_id: workspaceId,
  user_id: userId,
  type: 'memo',
  title: 'Supabase 同步检查',
  summary: '这条记录由 scripts/check-supabase-sync.mjs 创建并删除。',
  content_md: null,
  payload: { source: 'sync-check' },
  tags: ['sync-check'],
  confidence: 1,
  occurred_at: now,
  created_at: now,
  updated_at: now,
}

const fail = (label, error) => {
  console.error(`${label} failed:`)
  console.error(error)
  process.exitCode = 1
}

const main = async () => {
  const { error: insertError } = await supabase.from('entries').upsert(row)
  if (insertError) {
    fail('upsert entries', insertError)
    return
  }

  const { data, error: selectError } = await supabase
    .from('entries')
    .select('id,type,title,workspace_id')
    .eq('id', checkId)
    .single()
  if (selectError) {
    fail('select entries', selectError)
    return
  }
  if (data?.workspace_id !== workspaceId) {
    fail('workspace_id validation', data)
    return
  }

  const { error: deleteError } = await supabase.from('entries').delete().eq('id', checkId)
  if (deleteError) {
    fail('delete entries', deleteError)
    return
  }

  console.log('Supabase sync check passed.')
  console.log(`URL: ${process.env.VITE_SUPABASE_URL}`)
  console.log(`Workspace: ${workspaceId}`)
}

main().catch((error) => {
  fail('unexpected error', error)
})

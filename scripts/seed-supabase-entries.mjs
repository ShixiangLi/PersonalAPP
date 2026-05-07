import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createClient } from '@supabase/supabase-js'
import ts from 'typescript'

const loadEnvFile = () => {
  const envPath = resolve(process.cwd(), '.env')
  if (!existsSync(envPath)) return

  for (const line of readFileSync(envPath, 'utf8').split(/\r?\n/)) {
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

const supabaseUrl = process.env.VITE_SUPABASE_URL
const supabaseKey = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_ANON_KEY
const workspaceId = process.env.VITE_WORKSPACE_ID
const userId = process.env.VITE_USER_ID

const missing = [
  !supabaseUrl ? 'VITE_SUPABASE_URL' : '',
  !supabaseKey ? 'VITE_SUPABASE_PUBLISHABLE_KEY' : '',
  !workspaceId ? 'VITE_WORKSPACE_ID' : '',
  !userId ? 'VITE_USER_ID' : '',
].filter(Boolean)

if (missing.length) {
  console.error(`Missing required env vars: ${missing.join(', ')}`)
  process.exit(1)
}

const loadSeedEntries = async () => {
  const seedPath = resolve(process.cwd(), 'src/data/seed.ts')
  const source = readFileSync(seedPath, 'utf8')
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
      verbatimModuleSyntax: false,
    },
  })
  const dataUrl = `data:text/javascript;base64,${Buffer.from(transpiled.outputText, 'utf8').toString('base64')}`
  const module = await import(dataUrl)
  return module.seedEntries
}

const seedEntries = await loadSeedEntries()

const supabase = createClient(supabaseUrl, supabaseKey)

const mapAiEntryToRow = (entry) => ({
  id: entry.id,
  workspace_id: workspaceId,
  user_id: userId,
  type: entry.type,
  title: entry.title,
  summary: entry.summary,
  content_md: entry.contentMd ?? null,
  payload: {
    ...entry.payload,
    ui: entry.ui,
  },
  tags: entry.tags,
  confidence: entry.confidence,
  occurred_at: entry.occurredAt,
  created_at: entry.createdAt,
  updated_at: new Date().toISOString(),
})

const rows = seedEntries.map(mapAiEntryToRow)
const { error } = await supabase.from('entries').upsert(rows)
if (error) {
  console.error('Seed entries failed:')
  console.error(error)
  process.exit(1)
}

const { count, error: countError } = await supabase
  .from('entries')
  .select('id', { count: 'exact', head: true })
  .eq('workspace_id', workspaceId)

if (countError) {
  console.error('Count entries failed:')
  console.error(countError)
  process.exit(1)
}

console.log(`Seeded ${rows.length} entries. Cloud now has ${count} entries for workspace ${workspaceId}.`)

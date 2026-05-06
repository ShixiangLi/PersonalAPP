import { seedEntries } from '../data/seed'
import { env } from '../config/env'
import { supabase } from '../lib/supabase'
import type { AiEntry } from '../types'

const STORAGE_KEY = 'ai-copilot-entries-v2'

export interface EntriesRepository {
  list(): Promise<AiEntry[]>
  saveAll(entries: AiEntry[]): Promise<void>
  upsert(entry: AiEntry): Promise<void>
  delete(id: string): Promise<void>
  reset(): Promise<AiEntry[]>
}

export class LocalEntriesRepository implements EntriesRepository {
  async list() {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return seedEntries

    try {
      const parsed = JSON.parse(raw) as AiEntry[]
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : seedEntries
    } catch {
      return seedEntries
    }
  }

  async saveAll(entries: AiEntry[]) {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
  }

  async upsert(entry: AiEntry) {
    const entries = await this.list()
    const exists = entries.some((item) => item.id === entry.id)
    const nextEntries = exists ? entries.map((item) => (item.id === entry.id ? entry : item)) : [entry, ...entries]
    await this.saveAll(nextEntries)
  }

  async delete(id: string) {
    const entries = await this.list()
    await this.saveAll(entries.filter((entry) => entry.id !== id))
  }

  async reset() {
    await this.saveAll(seedEntries)
    return seedEntries
  }
}

export class SupabaseEntriesRepository implements EntriesRepository {
  async list() {
    if (!supabase) return seedEntries

    const { data, error } = await supabase
      .from('entries')
      .select('*')
      .order('created_at', { ascending: false })

    if (error) throw error
    if (!data || data.length === 0) return seedEntries

    return data.map(mapEntryRowToAiEntry)
  }

  async saveAll(entries: AiEntry[]) {
    if (!supabase) return

    const rows = entries.map(mapAiEntryToEntryRow)
    const { error } = await supabase.from('entries').upsert(rows)
    if (error) throw error
  }

  async upsert(entry: AiEntry) {
    if (!supabase) return

    const { error } = await supabase.from('entries').upsert(mapAiEntryToEntryRow(entry))
    if (error) throw error
  }

  async delete(id: string) {
    if (!supabase) return

    const { error } = await supabase.from('entries').delete().eq('id', id)
    if (error) throw error
  }

  async reset() {
    await this.saveAll(seedEntries)
    return seedEntries
  }
}

export const createEntriesRepository = (mode: 'local' | 'supabase'): EntriesRepository => {
  if (mode === 'supabase' && supabase) return new SupabaseEntriesRepository()
  return new LocalEntriesRepository()
}

const mapEntryRowToAiEntry = (row: Record<string, unknown>): AiEntry => ({
  id: String(row.id),
  type: row.type as AiEntry['type'],
  title: String(row.title ?? ''),
  summary: String(row.summary ?? ''),
  contentMd: row.content_md ? String(row.content_md) : undefined,
  tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
  occurredAt: String(row.occurred_at ?? row.created_at ?? new Date().toISOString()),
  createdAt: String(row.created_at ?? new Date().toISOString()),
  confidence: Number(row.confidence ?? 0),
  payload: (row.payload as AiEntry['payload']) ?? {},
  ui:
    ((row.payload as AiEntry['payload'] | undefined)?.ui as AiEntry['ui'] | undefined) ??
    inferUiFromType(row.type as AiEntry['type']),
})

const mapAiEntryToEntryRow = (entry: AiEntry) => ({
  id: entry.id,
  workspace_id: env.workspaceId,
  user_id: env.userId,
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

const inferUiFromType = (type: AiEntry['type']): AiEntry['ui'] => {
  if (type === 'project') return { card: 'project_board', accent: 'iris', icon: 'kanban' }
  if (type === 'research') return { card: 'research_note', accent: 'coral', icon: 'book' }
  if (type === 'daily') return { card: 'daily_timeline', accent: 'green', icon: 'calendar' }
  if (type === 'bookkeeping') return { card: 'expense_compact', accent: 'teal', icon: 'wallet' }
  return { card: 'memo_spark', accent: 'amber', icon: 'lightbulb' }
}

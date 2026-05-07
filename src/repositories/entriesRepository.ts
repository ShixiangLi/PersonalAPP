import { seedEntries } from '../data/seed'
import { env } from '../config/env'
import { supabase } from '../lib/supabase'
import type { AiEntry } from '../types'

const STORAGE_KEY = 'ai-copilot-entries-v2'
const CACHE_KEY = 'ai-copilot-entries-cloud-cache-v1'

type EntryRow = Record<string, unknown>

export interface EntriesRepository {
  list(): Promise<AiEntry[]>
  saveAll(entries: AiEntry[]): Promise<void>
  upsert(entry: AiEntry): Promise<void>
  delete(id: string): Promise<void>
  reset(): Promise<AiEntry[]>
  subscribe?(onEntries: (entries: AiEntry[]) => void, onError?: (error: unknown) => void): () => void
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
  private local = new LocalEntriesRepository()

  async list() {
    if (!supabase) return this.local.list()

    const { data, error } = await supabase
      .from('entries')
      .select('*')
      .eq('workspace_id', env.workspaceId)
      .order('created_at', { ascending: false })

    if (error) return this.listCachedOrThrow(error)
    if (!data || data.length === 0) {
      const cached = await this.readCache()
      return cached.length ? cached : seedEntries
    }

    const entries = data.map(mapEntryRowToAiEntry)
    await this.writeCache(entries)
    return entries
  }

  async saveAll(entries: AiEntry[]) {
    await this.writeCache(entries)
    if (!supabase) return

    const rows = entries.map(mapAiEntryToEntryRow)
    const { error } = await supabase.from('entries').upsert(rows)
    if (error) throw error
  }

  async upsert(entry: AiEntry) {
    const cached = await this.readCache()
    const exists = cached.some((item) => item.id === entry.id)
    await this.writeCache(exists ? cached.map((item) => (item.id === entry.id ? entry : item)) : [entry, ...cached])
    if (!supabase) return

    const { error } = await supabase.from('entries').upsert(mapAiEntryToEntryRow(entry))
    if (error) throw error
  }

  async delete(id: string) {
    const cached = await this.readCache()
    await this.writeCache(cached.filter((entry) => entry.id !== id))
    if (!supabase) return

    const { error } = await supabase.from('entries').delete().eq('id', id)
    if (error) throw error
  }

  async reset() {
    await this.saveAll(seedEntries)
    return seedEntries
  }

  subscribe(onEntries: (entries: AiEntry[]) => void, onError?: (error: unknown) => void) {
    if (!supabase || !env.workspaceId) return () => undefined
    const client = supabase

    const refresh = () => {
      this.list()
        .then(onEntries)
        .catch((error: unknown) => onError?.(error))
    }

    const channel = client
      .channel(`entries:${env.workspaceId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'entries',
          filter: `workspace_id=eq.${env.workspaceId}`,
        },
        refresh,
      )
      .subscribe((status, error) => {
        if (error) onError?.(error)
        if (status === 'SUBSCRIBED') refresh()
      })

    return () => {
      void client.removeChannel(channel)
    }
  }

  private async listCachedOrThrow(error: unknown) {
    const cached = await this.readCache()
    if (cached.length) return cached
    throw error
  }

  private async readCache() {
    const raw = window.localStorage.getItem(CACHE_KEY)
    if (!raw) return []

    try {
      const parsed = JSON.parse(raw) as AiEntry[]
      return Array.isArray(parsed) ? parsed : []
    } catch {
      return []
    }
  }

  private async writeCache(entries: AiEntry[]) {
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(entries))
  }
}

export const createEntriesRepository = (mode: 'local' | 'supabase'): EntriesRepository => {
  if (mode === 'supabase' && supabase) return new SupabaseEntriesRepository()
  return new LocalEntriesRepository()
}

const mapEntryRowToAiEntry = (row: EntryRow): AiEntry => ({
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

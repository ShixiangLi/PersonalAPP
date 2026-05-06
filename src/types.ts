import type { LucideIcon } from 'lucide-react'

export type EntryType = 'memo' | 'project' | 'research' | 'daily' | 'bookkeeping'

export type EntryFilter = EntryType | 'all'

export type Accent = 'iris' | 'teal' | 'coral' | 'amber' | 'green'

export interface EntryUi {
  card: string
  accent: Accent
  icon: string
}

export interface ProjectColumn {
  name: string
  done: number
  total: number
}

export interface ScheduleItem {
  date?: string
  time: string
  endTime?: string
  title: string
  description?: string
  location?: string
  status: 'done' | 'next' | 'todo'
}

export interface HabitItem {
  name: string
  done: boolean
}

export type DocumentBlockType = 'heading' | 'paragraph' | 'todo' | 'callout' | 'quote' | 'divider'

export interface DocumentBlock {
  id: string
  type: DocumentBlockType
  text: string
  checked?: boolean
}

export interface DocumentProperty {
  label: string
  value: string
}

export interface DocumentChange {
  id: string
  at: string
  actor: 'user' | 'agent'
  summary: string
}

export interface KnowledgeDocument {
  path: string
  status: 'draft' | 'active' | 'review' | 'done'
  owner: string
  lastEditedAt: string
  properties: DocumentProperty[]
  blocks: DocumentBlock[]
  changes: DocumentChange[]
}

export interface EntryPayload {
  amount?: number
  currency?: string
  direction?: 'income' | 'expense'
  category?: string
  subcategory?: string
  paymentMethod?: string | null
  progress?: number
  dueDate?: string
  columns?: ProjectColumn[]
  keyPoints?: string[]
  sourceType?: string
  references?: string[]
  schedule?: ScheduleItem[]
  habits?: HabitItem[]
  mood?: string
  linkedTopics?: string[]
  document?: KnowledgeDocument
  [key: string]: unknown
}

export interface AiEntry {
  id: string
  type: EntryType
  title: string
  summary: string
  contentMd?: string
  tags: string[]
  occurredAt: string
  createdAt: string
  confidence: number
  payload: EntryPayload
  ui: EntryUi
}

export interface AgentTraceStep {
  label: string
  detail: string
  status: 'done' | 'running' | 'queued'
}

export interface AgentTrace {
  id: string
  input: string
  intent: string
  model: string
  confidence: number
  steps: AgentTraceStep[]
  outputPreview: string
}

export interface AgentResult {
  entry: AiEntry
  trace: AgentTrace
}

export interface AgentRuntimeOptions {
  enableThinking?: boolean
}

export interface NavItem {
  key: EntryFilter
  label: string
  hint: string
  icon: LucideIcon
}

export interface QuickPrompt {
  label: string
  text: string
  type: EntryType
}

export interface ChartPoint {
  name: string
  value: number
  color?: string
}

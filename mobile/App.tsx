import { StatusBar } from 'expo-status-bar'
import 'react-native-url-polyfill/auto'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { createClient } from '@supabase/supabase-js'
import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native'
import {
  BookOpen,
  BrainCircuit,
  CalendarDays,
  CircleDollarSign,
  Home,
  KanbanSquare,
  Lightbulb,
  Mic,
  SendHorizontal,
  Sparkles,
  Trash2,
  WalletCards,
  X,
  type LucideIcon,
} from 'lucide-react-native'

type EntryType = 'memo' | 'project' | 'research' | 'daily' | 'bookkeeping'
type EntryFilter = EntryType | 'all'
type Accent = 'iris' | 'teal' | 'coral' | 'amber' | 'green'
type AgentRuntimeOptions = { enableThinking?: boolean }
type AgentProvider = 'local' | 'remote' | 'direct'

interface ScheduleItem {
  date?: string
  time: string
  endTime?: string
  title: string
  description?: string
  location?: string
  status: 'done' | 'next' | 'todo'
}

interface KnowledgeDocument {
  path: string
  status: 'draft' | 'active' | 'review' | 'done'
  lastEditedAt: string
  body: string
  changes: Array<{ id: string; at: string; summary: string }>
}

interface AiEntry {
  id: string
  type: EntryType
  title: string
  summary: string
  tags: string[]
  createdAt: string
  accent: Accent
  payload: {
    amount?: number
    direction?: 'income' | 'expense'
    category?: string
    progress?: number
    schedule?: ScheduleItem[]
    document?: KnowledgeDocument
    reimbursementStatus?: 'pending' | 'reimbursed'
  }
}

const now = '2026-04-28T10:20:00+08:00'
const AGENT_API_BASE_URL = process.env.EXPO_PUBLIC_AGENT_API_BASE_URL || 'http://127.0.0.1:8787/api'
const AGENT_PROVIDER = (process.env.EXPO_PUBLIC_AGENT_PROVIDER as AgentProvider | undefined) ?? 'local'
const DIRECT_LLM_BASE_URL = process.env.EXPO_PUBLIC_LLM_BASE_URL
const DIRECT_LLM_API_KEY = process.env.EXPO_PUBLIC_LLM_API_KEY
const DIRECT_LLM_MODEL = process.env.EXPO_PUBLIC_LLM_MODEL || 'Qwen/Qwen3-32B'
const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL
const SUPABASE_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY
const WORKSPACE_ID = process.env.EXPO_PUBLIC_WORKSPACE_ID
const USER_ID = process.env.EXPO_PUBLIC_USER_ID
const MOBILE_CACHE_KEY = 'ai-copilot-mobile-entries-cache-v1'
const mobileSupabase =
  SUPABASE_URL && SUPABASE_PUBLISHABLE_KEY
    ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
      })
    : null
const isCloudSyncEnabled = Boolean(mobileSupabase && WORKSPACE_ID && USER_ID)
const isDirectAgentEnabled = Boolean(AGENT_PROVIDER === 'direct' && DIRECT_LLM_BASE_URL && DIRECT_LLM_API_KEY)
const isRemoteAgentEnabled = Boolean(AGENT_PROVIDER === 'remote' && AGENT_API_BASE_URL)
const mobileRuntimeLabel = `${isCloudSyncEnabled ? 'Supabase sync' : 'Local cache'} · ${
  isDirectAgentEnabled ? 'Direct LLM' : isRemoteAgentEnabled ? 'Remote Agent' : 'Local agent'
}`

const initialEntries: AiEntry[] = [
  {
    id: 'entry-bookkeeping-taxi',
    type: 'bookkeeping',
    title: '打车支出',
    summary: '今天通勤打车花费 30 元，已归类为交通出行。',
    tags: ['交通', '自动记账'],
    createdAt: now,
    accent: 'teal',
    payload: { amount: 30, direction: 'expense', category: '交通出行' },
  },
  {
    id: 'entry-project-mvp',
    type: 'project',
    title: 'AI协同助理 MVP',
    summary: '完成输入、Agent mock、文档系统和同步接口的第一版闭环。',
    tags: ['MVP', 'Agent'],
    createdAt: '2026-04-27T08:42:00+08:00',
    accent: 'iris',
    payload: {
      progress: 52,
      document: {
        path: '/Projects/AI协同助理/MVP实施计划.md',
        status: 'active',
        lastEditedAt: now,
        body: '## 目标\n证明自然语言输入、结构化处理、卡片入口和完整文档系统可以形成闭环。\n\n## 计划\n- 完成 PC 工作台\n- 完成 iPhone 原型\n- 联调远程 Agent\n\n## 进展\n- PC 工作台总览已切换为数据看板\n- 项目/研究进入文档系统\n- iPhone 端开始搭建 Expo 原型\n\n## 问题\n- 需要验证真机网络和同步策略',
        changes: [{ id: 'change-1', at: now, summary: '初始化移动端文档预览。' }],
      },
    },
  },
  {
    id: 'entry-research-context',
    type: 'research',
    title: '个人知识库上下文策略',
    summary: '短期上下文、长期知识库和用户偏好需要分层管理。',
    tags: ['RAG', '知识库'],
    createdAt: '2026-04-26T21:20:00+08:00',
    accent: 'coral',
    payload: {
      progress: 78,
      document: {
        path: '/Research/AI协同助理/上下文策略研究.md',
        status: 'review',
        lastEditedAt: now,
        body: '## 研究问题\n个人知识库如何在不污染上下文窗口的前提下，为 Agent 提供长期记忆？\n\n## 创新点\n将当前任务工作记忆、长期事实记忆和用户偏好记忆拆开管理。\n\n## 实验设计\n对比无检索、最近记录检索、混合排序检索下的回答质量。\n\n## 思考过程\n检索承担召回，摘要承担压缩，引用承担可追溯。',
        changes: [{ id: 'change-2', at: now, summary: '提炼研究问题和阶段性结论。' }],
      },
    },
  },
  {
    id: 'entry-daily-calendar',
    type: 'daily',
    title: '今天的节奏',
    summary: '上午处理移动端骨架，下午补齐 Agent API 联调，晚上复盘体验。',
    tags: ['日程', '开发'],
    createdAt: now,
    accent: 'green',
    payload: {
      schedule: [
        { date: '2026-04-29', time: '09:30', title: 'iPhone 端工作台', description: '优化移动端日程视图', location: 'Home Office', status: 'done' },
        { date: '2026-04-29', time: '14:00', title: 'Agent API 联调', description: '验证真实模型生成内容', location: '线上', status: 'next' },
        { date: '2026-04-30', time: '10:00', title: '体验复盘', description: '整理真机测试反馈', location: '会议室 A', status: 'todo' },
      ],
    },
  },
  {
    id: 'entry-memo-design',
    type: 'memo',
    title: '卡片是入口，文档是主体',
    summary: '移动端需要轻入口和强阅读，复杂操作交给 AI 浮窗。',
    tags: ['产品灵感', 'UI'],
    createdAt: '2026-04-26T16:11:00+08:00',
    accent: 'amber',
    payload: {},
  },
]

const navItems: Array<{ key: EntryFilter; label: string; icon: LucideIcon }> = [
  { key: 'all', label: '总览', icon: Home },
  { key: 'memo', label: '备忘', icon: Lightbulb },
  { key: 'project', label: '项目', icon: KanbanSquare },
  { key: 'research', label: '研究', icon: BookOpen },
  { key: 'daily', label: '日程', icon: CalendarDays },
  { key: 'bookkeeping', label: '记账', icon: WalletCards },
]

const typeLabel: Record<EntryType, string> = {
  memo: '备忘',
  project: '项目',
  research: '研究',
  daily: '日程',
  bookkeeping: '记账',
}

const documentStatusLabel: Record<KnowledgeDocument['status'], string> = {
  draft: '草稿',
  active: '推进中',
  review: '复盘中',
  done: '已完成',
}

const scheduleStatusLabel: Record<ScheduleItem['status'], string> = {
  todo: '待办',
  next: '进行中',
  done: '完成',
}

const progressByDocumentStatus: Record<KnowledgeDocument['status'], number> = {
  draft: 15,
  active: 55,
  review: 82,
  done: 100,
}

const statusFromProgress = (progress: number): KnowledgeDocument['status'] => {
  if (progress >= 100) return 'done'
  if (progress >= 75) return 'review'
  if (progress >= 25) return 'active'
  return 'draft'
}

const colors = {
  appBg: '#fbf8fc',
  panel: '#ffffff',
  panelStrong: '#f5f1fa',
  text: '#1f2028',
  muted: '#737386',
  line: '#e8e1ec',
  iris: '#7c5cff',
  teal: '#00b8a9',
  coral: '#ff5a7a',
  amber: '#ffb000',
  green: '#25b86a',
}

const hitSlop = { top: 6, right: 6, bottom: 6, left: 6 }

const accentColor: Record<Accent, string> = {
  iris: colors.iris,
  teal: colors.teal,
  coral: colors.coral,
  amber: colors.amber,
  green: colors.green,
}

const formatMoney = (value: number) =>
  new Intl.NumberFormat('zh-CN', { style: 'currency', currency: 'CNY', maximumFractionDigits: 0 }).format(value)

const localDateKey = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const createId = (prefix: string) => `${prefix}-${Date.now()}-${Math.round(Math.random() * 1000)}`

const stripTrailingSlash = (value: string) => value.replace(/\/+$/, '')

const extractJsonObject = (text: string) => {
  const cleaned = text
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim()
  const start = cleaned.indexOf('{')
  const end = cleaned.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('Direct LLM response does not contain JSON')
  return JSON.parse(cleaned.slice(start, end + 1)) as unknown
}

const accentForType = (type?: EntryType): Accent => {
  if (type === 'bookkeeping') return 'teal'
  if (type === 'research') return 'coral'
  if (type === 'project') return 'iris'
  if (type === 'daily') return 'green'
  return 'amber'
}

const saveMobileEntries = async (entries: AiEntry[]) => {
  await AsyncStorage.setItem(MOBILE_CACHE_KEY, JSON.stringify(entries))
}

const readMobileCache = async () => {
  const raw = await AsyncStorage.getItem(MOBILE_CACHE_KEY)
  if (!raw) return []

  try {
    const parsed = JSON.parse(raw) as AiEntry[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

const loadMobileEntries = async () => {
  if (!isCloudSyncEnabled || !mobileSupabase || !WORKSPACE_ID) {
    const cached = await readMobileCache()
    return cached.length ? cached : initialEntries
  }

  const { data, error } = await mobileSupabase
    .from('entries')
    .select('*')
    .eq('workspace_id', WORKSPACE_ID)
    .order('created_at', { ascending: false })

  if (error) {
    const cached = await readMobileCache()
    if (cached.length) return cached
    throw error
  }

  const entries = data?.length ? data.map(rowToMobileEntry) : await readMobileCache()
  const nextEntries = entries.length ? entries : initialEntries
  await saveMobileEntries(nextEntries)
  return nextEntries
}

const upsertMobileEntry = async (entry: AiEntry) => {
  if (!isCloudSyncEnabled || !mobileSupabase || !WORKSPACE_ID || !USER_ID) return
  const { error } = await mobileSupabase.from('entries').upsert(mobileEntryToRow(entry))
  if (error) throw error
}

const deleteMobileEntry = async (id: string) => {
  if (!isCloudSyncEnabled || !mobileSupabase) return
  const { error } = await mobileSupabase.from('entries').delete().eq('id', id)
  if (error) throw error
}

const getFinanceStats = (entries: AiEntry[]) => {
  const bookkeeping = entries.filter((entry) => entry.type === 'bookkeeping')
  const income = bookkeeping
    .filter((entry) => entry.payload.direction === 'income')
    .reduce((sum, entry) => sum + Number(entry.payload.amount ?? 0), 0)
  const expense = bookkeeping
    .filter((entry) => entry.payload.direction !== 'income')
    .reduce((sum, entry) => sum + Number(entry.payload.amount ?? 0), 0)
  const pending = bookkeeping
    .filter((entry) => entry.payload.direction !== 'income' && /差旅|出差|交通/.test(entry.payload.category ?? entry.title))
    .filter((entry) => entry.payload.reimbursementStatus !== 'reimbursed')
    .reduce((sum, entry) => sum + Number(entry.payload.amount ?? 0), 0)

  return { income, expense, balance: income - expense, pending }
}

const getDocumentStats = (entries: AiEntry[], type: 'project' | 'research') => {
  const docs = entries.filter((entry) => entry.type === type && entry.payload.document)
  const progress = docs.length
    ? Math.round(docs.reduce((sum, entry) => sum + Number(entry.payload.progress ?? 0), 0) / docs.length)
    : 0
  return { docs, progress, active: docs.filter((entry) => entry.payload.document?.status === 'active').length }
}

const getTodayTomorrowSchedule = (entries: AiEntry[]) => {
  const dateKey = (offset = 0) => {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    return localDateKey(date)
  }
  const today = dateKey()
  const tomorrow = dateKey(1)
  const items = entries
    .filter((entry) => entry.type === 'daily')
    .flatMap((entry) =>
      (entry.payload.schedule ?? []).map((item) => ({
        ...item,
        date: item.date ?? entry.createdAt.slice(0, 10),
      })),
    )
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))

  return {
    today: items.filter((item) => item.date === today),
    tomorrow: items.filter((item) => item.date === tomorrow),
  }
}

const mobileDocumentDomains = {
  project: [
    { key: 'goal', label: '目标', description: '背景、目标、成功标准', headings: ['目标', '项目目标', '成功标准'], tone: 'iris' as Accent },
    { key: 'plan', label: '计划', description: '阶段、里程碑、安排', headings: ['计划', '实施计划', '里程碑', '实施过程'], tone: 'teal' as Accent },
    { key: 'progress', label: '进展', description: '日志、完成度、下一步', headings: ['进展', '当前进展', '实施日志'], tone: 'green' as Accent },
    { key: 'issues', label: '问题', description: '阻塞、风险、决策', headings: ['问题', '阻塞', '风险', '决策记录'], tone: 'amber' as Accent },
  ],
  research: [
    { key: 'goal', label: '目标', description: '研究问题、边界、假设', headings: ['目标', '研究目标', '研究问题'], tone: 'coral' as Accent },
    { key: 'innovation', label: '创新点', description: '方法假设、潜在贡献', headings: ['创新点', '方法假设', '可能贡献'], tone: 'iris' as Accent },
    { key: 'experiment', label: '实验设计', description: '数据、指标、基线', headings: ['实验设计', '评估指标', '验证方案'], tone: 'teal' as Accent },
    { key: 'thinking', label: '思考过程', description: '推理、结论、开放问题', headings: ['思考过程', '阶段性结论', '研究日志', '后续研究计划'], tone: 'amber' as Accent },
  ],
}

type MobileDocumentDomain = (typeof mobileDocumentDomains)['project'][number]

const getMobileDocumentDomains = (type: EntryType) =>
  type === 'project' || type === 'research' ? mobileDocumentDomains[type] : []

const getMobileDomainText = (body: string, domains: MobileDocumentDomain[], domain: MobileDocumentDomain) => {
  const lines = body.split('\n')
  const headingPattern = /^#{1,3}\s+(.+)$/
  const start = lines.findIndex((line) => {
    const heading = line.match(headingPattern)?.[1]?.trim() ?? ''
    return domain.headings.some((candidate) => heading.includes(candidate))
  })
  if (start < 0) return '暂无记录。可通过 AI 助手或 Web 端 Markdown 编辑补充。'
  const end = lines.findIndex((line, index) => {
    if (index <= start) return false
    const heading = line.match(headingPattern)?.[1]?.trim() ?? ''
    return Boolean(heading && domains.some((item) => item.headings.some((candidate) => heading.includes(candidate))))
  })
  return lines.slice(start, end < 0 ? lines.length : end).join('\n').trim()
}

export default function App() {
  const [entries, setEntries] = useState(initialEntries)
  const [activeFilter, setActiveFilter] = useState<EntryFilter>('all')
  const [selectedDocumentId, setSelectedDocumentId] = useState('entry-project-mvp')
  const [isComposerOpen, setIsComposerOpen] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [isThinkingEnabled, setIsThinkingEnabled] = useState(false)
  const [activeDocumentDomain, setActiveDocumentDomain] = useState('goal')
  const [input, setInput] = useState('今天打车花了30')
  const [systemMessage, setSystemMessage] = useState(`${mobileRuntimeLabel} · ready`)

  useEffect(() => {
    let mounted = true

    loadMobileEntries()
      .then((loadedEntries) => {
        if (!mounted) return
        setEntries(loadedEntries)
        setSystemMessage(`${mobileRuntimeLabel} · ready`)
      })
      .catch((error: unknown) => {
        if (!mounted) return
        setSystemMessage(`同步读取失败，使用内置数据：${String(error)}`)
      })

    if (!isCloudSyncEnabled || !mobileSupabase || !WORKSPACE_ID) {
      return () => {
        mounted = false
      }
    }

    const refresh = () => {
      loadMobileEntries()
        .then((loadedEntries) => {
          if (!mounted) return
          setEntries(loadedEntries)
          setSystemMessage('Supabase 实时同步完成')
        })
        .catch((error: unknown) => {
          if (!mounted) return
          setSystemMessage(`实时同步暂不可用，继续使用本地缓存：${String(error)}`)
        })
    }

    const channel = mobileSupabase
      .channel('mobile-entries-sync')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'entries', filter: `workspace_id=eq.${WORKSPACE_ID}` },
        refresh,
      )
      .subscribe()

    return () => {
      mounted = false
      void mobileSupabase.removeChannel(channel)
    }
  }, [])

  const finance = useMemo(() => getFinanceStats(entries), [entries])
  const projectStats = useMemo(() => getDocumentStats(entries, 'project'), [entries])
  const researchStats = useMemo(() => getDocumentStats(entries, 'research'), [entries])
  const scheduleItems = useMemo(() => getTodayTomorrowSchedule(entries), [entries])
  const visibleEntries = activeFilter === 'all' ? entries : entries.filter((entry) => entry.type === activeFilter)
  const documentEntries = entries.filter((entry) => entry.type === activeFilter && entry.payload.document)
  const selectedDocument =
    documentEntries.find((entry) => entry.id === selectedDocumentId) ?? documentEntries[0] ?? entries.find((entry) => entry.id === selectedDocumentId)

  const updateEntry = (updatedEntry: AiEntry) => {
    setEntries((current) => {
      const next = current.map((entry) => (entry.id === updatedEntry.id ? updatedEntry : entry))
      void saveMobileEntries(next)
      return next
    })
    void upsertMobileEntry(updatedEntry)
  }

  const deleteEntry = (entry: AiEntry) => {
    Alert.alert('删除记录', `确认删除「${entry.title}」吗？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '删除',
        style: 'destructive',
        onPress: () => {
          setEntries((current) => {
            const next = current.filter((item) => item.id !== entry.id)
            void saveMobileEntries(next)
            return next
          })
          void deleteMobileEntry(entry.id)
          if (selectedDocumentId === entry.id) setSelectedDocumentId('')
          setSystemMessage(`已删除 ${entry.title}`)
        },
      },
    ])
  }

  const updateDocumentStatus = (entry: AiEntry, status: KnowledgeDocument['status']) => {
    const document = entry.payload.document
    if (!document) return
    updateEntry({
      ...entry,
      payload: {
        ...entry.payload,
        progress: entry.type === 'project' ? progressByDocumentStatus[status] : entry.payload.progress,
        document: {
          ...document,
          status,
          lastEditedAt: new Date().toISOString(),
          changes: [
            { id: createId('change'), at: new Date().toISOString(), summary: `移动端修改状态为${documentStatusLabel[status]}` },
            ...document.changes,
          ],
        },
      },
    })
    setSystemMessage(`已将状态改为${documentStatusLabel[status]}`)
  }

  const updateProjectProgress = (entry: AiEntry, delta: number) => {
    const document = entry.payload.document
    const progress = Math.max(0, Math.min(100, Number(entry.payload.progress ?? 0) + delta))
    updateEntry({
      ...entry,
      payload: {
        ...entry.payload,
        progress,
        document: document
          ? {
              ...document,
              status: statusFromProgress(progress),
              lastEditedAt: new Date().toISOString(),
              changes: [
                { id: createId('change'), at: new Date().toISOString(), summary: `移动端调整进度为 ${progress}%` },
                ...document.changes,
              ],
            }
          : document,
      },
    })
    setSystemMessage(`已调整项目进度到 ${progress}%`)
  }

  const updateScheduleItem = (entry: AiEntry, index: number, status: ScheduleItem['status']) => {
    const schedule = entry.payload.schedule ?? []
    updateEntry({
      ...entry,
      payload: {
        ...entry.payload,
        schedule: schedule.map((item, itemIndex) => (itemIndex === index ? { ...item, status } : item)),
      },
    })
    setSystemMessage(`已将日程改为${scheduleStatusLabel[status]}`)
  }

  const submitInput = async () => {
    const trimmed = input.trim()
    if (!trimmed || isProcessing) return

    setIsProcessing(true)
    try {
      if (/报销/.test(trimmed)) {
        const target = entries.find(
          (entry) =>
            entry.type === 'bookkeeping' &&
            entry.payload.direction !== 'income' &&
            entry.payload.reimbursementStatus !== 'reimbursed',
        )
        if (target) {
          const reimbursement: AiEntry = {
            id: createId('entry'),
            type: 'bookkeeping',
            title: `${target.title}报销收入`,
            summary: `收到 ${target.title} 报销 ${formatMoney(Number(target.payload.amount ?? 0))}。`,
            tags: ['收入', '报销'],
            createdAt: new Date().toISOString(),
            accent: 'green',
            payload: { amount: target.payload.amount, direction: 'income', category: '报销收入' },
          }
          const markedExpense = { ...target, payload: { ...target.payload, reimbursementStatus: 'reimbursed' as const } }
          const nextEntries = [
            reimbursement,
            ...entries.map((entry) => (entry.id === target.id ? markedExpense : entry)),
          ]
          setEntries(nextEntries)
          await saveMobileEntries(nextEntries)
          await upsertMobileEntry(reimbursement)
          await upsertMobileEntry(markedExpense)
          setActiveFilter('bookkeeping')
          setSystemMessage('已新增报销收入，并保留原支出')
          setInput('')
          setIsComposerOpen(false)
          return
        }
      }

      if ((activeFilter === 'project' || activeFilter === 'research') && selectedDocument?.payload.document) {
        let updated: AiEntry
        try {
          updated = await patchAgentDocument(selectedDocument, trimmed, { enableThinking: isThinkingEnabled })
          setSystemMessage(`已通过 ${isDirectAgentEnabled ? 'Direct LLM' : isRemoteAgentEnabled ? 'Remote Agent' : 'Local Agent'} 写入文档`)
        } catch {
          updated = patchDocument(selectedDocument, trimmed)
          setSystemMessage('Agent 暂不可用，已保存移动端草稿')
        }

        updateEntry(updated)
        setSelectedDocumentId(updated.id)
        setInput('')
        setIsComposerOpen(false)
        return
      }

      let created: AiEntry
      try {
        created = await createAgentEntry(trimmed, { enableThinking: isThinkingEnabled })
        setSystemMessage(`已通过 ${isDirectAgentEnabled ? 'Direct LLM' : isRemoteAgentEnabled ? 'Remote Agent' : 'Local Agent'} 创建${typeLabel[created.type]}记录`)
      } catch {
        created = createEntryFromInput(trimmed)
        setSystemMessage(`Agent 暂不可用，已本地创建${typeLabel[created.type]}记录`)
      }

      setEntries((current) => {
        const next = [created, ...current]
        void saveMobileEntries(next)
        return next
      })
      await upsertMobileEntry(created)
      setActiveFilter(created.type)
      if (created.payload.document) setSelectedDocumentId(created.id)
      setInput('')
      setIsComposerOpen(false)
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar style="dark" />
      <View style={styles.app}>
        <View style={styles.header}>
          <View style={styles.brandMark}>
            <BrainCircuit color="#fff" size={24} />
          </View>
          <View style={styles.headerCopy}>
            <Text style={styles.eyebrow}>AI Copilot</Text>
            <Text style={styles.title}>智能协同助理</Text>
          </View>
          <Pressable
            accessibilityLabel="打开 AI 自然语言助手"
            accessibilityRole="button"
            hitSlop={hitSlop}
            style={({ pressed }) => [styles.aiPill, pressed ? styles.pressFeedback : null]}
            onPress={() => setIsComposerOpen(true)}
          >
            <Sparkles color="#fff" size={16} />
            <Text style={styles.aiPillText}>AI</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          {activeFilter === 'all' ? (
            <OverviewScreen
              scheduleItems={scheduleItems}
              finance={finance}
              projectStats={projectStats}
              researchStats={researchStats}
              systemMessage={systemMessage}
              onOpenDocument={(entry) => {
                setActiveFilter(entry.type)
                setSelectedDocumentId(entry.id)
              }}
            />
          ) : activeFilter === 'project' || activeFilter === 'research' ? (
            <DocumentScreen
              activeDomainKey={activeDocumentDomain}
              documents={documentEntries}
              onDelete={deleteEntry}
              onProgressChange={updateProjectProgress}
              onSelectDomain={setActiveDocumentDomain}
              selected={selectedDocument}
              onSelect={(entry) => setSelectedDocumentId(entry.id)}
              onStatusChange={updateDocumentStatus}
            />
          ) : activeFilter === 'bookkeeping' ? (
            <BookkeepingScreen entries={visibleEntries} finance={finance} onDelete={deleteEntry} />
          ) : (
            <EntryList entries={visibleEntries} onDelete={deleteEntry} onScheduleStatusChange={updateScheduleItem} />
          )}
        </ScrollView>

        <BottomNav activeFilter={activeFilter} onChange={setActiveFilter} />

        <ComposerModal
          activeFilter={activeFilter}
          input={input}
          isProcessing={isProcessing}
          selectedDocument={selectedDocument}
          visible={isComposerOpen}
          isThinkingEnabled={isThinkingEnabled}
          onChangeInput={setInput}
          onChangeThinking={setIsThinkingEnabled}
          onClose={() => setIsComposerOpen(false)}
          onSubmit={submitInput}
        />
      </View>
    </SafeAreaView>
  )
}

function OverviewScreen({
  scheduleItems,
  finance,
  projectStats,
  researchStats,
  systemMessage,
  onOpenDocument,
}: {
  scheduleItems: ReturnType<typeof getTodayTomorrowSchedule>
  finance: ReturnType<typeof getFinanceStats>
  projectStats: ReturnType<typeof getDocumentStats>
  researchStats: ReturnType<typeof getDocumentStats>
  systemMessage: string
  onOpenDocument: (entry: AiEntry) => void
}) {
  return (
    <>
      <View style={styles.heroCard}>
        <Text style={styles.eyebrow}>Today</Text>
        <Text style={styles.heroTitle}>把今天整理成可以推进的行动。</Text>
        <Text style={styles.heroMeta}>{systemMessage}</Text>
      </View>

      <Section title="今明日程" eyebrow="Calendar" icon={CalendarDays}>
        <Text style={styles.scheduleGroupTitle}>今日</Text>
        {scheduleItems.today.length ? (
          scheduleItems.today.map((item) => <ScheduleRow item={item} key={`${item.date}-${item.time}-${item.title}`} />)
        ) : (
          <Text style={styles.emptyInlineText}>今日暂无日程</Text>
        )}
        <Text style={styles.scheduleGroupTitle}>明日</Text>
        {scheduleItems.tomorrow.length ? (
          scheduleItems.tomorrow.map((item) => <ScheduleRow item={item} key={`${item.date}-${item.time}-${item.title}`} />)
        ) : (
          <Text style={styles.emptyInlineText}>明日暂无日程</Text>
        )}
      </Section>

      <Section title="账目概况" eyebrow="Wallet" icon={CircleDollarSign}>
        <View style={styles.financeHero}>
          <Text style={styles.financeLabel}>当前收支</Text>
          <Text style={[styles.financeBalance, finance.balance >= 0 ? styles.incomeText : styles.expenseText]}>
            {formatMoney(finance.balance)}
          </Text>
        </View>
        <View style={styles.kpiGrid}>
          <Kpi label="收入" value={formatMoney(finance.income)} tone="green" />
          <Kpi label="支出" value={formatMoney(finance.expense)} tone="coral" />
          <Kpi label="待报销" value={formatMoney(finance.pending)} tone="amber" />
        </View>
      </Section>

      <View style={styles.twoColumn}>
        <DocStatCard label="项目概况" stats={projectStats} tone="iris" onOpenDocument={onOpenDocument} />
        <DocStatCard label="科研概况" stats={researchStats} tone="coral" onOpenDocument={onOpenDocument} />
      </View>
    </>
  )
}

function DocumentScreen({
  activeDomainKey,
  documents,
  selected,
  onDelete,
  onProgressChange,
  onSelectDomain,
  onSelect,
  onStatusChange,
}: {
  activeDomainKey: string
  documents: AiEntry[]
  selected?: AiEntry
  onDelete: (entry: AiEntry) => void
  onProgressChange: (entry: AiEntry, delta: number) => void
  onSelectDomain: (key: string) => void
  onSelect: (entry: AiEntry) => void
  onStatusChange: (entry: AiEntry, status: KnowledgeDocument['status']) => void
}) {
  const document = selected?.payload.document
  const domains = selected ? getMobileDocumentDomains(selected.type) : []
  const activeDomain = domains.find((domain) => domain.key === activeDomainKey) ?? domains[0]
  const activeDomainBody = document && activeDomain ? getMobileDomainText(document.body, domains, activeDomain) : ''

  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.docRail}>
        {documents.map((entry) => (
          <Pressable
            accessibilityLabel={`打开文档：${entry.title}`}
            accessibilityRole="button"
            key={entry.id}
            style={({ pressed }) => [
              styles.docChip,
              selected?.id === entry.id ? styles.docChipActive : null,
              pressed ? styles.pressFeedback : null,
            ]}
            onPress={() => onSelect(entry)}
          >
            <Text style={styles.docChipType}>{typeLabel[entry.type]}</Text>
            <Text numberOfLines={1} style={styles.docChipTitle}>
              {entry.title}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {selected && document ? (
        <View style={styles.documentPage}>
          <Text style={styles.docPath}>{document.path}</Text>
          <Text style={styles.documentTitle}>{selected.title}</Text>
          <Text style={styles.documentSummary}>{selected.summary}</Text>
          <View style={styles.docMetaRow}>
            <Text style={styles.docMeta}>状态 · {documentStatusLabel[document.status]}</Text>
            <Text style={styles.docMeta}>进展 · {selected.payload.progress ?? 0}%</Text>
          </View>
          <StatusPills status={document.status} onChange={(status) => onStatusChange(selected, status)} />
          {selected.type === 'project' ? (
            <View style={styles.progressActions}>
              <Pressable
                accessibilityLabel={`将${selected.title}进度减少 10%`}
                accessibilityRole="button"
                hitSlop={hitSlop}
                style={({ pressed }) => [styles.smallButton, pressed ? styles.pressFeedback : null]}
                onPress={() => onProgressChange(selected, -10)}
              >
                <Text style={styles.smallButtonText}>-10%</Text>
              </Pressable>
              <Pressable
                accessibilityLabel={`将${selected.title}进度增加 10%`}
                accessibilityRole="button"
                hitSlop={hitSlop}
                style={({ pressed }) => [styles.smallButton, pressed ? styles.pressFeedback : null]}
                onPress={() => onProgressChange(selected, 10)}
              >
                <Text style={styles.smallButtonText}>+10%</Text>
              </Pressable>
            </View>
          ) : null}

          {activeDomain ? (
            <>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.domainRail}>
                {domains.map((domain) => (
                  <Pressable
                    accessibilityLabel={`切换到${domain.label}功能域`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: activeDomain.key === domain.key }}
                    key={domain.key}
                    style={({ pressed }) => [
                      styles.domainChip,
                      { borderColor: activeDomain.key === domain.key ? accentColor[domain.tone] : colors.line },
                      activeDomain.key === domain.key ? styles.domainChipActive : null,
                      pressed ? styles.pressFeedback : null,
                    ]}
                    onPress={() => onSelectDomain(domain.key)}
                  >
                    <Text style={[styles.domainChipTitle, { color: accentColor[domain.tone] }]}>{domain.label}</Text>
                    <Text style={styles.domainChipMeta}>{domain.description}</Text>
                  </Pressable>
                ))}
              </ScrollView>

              <View style={styles.domainBodyCard}>
                <Text style={styles.domainBodyTitle}>{activeDomain.label}</Text>
                <Text style={styles.documentBody}>{activeDomainBody}</Text>
              </View>
            </>
          ) : (
            <Text style={styles.documentBody}>{document.body}</Text>
          )}

          <Pressable
            accessibilityLabel={`删除当前文档：${selected.title}`}
            accessibilityRole="button"
            style={({ pressed }) => [styles.dangerButton, pressed ? styles.pressFeedback : null]}
            onPress={() => onDelete(selected)}
          >
            <Trash2 color={colors.coral} size={16} />
            <Text style={styles.dangerButtonText}>删除当前文档</Text>
          </Pressable>
          <View style={styles.changeBox}>
            <Text style={styles.changeTitle}>最近变更</Text>
            {document.changes.slice(0, 3).map((change) => (
              <Text key={change.id} style={styles.changeText}>
                {change.summary}
              </Text>
            ))}
          </View>
        </View>
      ) : (
        <EmptyState text="暂无文档" />
      )}
    </>
  )
}

function StatusPills({
  status,
  onChange,
}: {
  status: KnowledgeDocument['status']
  onChange: (status: KnowledgeDocument['status']) => void
}) {
  return (
    <View style={styles.statusPills}>
      {(Object.keys(documentStatusLabel) as KnowledgeDocument['status'][]).map((item) => (
        <Pressable
          accessibilityLabel={`将文档状态改为${documentStatusLabel[item]}`}
          accessibilityRole="button"
          accessibilityState={{ selected: status === item }}
          hitSlop={hitSlop}
          key={item}
          style={({ pressed }) => [
            styles.statusPill,
            status === item ? styles.statusPillActive : null,
            pressed ? styles.pressFeedback : null,
          ]}
          onPress={() => onChange(item)}
        >
          <Text style={[styles.statusPillText, status === item ? styles.statusPillTextActive : null]}>
            {documentStatusLabel[item]}
          </Text>
        </Pressable>
      ))}
    </View>
  )
}

function BookkeepingScreen({
  entries,
  finance,
  onDelete,
}: {
  entries: AiEntry[]
  finance: ReturnType<typeof getFinanceStats>
  onDelete: (entry: AiEntry) => void
}) {
  return (
    <>
      <Section title="收支概况" eyebrow="Bookkeeping" icon={WalletCards}>
        <View style={styles.kpiGrid}>
          <Kpi label="收入" value={formatMoney(finance.income)} tone="green" />
          <Kpi label="支出" value={formatMoney(finance.expense)} tone="coral" />
          <Kpi label="待报销" value={formatMoney(finance.pending)} tone="amber" />
        </View>
      </Section>
      <EntryList entries={entries} onDelete={onDelete} />
    </>
  )
}

function EntryList({
  entries,
  onDelete,
  onScheduleStatusChange,
}: {
  entries: AiEntry[]
  onDelete: (entry: AiEntry) => void
  onScheduleStatusChange?: (entry: AiEntry, index: number, status: ScheduleItem['status']) => void
}) {
  if (!entries.length) return <EmptyState text="暂无内容" />

  return (
    <View style={styles.entryList}>
      {entries.map((entry) => (
        <View key={entry.id} style={[styles.entryCard, { borderLeftColor: accentColor[entry.accent] }]}>
          <View style={styles.entryTopline}>
            <Text style={[styles.entryType, { color: accentColor[entry.accent] }]}>{typeLabel[entry.type]}</Text>
            <Pressable
              accessibilityLabel={`删除记录：${entry.title}`}
              accessibilityRole="button"
              hitSlop={hitSlop}
              style={({ pressed }) => [styles.cardDeleteButton, pressed ? styles.pressFeedback : null]}
              onPress={() => onDelete(entry)}
            >
              <Trash2 color={colors.coral} size={15} />
            </Pressable>
          </View>
          <Text style={styles.entryTitle}>{entry.title}</Text>
          <Text style={styles.entrySummary}>{entry.summary}</Text>
          {entry.type === 'bookkeeping' ? (
            <Text style={styles.entryMetaLine}>
              {entry.payload.direction === 'income' ? '收入' : '支出'} · {entry.payload.category ?? '未分类'} · {formatMoney(Number(entry.payload.amount ?? 0))}
            </Text>
          ) : null}
          {entry.type === 'daily'
            ? (entry.payload.schedule ?? []).map((item, index) => (
                <ScheduleRow
                  item={item}
                  key={`${item.time}-${item.title}`}
                  onStatusChange={
                    onScheduleStatusChange ? (status) => onScheduleStatusChange(entry, index, status) : undefined
                  }
                />
              ))
            : null}
          <View style={styles.tagRow}>
            {entry.tags.slice(0, 3).map((tag) => (
              <Text key={tag} style={styles.tag}>
                {tag}
              </Text>
            ))}
          </View>
        </View>
      ))}
    </View>
  )
}

function Section({
  title,
  eyebrow,
  icon: Icon,
  children,
}: {
  title: string
  eyebrow: string
  icon: LucideIcon
  children: ReactNode
}) {
  return (
    <View style={styles.sectionCard}>
      <View style={styles.sectionHead}>
        <View>
          <Text style={styles.eyebrow}>{eyebrow}</Text>
          <Text style={styles.sectionTitle}>{title}</Text>
        </View>
        <Icon color={colors.iris} size={19} />
      </View>
      {children}
    </View>
  )
}

function Kpi({ label, value, tone }: { label: string; value: string; tone: Accent }) {
  return (
    <View style={[styles.kpiCard, { backgroundColor: `${accentColor[tone]}14` }]}>
      <Text style={styles.kpiLabel}>{label}</Text>
      <Text style={[styles.kpiValue, { color: accentColor[tone] }]}>{value}</Text>
    </View>
  )
}

function DocStatCard({
  label,
  stats,
  tone,
  onOpenDocument,
}: {
  label: string
  stats: ReturnType<typeof getDocumentStats>
  tone: Accent
  onOpenDocument: (entry: AiEntry) => void
}) {
  return (
    <View style={styles.docStatCard}>
      <Text style={styles.eyebrow}>{label}</Text>
      <Text style={styles.docStatNumber}>{stats.docs.length}</Text>
      <Text style={styles.docStatMeta}>平均进展 {stats.progress}%</Text>
      <View style={styles.progressTrack}>
        <View style={[styles.progressFill, { width: `${stats.progress}%`, backgroundColor: accentColor[tone] }]} />
      </View>
      {stats.docs[0] ? (
        <Pressable
          accessibilityLabel={`打开最新${label}文档：${stats.docs[0].title}`}
          accessibilityRole="button"
          style={({ pressed }) => [styles.openDocButton, pressed ? styles.pressFeedback : null]}
          onPress={() => onOpenDocument(stats.docs[0])}
        >
          <Text style={[styles.openDocText, { color: accentColor[tone] }]}>打开最新</Text>
        </Pressable>
      ) : null}
    </View>
  )
}

function ScheduleRow({
  item,
  onStatusChange,
}: {
  item: ScheduleItem
  onStatusChange?: (status: ScheduleItem['status']) => void
}) {
  return (
    <View style={[styles.scheduleRow, item.status === 'next' ? styles.scheduleNext : null]}>
      <Text style={styles.scheduleTime}>{item.endTime ? `${item.time}-${item.endTime}` : item.time}</Text>
      <View style={styles.scheduleBody}>
        <Text style={[styles.scheduleTitle, item.status === 'done' ? styles.scheduleDone : null]}>{item.title}</Text>
        {item.description || item.location ? (
          <Text style={styles.scheduleMeta}>
            {item.description}
            {item.description && item.location ? ' · ' : ''}
            {item.location}
          </Text>
        ) : null}
      </View>
      {onStatusChange ? (
        <View style={styles.scheduleStatusRow}>
          {(['todo', 'next', 'done'] as ScheduleItem['status'][]).map((status) => (
            <Pressable
              accessibilityLabel={`将日程「${item.title}」状态改为${scheduleStatusLabel[status]}`}
              accessibilityRole="button"
              accessibilityState={{ selected: item.status === status }}
              hitSlop={hitSlop}
              key={status}
              style={({ pressed }) => [
                styles.scheduleStatusButton,
                item.status === status ? styles.scheduleStatusButtonActive : null,
                pressed ? styles.pressFeedback : null,
              ]}
              onPress={() => onStatusChange(status)}
            >
              <Text
                style={[
                  styles.scheduleStatusText,
                  item.status === status ? styles.scheduleStatusTextActive : null,
                ]}
              >
                {scheduleStatusLabel[status]}
              </Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  )
}

function BottomNav({ activeFilter, onChange }: { activeFilter: EntryFilter; onChange: (filter: EntryFilter) => void }) {
  return (
    <View style={styles.bottomNav}>
      {navItems.map((item) => {
        const Icon = item.icon
        const active = activeFilter === item.key
        return (
          <Pressable
            accessibilityLabel={`切换到${item.label}`}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            key={item.key}
            style={({ pressed }) => [styles.navItem, active ? styles.navItemActive : null, pressed ? styles.pressFeedback : null]}
            onPress={() => onChange(item.key)}
          >
            <Icon color={active ? colors.iris : colors.muted} size={20} />
            <Text style={[styles.navLabel, active ? styles.navLabelActive : null]}>{item.label}</Text>
          </Pressable>
        )
      })}
    </View>
  )
}

function ComposerModal({
  activeFilter,
  input,
  isProcessing,
  selectedDocument,
  visible,
  isThinkingEnabled,
  onChangeInput,
  onChangeThinking,
  onClose,
  onSubmit,
}: {
  activeFilter: EntryFilter
  input: string
  isProcessing: boolean
  selectedDocument?: AiEntry
  visible: boolean
  isThinkingEnabled: boolean
  onChangeInput: (value: string) => void
  onChangeThinking: (value: boolean) => void
  onClose: () => void
  onSubmit: () => void
}) {
  const prompts =
    selectedDocument && (activeFilter === 'project' || activeFilter === 'research')
      ? ['追加三步计划', '改写阶段性结论', '删除过期阻塞点']
      : activeFilter === 'bookkeeping'
        ? ['出差差旅花费1000', '差旅已报销', '今天打车花了30']
        : ['明天下午三点提醒我整理 schema', '灵感：移动端要像个人 OS', '完善研究计划文档']

  return (
    <Modal animationType="slide" transparent visible={visible} onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalBackdrop}>
        <Pressable accessibilityLabel="关闭 AI 助手" accessibilityRole="button" style={styles.modalScrim} onPress={onClose} />
        <View style={styles.composerSheet}>
          <View style={styles.sectionHead}>
            <View>
              <Text style={styles.eyebrow}>Agent Router</Text>
              <Text style={styles.sectionTitle}>一句话操作</Text>
            </View>
            <View style={styles.sheetHeaderActions}>
              <Sparkles color={colors.coral} size={20} />
              <Pressable
                accessibilityLabel="关闭 AI 助手"
                accessibilityRole="button"
                hitSlop={hitSlop}
                style={({ pressed }) => [styles.sheetCloseButton, pressed ? styles.pressFeedback : null]}
                onPress={onClose}
              >
                <X color={colors.muted} size={18} />
              </Pressable>
            </View>
          </View>
          <View style={styles.composerContext}>
            <Text style={styles.composerContextText}>{activeFilter === 'all' ? '自动识别板块' : typeLabel[activeFilter]}</Text>
            <Text numberOfLines={1} style={styles.composerContextStrong}>
              {selectedDocument?.title ?? '全局输入'}
            </Text>
          </View>
          <Pressable
            accessibilityLabel="深度思考开关"
            accessibilityRole="switch"
            accessibilityState={{ checked: isThinkingEnabled }}
            disabled={isProcessing}
            onPress={() => onChangeThinking(!isThinkingEnabled)}
            style={({ pressed }) => [
              styles.thinkingToggle,
              isThinkingEnabled ? styles.thinkingToggleOn : null,
              pressed ? styles.pressFeedback : null,
            ]}
          >
            <View style={[styles.thinkingSwitch, isThinkingEnabled ? styles.thinkingSwitchOn : null]}>
              <View style={[styles.thinkingKnob, isThinkingEnabled ? styles.thinkingKnobOn : null]} />
            </View>
            <View style={styles.thinkingCopy}>
              <Text style={styles.thinkingTitle}>深度思考</Text>
              <Text style={styles.thinkingMeta}>
                {isThinkingEnabled ? '已启用 thinking，适合长方案' : '已关闭 thinking，响应更快'}
              </Text>
            </View>
          </Pressable>
          <TextInput
            accessibilityLabel="输入自然语言指令"
            multiline
            onChangeText={onChangeInput}
            placeholder="例如：差旅已报销；完善研究计划文档；删除过期内容..."
            placeholderTextColor={colors.muted}
            style={styles.input}
            value={input}
          />
          <View style={styles.quickRow}>
            {prompts.map((prompt) => (
              <Pressable
                accessibilityLabel={`使用输入示例：${prompt}`}
                accessibilityRole="button"
                disabled={isProcessing}
                key={prompt}
                style={({ pressed }) => [styles.quickChip, pressed ? styles.pressFeedback : null]}
                onPress={() => onChangeInput(prompt)}
              >
                <Text style={styles.quickText}>{prompt}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.composerActions}>
            <Pressable
              accessibilityLabel="语音输入占位"
              accessibilityRole="button"
              hitSlop={hitSlop}
              style={({ pressed }) => [styles.micButton, pressed ? styles.pressFeedback : null]}
            >
              <Mic color={colors.muted} size={18} />
            </Pressable>
            <Pressable
              accessibilityLabel={isProcessing ? '正在处理指令' : '执行自然语言指令'}
              accessibilityRole="button"
              accessibilityState={{ disabled: isProcessing || !input.trim() }}
              disabled={isProcessing || !input.trim()}
              style={({ pressed }) => [
                styles.submitButton,
                isProcessing || !input.trim() ? styles.submitButtonDisabled : null,
                pressed ? styles.pressFeedback : null,
              ]}
              onPress={onSubmit}
            >
              <SendHorizontal color="#fff" size={18} />
              <Text style={styles.submitText}>{isProcessing ? '处理中' : '执行'}</Text>
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  )
}

function EmptyState({ text }: { text: string }) {
  return (
    <View style={styles.emptyState}>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  )
}

function createEntryFromInput(input: string): AiEntry {
  const amount = Number(input.match(/(\d+(?:\.\d+)?)/)?.[1] ?? 0)
  const hasScheduleTime = /今天|明天|后天|大后天|这周|本周|下周|周[一二三四五六日天]|星期[一二三四五六日天]|礼拜[一二三四五六日天]|上午|中午|下午|晚上|晚间|早上|今晚|明早|[0-2]?\d[:：点时]([0-5]\d)?|(\d{1,2})[月/-](\d{1,2})[日号]?/.test(input)
  const hasTravelEvent = /出发|到达|抵达|去|前往|赶|坐|乘|从.+到|从.+去|机场|车站|火车站|高铁站|南站|北站|东站|西站|站|航班|高铁|动车|火车|列车|机票|车票/.test(input)
  const type: EntryType = /花|消费|收入|打车|差旅|报销/.test(input)
    ? 'bookkeeping'
    : /研究|资料|论文|RAG/.test(input)
      ? 'research'
      : /项目|计划|任务|上线/.test(input)
        ? 'project'
        : /提醒|日程|待办|打卡|会议|开会|习惯|预约|面试|拜访|见面|复诊|考试|出差/.test(input) || hasScheduleTime || hasTravelEvent
          ? 'daily'
          : 'memo'

  const date = new Date()
  if (/后天/.test(input)) date.setDate(date.getDate() + 2)
  if (/明天/.test(input)) date.setDate(date.getDate() + 1)
  const weekdayMatch = input.match(/(这周|本周|下周)?(?:周|星期|礼拜)([一二三四五六日天])/)
  if (weekdayMatch) {
    const weekdayMap: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 }
    const targetWeekday = weekdayMap[weekdayMatch[2]]
    const currentWeekday = date.getDay()
    let offset = (targetWeekday - currentWeekday + 7) % 7
    if (weekdayMatch[1] === '下周') offset += 7
    if (offset === 0 && !weekdayMatch[1]) offset = 7
    date.setDate(date.getDate() + offset)
  }
  const timeMatch = input.match(/([01]?\d|2[0-3])[:：点时]([0-5]\d)?/)
  const time = timeMatch ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2] ?? '00'}` : /下午/.test(input) ? '14:00' : '10:00'
  const route = input.match(/从(.+?)(?:到|去|前往)([^，。,.；;]+)/)
  const location = route
    ? `${route[1].trim()} -> ${route[2].trim()}`
    : input.match(/(?:在|地点|地址|去)([^，。,.；;]+?)(?:开会|会议|讨论|沟通|见|处理|整理|$)/)?.[1]?.trim()
  const action = input.match(/(讨论|沟通|确认|复盘|处理|整理|准备|评审|开会)([^，。,.；;]*)/)
  const scheduleTitle = action?.[2]?.trim()
    ? `${action[2].trim()}${action[1]}`.slice(0, 18)
    : route
      ? `${route[1].trim()}到${route[2].trim()}`.slice(0, 18)
      : input.replace(/^(今天|明天|后天|大后天|这周|本周|下周|提醒我)/, '').replace(/^(周|星期|礼拜)[一二三四五六日天]/, '').slice(0, 18) || '日程事项'

  return {
    id: createId('entry'),
    type,
    title: type === 'bookkeeping' ? (amount ? `${amount} 元账目` : '记账记录') : input.slice(0, 18),
    summary: type === 'bookkeeping' ? `已提取金额 ${amount} 元。` : input,
    tags: type === 'bookkeeping' ? ['自动记账'] : [typeLabel[type]],
    createdAt: new Date().toISOString(),
    accent: type === 'bookkeeping' ? 'teal' : type === 'research' ? 'coral' : type === 'project' ? 'iris' : 'amber',
    payload:
      type === 'bookkeeping'
        ? {
            amount,
            direction: /收入|报销|收到/.test(input) ? 'income' : 'expense',
            category: /差旅|出差/.test(input) ? '差旅' : /打车|交通/.test(input) ? '交通出行' : '其他',
          }
        : type === 'daily'
          ? {
              schedule: [
                {
                  date: localDateKey(date),
                  time,
                  title: scheduleTitle,
                  description: input,
                  location,
                  status: 'next',
                },
              ],
            }
        : {},
  }
}

async function createAgentEntry(input: string, options?: AgentRuntimeOptions): Promise<AiEntry> {
  if (isDirectAgentEnabled) return createDirectEntry(input, options)
  if (!isRemoteAgentEnabled) return createEntryFromInput(input)

  const response = await fetch(`${AGENT_API_BASE_URL}/agent/ingest`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input, options }),
  })
  if (!response.ok) throw new Error(`Agent ingest failed with ${response.status}`)

  const result = (await response.json()) as { entry: unknown }
  return agentEntryToMobileEntry(result.entry)
}

async function patchAgentDocument(entry: AiEntry, instruction: string, options?: AgentRuntimeOptions): Promise<AiEntry> {
  if (isDirectAgentEnabled) return patchDirectDocument(entry, instruction, options)
  if (!isRemoteAgentEnabled) return patchDocument(entry, instruction)

  const response = await fetch(`${AGENT_API_BASE_URL}/agent/document-patch`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ entry: mobileEntryToAgentEntry(entry), instruction, options }),
  })
  if (!response.ok) throw new Error(`Agent document patch failed with ${response.status}`)

  const result = (await response.json()) as { entry: unknown }
  return agentEntryToMobileEntry(result.entry)
}

async function createDirectEntry(input: string, options?: AgentRuntimeOptions): Promise<AiEntry> {
  const fallback = createEntryFromInput(input)
  const raw = await directChatJson(
    [
      {
        role: 'system',
        content: [
          'You are the direct on-device agent for a personal productivity and knowledge-management app.',
          'Return JSON only with shape {"entry": AiEntry}.',
          'AiEntry.type must be one of memo, project, research, daily, bookkeeping.',
          'A sentence with date/time/travel/event is daily, not memo.',
          'Research/project requests should create a concrete document in payload.document.blocks.',
          'Bookkeeping reimbursements are income records, not deletion of the original expense.',
          'Use concise Chinese for user-facing fields.',
        ].join('\n'),
      },
      {
        role: 'user',
        content: JSON.stringify({ input, fallbackEntry: mobileEntryToAgentEntry(fallback) }),
      },
    ],
    options,
  )
  const result = raw as { entry?: unknown }
  return agentEntryToMobileEntry(result.entry ?? raw)
}

async function patchDirectDocument(entry: AiEntry, instruction: string, options?: AgentRuntimeOptions): Promise<AiEntry> {
  const raw = await directChatJson(
    [
      {
        role: 'system',
        content: [
          'You are the direct on-device document editing agent.',
          'Return JSON only with shape {"entry": AiEntry}.',
          'Preserve entry id/type/createdAt.',
          'Support add, rewrite and delete operations on payload.document.blocks.',
          'Keep research/project content concrete and useful for real work. Use Chinese.',
        ].join('\n'),
      },
      {
        role: 'user',
        content: JSON.stringify({ instruction, currentEntry: mobileEntryToAgentEntry(entry) }),
      },
    ],
    options,
  )
  const result = raw as { entry?: unknown }
  const updated = agentEntryToMobileEntry(result.entry ?? raw)
  return {
    ...updated,
    id: entry.id,
    type: entry.type,
    createdAt: entry.createdAt,
  }
}

async function directChatJson(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  options?: AgentRuntimeOptions,
) {
  if (!DIRECT_LLM_BASE_URL || !DIRECT_LLM_API_KEY) throw new Error('Direct LLM config is missing')

  const body: Record<string, unknown> = {
    model: DIRECT_LLM_MODEL,
    messages,
    temperature: 0.2,
    max_tokens: options?.enableThinking ? 2600 : 1400,
    response_format: { type: 'json_object' },
  }

  if (DIRECT_LLM_BASE_URL.includes('siliconflow')) {
    body.enable_thinking = options?.enableThinking === true
    if (options?.enableThinking) body.thinking_budget = 64
  }

  const response = await fetch(`${stripTrailingSlash(DIRECT_LLM_BASE_URL)}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${DIRECT_LLM_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Direct LLM failed with ${response.status}: ${text.slice(0, 160)}`)
  }

  const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
  const content = data.choices?.[0]?.message?.content
  if (!content) throw new Error('Direct LLM returned empty content')
  return extractJsonObject(content)
}

function agentEntryToMobileEntry(raw: unknown): AiEntry {
  const entry = raw as {
    id?: string
    type?: EntryType
    title?: string
    summary?: string
    tags?: string[]
    createdAt?: string
    payload?: Record<string, unknown>
    ui?: { accent?: Accent }
  }
  const payload = entry.payload ?? {}
  const document = payload.document as
    | {
        path?: string
        status?: KnowledgeDocument['status']
        lastEditedAt?: string
        blocks?: Array<{ type?: string; text?: string; checked?: boolean }>
        changes?: Array<{ id?: string; at?: string; summary?: string }>
      }
    | undefined

  return {
    id: entry.id ?? createId('entry'),
    type: entry.type ?? 'memo',
    title: entry.title ?? '未命名记录',
    summary: entry.summary ?? '',
    tags: Array.isArray(entry.tags) ? entry.tags : [],
    createdAt: entry.createdAt ?? new Date().toISOString(),
    accent: entry.ui?.accent ?? (entry.type === 'bookkeeping' ? 'teal' : entry.type === 'research' ? 'coral' : entry.type === 'project' ? 'iris' : 'amber'),
    payload: {
      amount: typeof payload.amount === 'number' ? payload.amount : undefined,
      direction: payload.direction === 'income' ? 'income' : payload.direction === 'expense' ? 'expense' : undefined,
      category: typeof payload.category === 'string' ? payload.category : undefined,
      progress: typeof payload.progress === 'number' ? payload.progress : undefined,
      schedule: Array.isArray(payload.schedule) ? (payload.schedule as ScheduleItem[]) : undefined,
      document: document
        ? {
            path: document.path ?? '/Mobile/未命名文档.md',
            status: document.status ?? 'draft',
            lastEditedAt: document.lastEditedAt ?? new Date().toISOString(),
            body: blocksToMobileBody(document.blocks ?? []),
            changes: (document.changes ?? []).map((change) => ({
              id: change.id ?? createId('change'),
              at: change.at ?? new Date().toISOString(),
              summary: change.summary ?? 'Agent 更新文档',
            })),
          }
        : undefined,
    },
  }
}

function rowToMobileEntry(row: Record<string, unknown>): AiEntry {
  const payload = (row.payload as Record<string, unknown> | undefined) ?? {}
  const ui = payload.ui as { accent?: Accent } | undefined
  const type = (row.type as EntryType | undefined) ?? 'memo'
  const document = payload.document as
    | {
        path?: string
        status?: KnowledgeDocument['status']
        lastEditedAt?: string
        blocks?: Array<{ type?: string; text?: string; checked?: boolean }>
        changes?: Array<{ id?: string; at?: string; summary?: string }>
      }
    | undefined

  return {
    id: String(row.id),
    type,
    title: String(row.title ?? '未命名记录'),
    summary: String(row.summary ?? ''),
    tags: Array.isArray(row.tags) ? (row.tags as string[]) : [],
    createdAt: String(row.created_at ?? new Date().toISOString()),
    accent: ui?.accent ?? accentForType(type),
    payload: {
      amount: typeof payload.amount === 'number' ? payload.amount : undefined,
      direction: payload.direction === 'income' ? 'income' : payload.direction === 'expense' ? 'expense' : undefined,
      category: typeof payload.category === 'string' ? payload.category : undefined,
      progress: typeof payload.progress === 'number' ? payload.progress : undefined,
      reimbursementStatus:
        payload.reimbursementStatus === 'reimbursed' || payload.reimbursementStatus === 'pending'
          ? payload.reimbursementStatus
          : undefined,
      schedule: Array.isArray(payload.schedule) ? (payload.schedule as ScheduleItem[]) : undefined,
      document: document
        ? {
            path: document.path ?? '/Mobile/未命名文档.md',
            status: document.status ?? 'draft',
            lastEditedAt: document.lastEditedAt ?? String(row.updated_at ?? new Date().toISOString()),
            body: blocksToMobileBody(document.blocks ?? []),
            changes: (document.changes ?? []).map((change) => ({
              id: change.id ?? createId('change'),
              at: change.at ?? new Date().toISOString(),
              summary: change.summary ?? '同步更新文档',
            })),
          }
        : undefined,
    },
  }
}

function mobileEntryToRow(entry: AiEntry) {
  const document = entry.payload.document
  const now = new Date().toISOString()

  return {
    id: entry.id,
    workspace_id: WORKSPACE_ID,
    user_id: USER_ID,
    type: entry.type,
    title: entry.title,
    summary: entry.summary,
    content_md: document?.body ?? null,
    payload: {
      ...entry.payload,
      document: document
        ? {
            path: document.path,
            status: document.status,
            owner: '我',
            lastEditedAt: document.lastEditedAt,
            properties: [{ label: '来源', value: 'iPhone App' }],
            blocks: mobileBodyToBlocks(document.body),
            changes: document.changes.map((change) => ({ ...change, actor: 'user' })),
          }
        : undefined,
      ui: {
        card: `${entry.type}_mobile`,
        accent: entry.accent,
        icon: entry.type === 'research' ? 'book' : entry.type === 'project' ? 'kanban' : 'wallet',
      },
    },
    tags: entry.tags,
    confidence: 0.9,
    occurred_at: entry.createdAt,
    created_at: entry.createdAt,
    updated_at: now,
  }
}

function mobileEntryToAgentEntry(entry: AiEntry) {
  const document = entry.payload.document
  return {
    id: entry.id,
    type: entry.type,
    title: entry.title,
    summary: entry.summary,
    tags: entry.tags,
    occurredAt: entry.createdAt,
    createdAt: entry.createdAt,
    confidence: 0.9,
    payload: {
      ...entry.payload,
      document: document
        ? {
            path: document.path,
            status: document.status,
            owner: '我',
            lastEditedAt: document.lastEditedAt,
            properties: [{ label: '来源', value: 'iPhone App' }],
            blocks: mobileBodyToBlocks(document.body),
            changes: document.changes.map((change) => ({ ...change, actor: 'agent' })),
          }
        : undefined,
    },
    ui: { card: `${entry.type}_mobile`, accent: entry.accent, icon: entry.type === 'research' ? 'book' : entry.type === 'project' ? 'kanban' : 'wallet' },
  }
}

function blocksToMobileBody(blocks: Array<{ type?: string; text?: string; checked?: boolean }>) {
  return blocks
    .map((block) => {
      if (block.type === 'heading') return `## ${block.text ?? ''}`
      if (block.type === 'todo') return `- [${block.checked ? 'x' : ' '}] ${block.text ?? ''}`
      if (block.type === 'quote' || block.type === 'callout') return `> ${block.text ?? ''}`
      if (block.type === 'divider') return '---'
      return block.text ?? ''
    })
    .filter(Boolean)
    .join('\n\n')
}

function mobileBodyToBlocks(body: string) {
  return body
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean)
    .map((block) => {
      const todoMatch = block.match(/^- \[(x|X| )\]\s+(.+)$/s)
      if (todoMatch) return { id: createId('block'), type: 'todo', text: todoMatch[2], checked: todoMatch[1].toLowerCase() === 'x' }
      if (block.startsWith('## ')) return { id: createId('block'), type: 'heading', text: block.replace(/^##\s+/, '') }
      if (block.startsWith('> ')) return { id: createId('block'), type: 'quote', text: block.replace(/^>\s?/, '') }
      if (/^---+$/.test(block)) return { id: createId('block'), type: 'divider', text: '' }
      return { id: createId('block'), type: 'paragraph', text: block }
    })
}

function patchDocument(entry: AiEntry, instruction: string): AiEntry {
  const document = entry.payload.document
  if (!document) return entry

  const line = /删除|移除/.test(instruction)
    ? '\n\n## 清理记录\n已根据指令标记需要删除或移除的过期内容，后续接入真实 Agent 后会精确 patch 到 block。'
    : `\n\n## AI 补充\n${instruction}`

  return {
    ...entry,
    summary: /改写/.test(instruction) ? `${entry.summary}（已在移动端草稿中改写）` : entry.summary,
    payload: {
      ...entry.payload,
      document: {
        ...document,
        body: `${document.body}${line}`,
        lastEditedAt: new Date().toISOString(),
        changes: [{ id: createId('change'), at: new Date().toISOString(), summary: `移动端 AI 草稿：${instruction}` }, ...document.changes],
      },
    },
  }
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.appBg,
  },
  app: {
    flex: 1,
    backgroundColor: colors.appBg,
  },
  pressFeedback: {
    opacity: 0.78,
    transform: [{ scale: 0.98 }],
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 18,
    paddingTop: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#efe7f3',
  },
  brandMark: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: colors.iris,
    shadowColor: colors.iris,
    shadowOpacity: 0.22,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  headerCopy: {
    flex: 1,
  },
  eyebrow: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0,
    textTransform: 'uppercase',
  },
  title: {
    color: colors.text,
    fontSize: 20,
    fontWeight: '800',
  },
  aiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    paddingHorizontal: 15,
    borderRadius: 999,
    backgroundColor: colors.coral,
  },
  aiPillText: {
    color: '#fff',
    fontWeight: '800',
  },
  content: {
    gap: 14,
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 98,
  },
  heroCard: {
    gap: 8,
    padding: 18,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    shadowColor: '#423454',
    shadowOpacity: 0.08,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 2,
  },
  heroTitle: {
    color: colors.text,
    fontSize: 27,
    fontWeight: '900',
    lineHeight: 32,
  },
  heroMeta: {
    color: colors.muted,
    fontSize: 13,
  },
  sectionCard: {
    gap: 12,
    padding: 15,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
    shadowColor: '#423454',
    shadowOpacity: 0.07,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '800',
  },
  scheduleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
  },
  scheduleNext: {
    borderWidth: 1,
    borderColor: colors.teal,
    backgroundColor: '#ecfffd',
  },
  scheduleTime: {
    width: 74,
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  scheduleBody: {
    flex: 1,
    minWidth: 0,
  },
  scheduleTitle: {
    flex: 1,
    color: colors.text,
    fontSize: 14,
    fontWeight: '700',
  },
  scheduleMeta: {
    marginTop: 3,
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  scheduleDone: {
    color: colors.muted,
    textDecorationLine: 'line-through',
  },
  scheduleStatusRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 7,
    paddingLeft: 84,
  },
  scheduleStatusButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 9,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    backgroundColor: colors.panel,
  },
  scheduleStatusButtonActive: {
    borderColor: colors.teal,
    backgroundColor: '#ecfffd',
  },
  scheduleStatusText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  scheduleStatusTextActive: {
    color: colors.teal,
  },
  scheduleGroupTitle: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '900',
  },
  emptyInlineText: {
    color: colors.muted,
    fontSize: 13,
  },
  financeHero: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
  },
  financeLabel: {
    color: colors.muted,
    fontSize: 13,
  },
  financeBalance: {
    fontSize: 28,
    fontWeight: '900',
  },
  incomeText: {
    color: colors.green,
  },
  expenseText: {
    color: colors.coral,
  },
  kpiGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    gap: 4,
    minHeight: 64,
    padding: 10,
    borderRadius: 8,
  },
  kpiLabel: {
    color: colors.muted,
    fontSize: 12,
  },
  kpiValue: {
    fontSize: 14,
    fontWeight: '900',
  },
  twoColumn: {
    flexDirection: 'row',
    gap: 10,
  },
  docStatCard: {
    flex: 1,
    gap: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.panel,
  },
  docStatNumber: {
    color: colors.text,
    fontSize: 34,
    fontWeight: '900',
    lineHeight: 38,
  },
  docStatMeta: {
    color: colors.muted,
    fontSize: 12,
  },
  progressTrack: {
    height: 7,
    overflow: 'hidden',
    borderRadius: 999,
    backgroundColor: colors.panelStrong,
  },
  progressFill: {
    height: '100%',
    borderRadius: 999,
  },
  openDocButton: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
  },
  openDocText: {
    fontSize: 12,
    fontWeight: '800',
  },
  docRail: {
    marginHorizontal: -18,
    paddingHorizontal: 18,
  },
  docChip: {
    width: 184,
    minHeight: 94,
    gap: 6,
    marginRight: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.panel,
    shadowColor: '#423454',
    shadowOpacity: 0.05,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 1,
  },
  docChipActive: {
    borderColor: colors.iris,
    backgroundColor: colors.panelStrong,
  },
  docChipType: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '800',
  },
  docChipTitle: {
    color: colors.text,
    fontSize: 14,
    fontWeight: '800',
  },
  documentPage: {
    gap: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.panel,
    shadowColor: '#423454',
    shadowOpacity: 0.08,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2,
  },
  docPath: {
    color: colors.muted,
    fontSize: 12,
  },
  documentTitle: {
    color: colors.text,
    fontSize: 26,
    fontWeight: '900',
    lineHeight: 31,
  },
  documentSummary: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 21,
  },
  docMetaRow: {
    flexDirection: 'row',
    gap: 8,
    flexWrap: 'wrap',
  },
  docMeta: {
    overflow: 'hidden',
    paddingHorizontal: 9,
    paddingVertical: 6,
    borderRadius: 999,
    color: colors.iris,
    backgroundColor: '#7c5cff14',
    fontSize: 12,
    fontWeight: '800',
  },
  statusPills: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  statusPill: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 999,
    backgroundColor: colors.panelStrong,
  },
  statusPillActive: {
    borderColor: colors.teal,
    backgroundColor: '#ecfffd',
  },
  statusPillText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  statusPillTextActive: {
    color: colors.teal,
  },
  progressActions: {
    flexDirection: 'row',
    gap: 8,
  },
  smallButton: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
  },
  smallButtonText: {
    color: colors.iris,
    fontSize: 12,
    fontWeight: '900',
  },
  dangerButton: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: '#ff5a7a40',
    borderRadius: 8,
    backgroundColor: '#ff5a7a10',
  },
  dangerButtonText: {
    color: colors.coral,
    fontSize: 13,
    fontWeight: '900',
  },
  documentBody: {
    color: colors.text,
    fontSize: 15,
    lineHeight: 25,
  },
  domainRail: {
    marginHorizontal: -16,
    paddingHorizontal: 16,
  },
  domainChip: {
    width: 156,
    minHeight: 78,
    gap: 5,
    marginRight: 9,
    padding: 11,
    borderWidth: 1,
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
  },
  domainChipActive: {
    backgroundColor: '#fffcfe',
  },
  domainChipTitle: {
    fontSize: 13,
    fontWeight: '900',
  },
  domainChipMeta: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16,
  },
  domainBodyCard: {
    gap: 8,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
  },
  domainBodyTitle: {
    color: colors.text,
    fontSize: 18,
    fontWeight: '900',
  },
  changeBox: {
    gap: 7,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  changeTitle: {
    color: colors.text,
    fontWeight: '800',
  },
  changeText: {
    color: colors.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  entryList: {
    gap: 10,
  },
  entryCard: {
    gap: 9,
    padding: 14,
    borderLeftWidth: 4,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.panel,
    shadowColor: '#423454',
    shadowOpacity: 0.06,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 7 },
    elevation: 2,
  },
  entryTopline: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  entryType: {
    fontSize: 12,
    fontWeight: '900',
  },
  entryDate: {
    color: colors.muted,
    fontSize: 12,
  },
  entryTitle: {
    color: colors.text,
    fontSize: 17,
    fontWeight: '900',
  },
  entrySummary: {
    color: colors.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  entryMetaLine: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  cardDeleteButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#ff5a7a30',
    borderRadius: 8,
    backgroundColor: '#ff5a7a0f',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  tag: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    color: colors.muted,
    backgroundColor: colors.panelStrong,
    fontSize: 12,
  },
  bottomNav: {
    position: 'absolute',
    left: 10,
    right: 10,
    bottom: 10,
    flexDirection: 'row',
    gap: 2,
    padding: 7,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: '#fffffff2',
    shadowColor: '#423454',
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 9 },
    elevation: 5,
  },
  navItem: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    minHeight: 48,
    justifyContent: 'center',
    borderRadius: 8,
  },
  navItemActive: {
    backgroundColor: '#f0edff',
  },
  navLabel: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '800',
  },
  navLabelActive: {
    color: colors.iris,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  modalScrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(20, 16, 28, 0.35)',
  },
  composerSheet: {
    gap: 12,
    padding: 18,
    paddingBottom: 24,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    borderTopLeftRadius: 8,
    borderTopRightRadius: 8,
    backgroundColor: colors.panel,
  },
  sheetHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sheetCloseButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
  },
  composerContext: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    minHeight: 36,
    alignItems: 'center',
    paddingHorizontal: 10,
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
  },
  composerContextText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  composerContextStrong: {
    flex: 1,
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'right',
  },
  thinkingToggle: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.panelStrong,
  },
  thinkingToggleOn: {
    borderColor: colors.iris,
    backgroundColor: '#f0edff',
  },
  thinkingSwitch: {
    width: 40,
    height: 22,
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: '#d8d1df',
  },
  thinkingSwitchOn: {
    backgroundColor: colors.iris,
  },
  thinkingKnob: {
    width: 16,
    height: 16,
    marginLeft: 3,
    borderRadius: 999,
    backgroundColor: '#fff',
  },
  thinkingKnobOn: {
    transform: [{ translateX: 18 }],
  },
  thinkingCopy: {
    flex: 1,
    gap: 2,
  },
  thinkingTitle: {
    color: colors.text,
    fontSize: 13,
    fontWeight: '800',
  },
  thinkingMeta: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 16,
  },
  input: {
    minHeight: 112,
    padding: 13,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    color: colors.text,
    backgroundColor: '#fffcfe',
    fontSize: 15,
    lineHeight: 22,
    textAlignVertical: 'top',
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickChip: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: colors.panelStrong,
  },
  quickText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  composerActions: {
    flexDirection: 'row',
    gap: 10,
  },
  micButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 8,
    backgroundColor: colors.panel,
  },
  submitButton: {
    flex: 1,
    height: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 8,
    backgroundColor: colors.text,
  },
  submitButtonDisabled: {
    opacity: 0.5,
  },
  submitText: {
    color: '#fff',
    fontWeight: '900',
  },
  emptyState: {
    minHeight: 160,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.panel,
  },
  emptyText: {
    color: colors.muted,
    fontWeight: '700',
  },
})

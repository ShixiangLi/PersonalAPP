import { useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import {
  Bar,
  BarChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
} from 'recharts'
import {
  Bell,
  BookOpen,
  BrainCircuit,
  CalendarDays,
  Check,
  ChevronRight,
  CircleDollarSign,
  FileText,
  Home,
  KanbanSquare,
  Lightbulb,
  Mic,
  Moon,
  Plus,
  Search,
  SendHorizontal,
  Sparkles,
  Sun,
  Tags,
  Trash2,
  WalletCards,
  Wifi,
  X,
  type LucideIcon,
} from 'lucide-react'
import './App.css'
import { quickPrompts, seedEntries, seedTrace } from './data/seed'
import { createAgentGateway } from './gateways/agentGateway'
import { createEntriesRepository } from './repositories/entriesRepository'
import { shouldUseDirectAgent, shouldUseRemoteAgent, shouldUseSupabase } from './config/env'
import type {
  AgentTrace,
  AiEntry,
  DocumentBlock,
  EntryFilter,
  EntryType,
  KnowledgeDocument,
  NavItem,
  ScheduleItem,
} from './types'

const THEME_KEY = 'ai-copilot-theme'
const THINKING_KEY = 'ai-copilot-thinking'
const entriesRepository = createEntriesRepository(shouldUseSupabase ? 'supabase' : 'local')
const agentGateway = createAgentGateway(shouldUseDirectAgent ? 'direct' : shouldUseRemoteAgent ? 'remote' : 'local')
const runtimeMode = {
  data: shouldUseSupabase ? 'Supabase' : 'Local',
  agent: shouldUseDirectAgent ? 'Direct LLM' : shouldUseRemoteAgent ? 'Remote API' : 'Local mock',
}

const createClientId = (prefix: string) => {
  if ('crypto' in window && 'randomUUID' in window.crypto) {
    return `${prefix}-${window.crypto.randomUUID()}`
  }

  return `${prefix}-${Date.now()}-${Math.round(Math.random() * 1000)}`
}

const navItems: NavItem[] = [
  { key: 'all', label: '总览', hint: '全部结构化记录', icon: Home },
  { key: 'memo', label: '备忘', hint: '灵感与闪念', icon: Lightbulb },
  { key: 'project', label: '项目', hint: '任务、看板、进度', icon: KanbanSquare },
  { key: 'research', label: '研究', hint: '摘要与知识沉淀', icon: BookOpen },
  { key: 'daily', label: '日程', hint: '时间、地点、事项', icon: CalendarDays },
  { key: 'bookkeeping', label: '记账', hint: '消费与图表', icon: WalletCards },
]

const iconMap: Record<string, LucideIcon> = {
  book: BookOpen,
  calendar: CalendarDays,
  kanban: KanbanSquare,
  lightbulb: Lightbulb,
  wallet: WalletCards,
}

const typeLabel: Record<EntryType, string> = {
  memo: '备忘录',
  project: '项目进展',
  research: '研究记录',
  daily: '日程',
  bookkeeping: '记账',
}

const formatDateTime = (iso: string) =>
  new Intl.DateTimeFormat('zh-CN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))

const formatWorkspaceDate = () =>
  new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
    timeZone: 'Asia/Shanghai',
  }).format(new Date())

const formatMoney = (value: number) =>
  new Intl.NumberFormat('zh-CN', {
    style: 'currency',
    currency: 'CNY',
    maximumFractionDigits: 0,
  }).format(value)

const localDateKey = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const isReimbursementExpense = (entry: AiEntry) =>
  entry.payload.direction !== 'income' &&
  /差旅|出差|住宿|酒店|机票|火车|高铁|会议|客户|报销/.test(String(entry.payload.category ?? entry.title))

const isReimbursementRelated = (entry: AiEntry) =>
  entry.payload.source === 'reimbursement' ||
  entry.payload.category === '报销收入' ||
  entry.payload.reimbursementStatus === 'reimbursed' ||
  isReimbursementExpense(entry)

const getBookkeepingStats = (entries: AiEntry[]) => {
  const bookkeepingEntries = entries
    .filter((entry) => entry.type === 'bookkeeping')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())

  const incomeEntries = bookkeepingEntries.filter((entry) => entry.payload.direction === 'income')
  const expenseEntries = bookkeepingEntries.filter((entry) => entry.payload.direction !== 'income')
  const income = incomeEntries.reduce((sum, entry) => sum + Number(entry.payload.amount ?? 0), 0)
  const expense = expenseEntries.reduce((sum, entry) => sum + Number(entry.payload.amount ?? 0), 0)
  const reimbursedIncome = incomeEntries
    .filter((entry) => entry.payload.source === 'reimbursement' || entry.payload.category === '报销收入')
    .reduce((sum, entry) => sum + Number(entry.payload.amount ?? 0), 0)
  const pendingReimbursement = expenseEntries
    .filter((entry) => isReimbursementExpense(entry))
    .filter((entry) => entry.payload.reimbursementStatus !== 'reimbursed')
    .reduce((sum, entry) => sum + Number(entry.payload.amount ?? 0), 0)

  const toCategoryData = (items: AiEntry[]) => {
    const buckets = new Map<string, number>()
    items.forEach((entry) => {
      const category = String(entry.payload.category ?? '其他')
      buckets.set(category, (buckets.get(category) ?? 0) + Number(entry.payload.amount ?? 0))
    })
    const palette = ['#2f9e91', '#ed7a5f', '#7667e8', '#e4ad35', '#56a267', '#4c8eda']
    return Array.from(buckets.entries()).map(([name, value], index) => ({
      name,
      value,
      color: palette[index % palette.length],
    }))
  }

  const timeline = Array.from({ length: 7 }).map((_, index) => {
    const date = new Date()
    date.setDate(date.getDate() - (6 - index))
    const dateKey = localDateKey(date)
    const dayEntries = bookkeepingEntries.filter((entry) => entry.createdAt.slice(0, 10) === dateKey)
    return {
      name: new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(date),
      income: dayEntries
        .filter((entry) => entry.payload.direction === 'income')
        .reduce((sum, entry) => sum + Number(entry.payload.amount ?? 0), 0),
      expense: dayEntries
        .filter((entry) => entry.payload.direction !== 'income')
        .reduce((sum, entry) => sum + Number(entry.payload.amount ?? 0), 0),
    }
  })

  return {
    entries: bookkeepingEntries,
    reimbursements: bookkeepingEntries.filter((entry) => isReimbursementRelated(entry)),
    income,
    expense,
    balance: income - expense,
    reimbursedIncome,
    pendingReimbursement,
    incomeCategories: toCategoryData(incomeEntries),
    expenseCategories: toCategoryData(expenseEntries),
    timeline,
  }
}

const documentStatusLabel: Record<string, string> = {
  draft: '草稿',
  active: '推进中',
  review: '复盘中',
  done: '已完成',
}

const documentStatusOptions: Array<{ value: KnowledgeDocument['status']; label: string }> = [
  { value: 'draft', label: '草稿' },
  { value: 'active', label: '推进中' },
  { value: 'review', label: '复盘中' },
  { value: 'done', label: '已完成' },
]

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

const getDocumentOverview = (entries: AiEntry[], type: 'project' | 'research') => {
  const documents = entries
    .filter((entry) => entry.type === type && entry.payload.document)
    .sort((a, b) => {
      const aTime = new Date(a.payload.document?.lastEditedAt ?? a.createdAt).getTime()
      const bTime = new Date(b.payload.document?.lastEditedAt ?? b.createdAt).getTime()
      return bTime - aTime
    })

  const statusWeight: Record<string, number> = {
    draft: 18,
    active: 52,
    review: 78,
    done: 100,
  }

  const statusCounts = documents.reduce<Record<string, number>>(
    (counts, entry) => {
      const status = entry.payload.document?.status ?? 'draft'
      counts[status] = (counts[status] ?? 0) + 1
      return counts
    },
    { draft: 0, active: 0, review: 0, done: 0 },
  )

  const averageProgress = documents.length
    ? Math.round(
        documents.reduce((sum, entry) => {
          if (type === 'project') return sum + Number(entry.payload.progress ?? 0)
          return sum + (statusWeight[entry.payload.document?.status ?? 'draft'] ?? 18)
        }, 0) / documents.length,
      )
    : 0

  return {
    documents,
    total: documents.length,
    active: statusCounts.active ?? 0,
    review: statusCounts.review ?? 0,
    done: statusCounts.done ?? 0,
    draft: statusCounts.draft ?? 0,
    averageProgress,
    latest: documents.slice(0, 3),
    statusData: Object.entries(statusCounts)
      .filter(([, value]) => value > 0)
      .map(([name, value], index) => ({
        name: documentStatusLabel[name] ?? name,
        value,
        color: ['#7c5cff', '#00b8a9', '#ff5a7a', '#ffb000'][index % 4],
      })),
  }
}

const getOverviewDashboardData = (entries: AiEntry[], bookkeepingStats: ReturnType<typeof getBookkeepingStats>) => {
  const dateKey = (offset = 0) => {
    const date = new Date()
    date.setDate(date.getDate() + offset)
    return localDateKey(date)
  }
  const today = dateKey()
  const tomorrow = dateKey(1)
  const schedule = entries
    .filter((entry) => entry.type === 'daily')
    .flatMap((entry) =>
      (entry.payload.schedule ?? []).map((item) => ({
        ...item,
        date: item.date ?? entry.occurredAt.slice(0, 10),
      })),
    )
    .filter((item) => item.date === today || item.date === tomorrow)
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`))

  return {
    schedule,
    todaySchedule: schedule.filter((item) => item.date === today),
    tomorrowSchedule: schedule.filter((item) => item.date === tomorrow),
    habits: [],
    finance: {
      income: bookkeepingStats.income,
      expense: bookkeepingStats.expense,
      balance: bookkeepingStats.balance,
      pendingReimbursement: bookkeepingStats.pendingReimbursement,
      timeline: bookkeepingStats.timeline,
    },
    project: getDocumentOverview(entries, 'project'),
    research: getDocumentOverview(entries, 'research'),
    totalRecords: entries.length,
  }
}

const renderInlineMarkdown = (text: string) =>
  text
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`(.+?)`/g, '<code>$1</code>')

const renderMarkdownHtml = (markdown: string) =>
  markdown
    .split(/\n{2,}/)
    .map((rawBlock) => rawBlock.trim())
    .filter(Boolean)
    .map((block) => {
      const escaped = block
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')

      const todoMatch = escaped.match(/^- \[(x|X| )\]\s+(.+)$/s)
      if (todoMatch) {
        const checked = todoMatch[1].toLowerCase() === 'x'
        return `<p class="md-task">${checked ? '☑' : '☐'} ${renderInlineMarkdown(todoMatch[2])}</p>`
      }

      if (/^---+$/.test(escaped)) return '<hr />'
      if (escaped.startsWith('## ')) return `<h2>${renderInlineMarkdown(escaped.replace(/^##\s+/, ''))}</h2>`
      if (escaped.startsWith('# ')) return `<h1>${renderInlineMarkdown(escaped.replace(/^#\s+/, ''))}</h1>`
      if (escaped.startsWith('> ')) return `<blockquote>${renderInlineMarkdown(escaped.replace(/^>\s?/, ''))}</blockquote>`
      return `<p>${renderInlineMarkdown(escaped).replace(/\n/g, '<br />')}</p>`
    })
    .join('')

const parseMarkdownTable = (markdown: string) => {
  const tableLines = markdown
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.startsWith('|') && line.endsWith('|'))

  if (tableLines.length < 2) return null

  const rows = tableLines
    .filter((line) => !/^\|\s*-+/.test(line))
    .map((line) =>
      line
        .slice(1, -1)
        .split('|')
        .map((cell) => cell.trim()),
    )
  const [headers, ...bodyRows] = rows
  if (!headers?.length || bodyRows.length === 0) return null

  return { headers, rows: bodyRows }
}

const tableToMarkdown = (headers: string[], rows: string[][]) => {
  const safeHeaders = headers.map((header) => header.trim() || '字段')
  const normalizedRows = rows
    .map((row) => safeHeaders.map((_, index) => (row[index] ?? '').trim()))
    .filter((row) => row.some(Boolean))

  return [
    `| ${safeHeaders.join(' | ')} |`,
    `| ${safeHeaders.map(() => '---').join(' | ')} |`,
    ...normalizedRows.map((row) => `| ${row.map((cell) => cell.replace(/\|/g, '/')).join(' | ')} |`),
  ].join('\n')
}

const getDefaultTable = (domain: DocumentDomainDefinition, markdown: string) => {
  const parsed = parseMarkdownTable(markdown)
  if (parsed) return parsed

  const fallback = parseMarkdownTable(domain.placeholder)
  return fallback ?? { headers: ['事项', '说明', '状态'], rows: [['', '', '']] }
}

const blocksToMarkdown = (blocks: DocumentBlock[]) =>
  blocks
    .map((block) => {
      if (block.type === 'heading') return `## ${block.text}`
      if (block.type === 'todo') return `- [${block.checked ? 'x' : ' '}] ${block.text}`
      if (block.type === 'callout') return `> ${block.text}`
      if (block.type === 'quote') return `> ${block.text}`
      if (block.type === 'divider') return '---'
      return block.text
    })
    .join('\n\n')

const markdownToBlocks = (markdown: string): DocumentBlock[] =>
  markdown
    .split(/\n{2,}/)
    .map((rawBlock) => rawBlock.trim())
    .filter(Boolean)
    .map((rawBlock) => {
      const todoMatch = rawBlock.match(/^- \[(x|X| )\]\s+(.+)$/s)
      if (todoMatch) {
        return {
          id: createClientId('block'),
          type: 'todo',
          text: todoMatch[2].trim(),
          checked: todoMatch[1].toLowerCase() === 'x',
        } satisfies DocumentBlock
      }

      if (/^---+$/.test(rawBlock)) {
        return { id: createClientId('block'), type: 'divider', text: '' } satisfies DocumentBlock
      }

      if (rawBlock.startsWith('## ')) {
        return { id: createClientId('block'), type: 'heading', text: rawBlock.replace(/^##\s+/, '') } satisfies DocumentBlock
      }

      if (rawBlock.startsWith('# ')) {
        return { id: createClientId('block'), type: 'heading', text: rawBlock.replace(/^#\s+/, '') } satisfies DocumentBlock
      }

      if (rawBlock.startsWith('> ')) {
        return { id: createClientId('block'), type: 'quote', text: rawBlock.replace(/^>\s?/, '') } satisfies DocumentBlock
      }

      return { id: createClientId('block'), type: 'paragraph', text: rawBlock } satisfies DocumentBlock
    })

type DocumentDomainDefinition = {
  key: string
  label: string
  description: string
  prompt: string
  headings: string[]
  placeholder: string
  tone: 'iris' | 'teal' | 'coral' | 'amber' | 'green'
  mode: 'markdown' | 'table'
}

const documentDomainDefinitions: Record<'project' | 'research', DocumentDomainDefinition[]> = {
  project: [
    {
      key: 'goal',
      label: '目标',
      description: '项目背景、成功标准、交付边界',
      prompt: '补充项目背景、核心目标、成功标准、验收口径和不做事项。',
      headings: ['目标', '项目目标', '背景目标', '成功标准'],
      placeholder: '- 项目要解决什么问题\n- 成功标准是什么\n- 当前阶段不做什么',
      tone: 'iris',
      mode: 'markdown',
    },
    {
      key: 'plan',
      label: '计划',
      description: '阶段拆解、里程碑、资源安排',
      prompt: '拆解阶段计划、里程碑、负责人、依赖关系和时间安排。',
      headings: ['计划', '实施计划', '任务计划', '里程碑', '实施过程'],
      placeholder: '| 阶段 | 事项 | 负责人 | 时间 | 状态 |\n| --- | --- | --- | --- | --- |\n| 第 1 阶段 | 明确范围与验收口径 | 我 | 本周 | 进行中 |\n| 第 2 阶段 | 完成核心功能联调 | 我 | 下周 | 待开始 |',
      tone: 'teal',
      mode: 'table',
    },
    {
      key: 'progress',
      label: '进展',
      description: '实施日志、完成度、变更记录',
      prompt: '整理当前进展、已完成事项、进行中事项和下一步行动。',
      headings: ['进展', '项目进展', '当前进展', '进度记录', '实施日志'],
      placeholder: '| 日期 | 进展 | 影响 | 下一步 | 状态 |\n| --- | --- | --- | --- | --- |\n| 今天 | 完成文档工作区重构 | 提升项目记录可维护性 | 真机验证 | 进行中 |',
      tone: 'green',
      mode: 'table',
    },
    {
      key: 'issues',
      label: '问题',
      description: '阻塞、风险、决策和待确认项',
      prompt: '补充阻塞问题、风险等级、决策记录和待确认事项。',
      headings: ['问题', '阻塞', '风险', '待解决问题', '决策记录'],
      placeholder: '| 类型 | 问题 | 影响 | 处理方案 | 状态 |\n| --- | --- | --- | --- | --- |\n| 风险 | 真机网络可能无法访问本机 API | 阻塞移动端联调 | 使用局域网 IP 和 HOST=0.0.0.0 | 待验证 |',
      tone: 'amber',
      mode: 'table',
    },
  ],
  research: [
    {
      key: 'goal',
      label: '目标',
      description: '研究问题、边界、评价标准',
      prompt: '明确研究问题、研究边界、核心假设和阶段目标。',
      headings: ['目标', '研究目标', '研究问题', '问题定义'],
      placeholder: '- 研究问题：\n- 研究边界：\n- 成功标准：',
      tone: 'coral',
      mode: 'markdown',
    },
    {
      key: 'innovation',
      label: '创新点',
      description: '方法假设、差异化、潜在贡献',
      prompt: '补充真实具体的创新点、已有方法不足和可能的技术贡献。',
      headings: ['创新点', '方法假设', '核心假设', '可能贡献'],
      placeholder: '- 可能创新点：\n- 与已有方法差异：\n- 需要验证的假设：',
      tone: 'iris',
      mode: 'markdown',
    },
    {
      key: 'experiment',
      label: '实验设计',
      description: '数据、指标、基线、消融实验',
      prompt: '设计实验数据、基线方法、评估指标、消融实验和失败判据。',
      headings: ['实验设计', '评估指标', '验证方案', '实验计划'],
      placeholder: '- 数据来源：\n- 基线方法：\n- 评估指标：\n- 消融实验：',
      tone: 'teal',
      mode: 'markdown',
    },
    {
      key: 'progress',
      label: '进展',
      description: '调研、实验、结论和下一步',
      prompt: '整理研究进展，包括已读资料、实验结果、阶段结论、下一步计划和状态。',
      headings: ['进展', '研究进展', '调研进展', '实验进展', '后续研究计划'],
      placeholder: '| 日期 | 工作内容 | 发现/结论 | 下一步 | 状态 |\n| --- | --- | --- | --- | --- |\n| 今天 | 梳理核心问题和实验设计 | 需要补充真实文献和对比基线 | 继续调研 | 进行中 |',
      tone: 'green',
      mode: 'table',
    },
    {
      key: 'thinking',
      label: '思考过程',
      description: '推理记录、阶段结论、开放问题',
      prompt: '记录推理过程、阶段性结论、反例、开放问题和下一步调研方向。',
      headings: ['思考过程', '阶段性结论', '研究日志', '后续研究计划'],
      placeholder: '- 当前判断：\n- 反例/疑点：\n- 下一步调研：',
      tone: 'amber',
      mode: 'markdown',
    },
  ],
}

const getDocumentDomains = (type: EntryType) =>
  type === 'project' || type === 'research' ? documentDomainDefinitions[type] : []

const normalizeHeading = (value: string) => value.trim().replace(/[：:]/g, '')

const matchesDomainHeading = (block: DocumentBlock, domain: DocumentDomainDefinition) => {
  if (block.type !== 'heading') return false
  const heading = normalizeHeading(block.text)
  return domain.headings.some((candidate) => {
    const normalizedCandidate = normalizeHeading(candidate)
    return heading === normalizedCandidate || heading.includes(normalizedCandidate)
  })
}

const findDomainRange = (
  blocks: DocumentBlock[],
  domains: DocumentDomainDefinition[],
  domain: DocumentDomainDefinition,
) => {
  const start = blocks.findIndex((block) => matchesDomainHeading(block, domain))
  if (start < 0) return null
  const end = blocks.findIndex((block, index) => index > start && domains.some((item) => matchesDomainHeading(block, item)))
  return { start, end: end < 0 ? blocks.length : end }
}

const getDomainBlocks = (
  blocks: DocumentBlock[],
  domains: DocumentDomainDefinition[],
  domain: DocumentDomainDefinition,
) => {
  const range = findDomainRange(blocks, domains, domain)
  if (!range) return []
  return blocks.slice(range.start + 1, range.end)
}

const getDomainMarkdown = (
  blocks: DocumentBlock[],
  domains: DocumentDomainDefinition[],
  domain: DocumentDomainDefinition,
) => {
  const domainBlocks = getDomainBlocks(blocks, domains, domain)
  return domainBlocks.length > 0 ? blocksToMarkdown(domainBlocks) : domain.placeholder
}

const replaceDomainMarkdown = (
  blocks: DocumentBlock[],
  domains: DocumentDomainDefinition[],
  domain: DocumentDomainDefinition,
  markdown: string,
) => {
  const cleanedMarkdown = markdown
    .trim()
    .replace(new RegExp(`^#{1,3}\\s*${domain.label}\\s*\\n+`), '')
    .trim()
  const nextSection = markdownToBlocks(`## ${domain.label}\n\n${cleanedMarkdown || domain.placeholder}`)
  const range = findDomainRange(blocks, domains, domain)

  if (!range) {
    return [...blocks, ...nextSection]
  }

  return [...blocks.slice(0, range.start), ...nextSection, ...blocks.slice(range.end)]
}

const isDocumentCommand = (input: string) => /补充|修改|改写|删除|移除|追加|增加|完善|重写|替换/.test(input)

const matchesEntryText = (entry: AiEntry, input: string) => {
  const haystack = [entry.title, entry.summary, ...entry.tags, entry.payload.category, entry.payload.subcategory]
    .filter(Boolean)
    .join(' ')

  if (/差旅|出差|报销/.test(input)) {
    return /差旅|出差|交通|酒店|机票|火车|住宿|打车/.test(haystack)
  }

  return input.split(/\s+/).some((token) => token.length > 1 && haystack.includes(token))
}

const withUserChange = (entry: AiEntry, summary: string): AiEntry => {
  const document = entry.payload.document
  if (!document) return entry

  return {
    ...entry,
    payload: {
      ...entry.payload,
      document: {
        ...document,
        lastEditedAt: new Date().toISOString(),
        changes: [
          {
            id: createClientId('change'),
            at: new Date().toISOString(),
            actor: 'user',
            summary,
          },
          ...document.changes,
        ],
      },
    },
  }
}

const buildDocumentContextInstruction = (
  instruction: string,
  entry: AiEntry,
  domain?: DocumentDomainDefinition,
) => {
  const contextParts = [
    `当前界面=${typeLabel[entry.type]}`,
    `当前文档=${entry.title}`,
    domain ? `当前功能域=${domain.label}` : '',
    domain ? `功能域说明=${domain.description}` : '',
  ].filter(Boolean)

  return `${instruction}\n\n[界面上下文]\n${contextParts.join('\n')}\n请优先在当前功能域内执行用户意图；如果用户明确指定其他功能域，再切换到对应功能域。`
}

function App() {
  const [entries, setEntries] = useState<AiEntry[]>(seedEntries)
  const [activeFilter, setActiveFilter] = useState<EntryFilter>('all')
  const [activeDocumentId, setActiveDocumentId] = useState('entry-project-mvp')
  const [input, setInput] = useState('今天打车花了30')
  const [isComposerOpen, setIsComposerOpen] = useState(false)
  const [isProcessing, setIsProcessing] = useState(false)
  const [systemMessage, setSystemMessage] = useState(`${runtimeMode.data} data · ${runtimeMode.agent} agent`)
  const [trace, setTrace] = useState<AgentTrace>(seedTrace)
  const [theme, setTheme] = useState(() => window.localStorage.getItem(THEME_KEY) || 'light')
  const [isThinkingEnabled, setIsThinkingEnabled] = useState(() => window.localStorage.getItem(THINKING_KEY) === 'true')
  const [activeDocumentDomain, setActiveDocumentDomain] = useState('goal')
  const workspaceDate = useMemo(() => formatWorkspaceDate(), [])

  useEffect(() => {
    let isMounted = true

    entriesRepository
      .list()
      .then((loadedEntries) => {
        if (!isMounted) return
        setEntries(loadedEntries)
        setSystemMessage(`${runtimeMode.data} data · ${runtimeMode.agent} agent`)
      })
      .catch((error: unknown) => {
        if (!isMounted) return
        setEntries(seedEntries)
        setSystemMessage(`数据源读取失败，已回退到演示数据：${String(error)}`)
      })

    const unsubscribe = entriesRepository.subscribe?.(
      (syncedEntries) => {
        if (!isMounted) return
        setEntries(syncedEntries)
        setSystemMessage(`${runtimeMode.data} 实时同步完成 · ${runtimeMode.agent} agent`)
      },
      (error) => {
        if (!isMounted) return
        setSystemMessage(`实时同步暂不可用，继续使用本地缓存：${String(error)}`)
      },
    )

    return () => {
      isMounted = false
      unsubscribe?.()
    }
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    window.localStorage.setItem(THEME_KEY, theme)
  }, [theme])

  useEffect(() => {
    window.localStorage.setItem(THINKING_KEY, String(isThinkingEnabled))
  }, [isThinkingEnabled])

  const filteredEntries = useMemo(() => {
    if (activeFilter === 'all') return entries
    return entries.filter((entry) => entry.type === activeFilter)
  }, [activeFilter, entries])

  const isDocumentWorkspace = activeFilter === 'project' || activeFilter === 'research'
  const isDashboard = activeFilter === 'all'
  const bookkeepingStats = useMemo(() => getBookkeepingStats(entries), [entries])
  const overviewData = useMemo(() => getOverviewDashboardData(entries, bookkeepingStats), [entries, bookkeepingStats])

  const documentEntries = useMemo(
    () => entries.filter((entry) => (entry.type === 'project' || entry.type === 'research') && entry.payload.document),
    [entries],
  )

  const visibleDocumentEntries = useMemo(() => {
    if (!isDocumentWorkspace) return []
    return documentEntries.filter((entry) => entry.type === activeFilter)
  }, [activeFilter, documentEntries, isDocumentWorkspace])

  const selectedDocumentEntry = useMemo(
    () => visibleDocumentEntries.find((entry) => entry.id === activeDocumentId) ?? visibleDocumentEntries[0],
    [activeDocumentId, visibleDocumentEntries],
  )

  const activeDocumentDomainDefinition = useMemo(() => {
    if (!selectedDocumentEntry) return undefined
    const domains = getDocumentDomains(selectedDocumentEntry.type)
    return domains.find((domain) => domain.key === activeDocumentDomain) ?? domains[0]
  }, [activeDocumentDomain, selectedDocumentEntry])

  const saveEntryUpdate = async (entry: AiEntry, summary = '用户手动修改内容') => {
    const nextEntry = withUserChange(entry, summary)
    await entriesRepository.upsert(nextEntry)
    setEntries((current) => current.map((item) => (item.id === nextEntry.id ? nextEntry : item)))
    setSystemMessage(summary)
    return nextEntry
  }

  const handleDeleteEntry = async (entry: AiEntry) => {
    const confirmed = window.confirm(`删除「${entry.title}」？此操作会从当前数据源移除。`)
    if (!confirmed) return

    await entriesRepository.delete(entry.id)
    const nextEntries = entries.filter((item) => item.id !== entry.id)
    setEntries(nextEntries)
    if (activeDocumentId === entry.id) {
      const nextDocument = nextEntries.find((item) => item.type === entry.type && item.payload.document)
      setActiveDocumentId(nextDocument?.id ?? '')
    }
    setTrace({
      id: createClientId('trace'),
      input: `删除 ${entry.title}`,
      intent: `${entry.type}.delete_entry`,
      model: 'client-ui-actions-v1',
      confidence: 0.96,
      outputPreview: `已删除 ${entry.title}。`,
      steps: [
        { label: '用户确认', detail: '点击删除并确认', status: 'done' },
        { label: '写入数据源', detail: `删除 entry=${entry.id}`, status: 'done' },
        { label: '刷新视图', detail: '更新列表、总览和文档选择', status: 'done' },
      ],
    })
    setSystemMessage(`已删除 ${entry.title}`)
  }

  const updateDocumentStatus = async (entry: AiEntry, status: KnowledgeDocument['status']) => {
    const document = entry.payload.document
    if (!document) return

    const progress = entry.type === 'project' ? progressByDocumentStatus[status] : entry.payload.progress
    await saveEntryUpdate(
      {
        ...entry,
        payload: {
          ...entry.payload,
          progress,
          document: {
            ...document,
            status,
          },
        },
      },
      `用户将文档状态改为${documentStatusLabel[status]}`,
    )
  }

  const updateProjectProgress = async (entry: AiEntry, progress: number) => {
    const document = entry.payload.document
    const nextProgress = Math.max(0, Math.min(100, Math.round(progress)))
    await saveEntryUpdate(
      {
        ...entry,
        payload: {
          ...entry.payload,
          progress: nextProgress,
          document: document
            ? {
                ...document,
                status: statusFromProgress(nextProgress),
              }
            : document,
        },
      },
      `用户将项目进度改为 ${nextProgress}%`,
    )
  }

  const createReimbursementForEntry = async (target: AiEntry, instruction = `${target.title}已报销`) => {
    if (target.payload.direction === 'income' || target.payload.reimbursementStatus === 'reimbursed') return false

    const now = new Date().toISOString()
    const reimbursementEntry: AiEntry = {
      id: createClientId('entry'),
      type: 'bookkeeping',
      title: `${target.title}报销收入`,
      summary: `收到 ${target.title} 报销 ${formatMoney(Number(target.payload.amount ?? 0))}。`,
      tags: Array.from(new Set(['收入', '报销', ...target.tags.filter((tag) => tag !== '自动记账')])),
      occurredAt: now,
      createdAt: now,
      confidence: 0.88,
      payload: {
        amount: Number(target.payload.amount ?? 0),
        currency: target.payload.currency ?? 'CNY',
        direction: 'income',
        category: '报销收入',
        subcategory: target.payload.category ?? '差旅',
        reimbursementForEntryId: target.id,
        source: 'reimbursement',
      },
      ui: {
        card: 'income_compact',
        accent: 'green',
        icon: 'wallet',
      },
    }

    const markedExpense: AiEntry = {
      ...target,
      summary: `${target.summary.replace(/。$/, '')}，已有对应报销收入。`,
      tags: Array.from(new Set([...target.tags, '已报销', '保留支出'])),
      payload: {
        ...target.payload,
        reimbursed: true,
        reimbursementStatus: 'reimbursed',
        reimbursedAt: now,
        reimbursementEntryId: reimbursementEntry.id,
      },
    }

    const nextEntries = [reimbursementEntry, ...entries.map((entry) => (entry.id === target.id ? markedExpense : entry))]
    await entriesRepository.saveAll(nextEntries)
    setEntries(nextEntries)
    setTrace({
      id: createClientId('trace'),
      input: instruction,
      intent: 'bookkeeping.create_reimbursement_income',
      model: 'client-context-rules-v1',
      confidence: 0.88,
      outputPreview: `已新增 ${formatMoney(Number(target.payload.amount ?? 0))} 报销收入，并保留原支出。`,
      steps: [
        { label: '识别后续动作', detail: '检测到报销语义', status: 'done' },
        { label: '匹配历史账目', detail: `匹配 ${target.title}`, status: 'done' },
        { label: '新增收入记录', detail: '创建 category=报销收入 的收入记录', status: 'done' },
        { label: '关联原支出', detail: '原支出保留，并关联 reimbursementEntryId', status: 'done' },
      ],
    })
    setSystemMessage(`已新增 ${target.title} 的报销收入`)
    setActiveFilter('bookkeeping')
    return true
  }

  const findDocumentTarget = (instruction: string) => {
    if (isDocumentWorkspace && selectedDocumentEntry) return selectedDocumentEntry
    if (!isDocumentCommand(instruction)) return undefined

    const looksLikeEntryDeletion = /删除|移除|作废/.test(instruction) && /记录|账目|卡片|流水/.test(instruction)
    if (looksLikeEntryDeletion && !/文档|章节|段落|内容|Markdown/.test(instruction)) return undefined

    const hasDocumentContext = /文档|研究|项目|计划|章节|段落|Markdown|实施|评估|假设|里程碑|风险|结论|进展/.test(instruction)
    if (!hasDocumentContext) return undefined

    const targetType: 'project' | 'research' | undefined = /研究|论文|资料|RAG|假设|结论/.test(instruction)
      ? 'research'
      : /项目|任务|里程碑|实施|上线|排期|验收/.test(instruction)
        ? 'project'
        : isDocumentWorkspace
          ? activeFilter
          : undefined

    if (!targetType) return selectedDocumentEntry

    const candidates = documentEntries.filter((entry) => entry.type === targetType)
    return (
      candidates.find((entry) => entry.id === activeDocumentId) ??
      candidates.find((entry) => matchesEntryText(entry, instruction)) ??
      candidates[0]
    )
  }

  const handleSubmit = async (event?: FormEvent) => {
    event?.preventDefault()
    const trimmed = input.trim()
    if (!trimmed || isProcessing) return

    setIsProcessing(true)
    try {
      const documentTarget = findDocumentTarget(trimmed)
      if (documentTarget) {
        const contextualInstruction =
          documentTarget.id === selectedDocumentEntry?.id
            ? buildDocumentContextInstruction(trimmed, documentTarget, activeDocumentDomainDefinition)
            : trimmed
        const result = await agentGateway.patchDocument(documentTarget, contextualInstruction, { enableThinking: isThinkingEnabled })
        await entriesRepository.upsert(result.entry)
        setEntries((current) => current.map((item) => (item.id === documentTarget.id ? result.entry : item)))
        setTrace(result.trace)
        setActiveDocumentId(result.entry.id)
        setActiveFilter(result.entry.type)
        setSystemMessage(`已通过 ${runtimeMode.agent} 修改文档`)
        setInput('')
        setIsComposerOpen(false)
        return
      }

      const handledExistingEntry = await applyNaturalLanguageEntryUpdate(trimmed)
      if (handledExistingEntry) {
        setInput('')
        setIsComposerOpen(false)
        return
      }

      const result = await agentGateway.ingest(trimmed, { enableThinking: isThinkingEnabled })
      await entriesRepository.upsert(result.entry)
      setEntries((current) => [result.entry, ...current])
      setTrace(result.trace)
      setSystemMessage(`已通过 ${runtimeMode.agent} 创建 ${typeLabel[result.entry.type]}`)
      if (result.entry.type === 'project' || result.entry.type === 'research') {
        setActiveDocumentId(result.entry.id)
        setActiveFilter(result.entry.type)
      }
      setInput('')
      setIsComposerOpen(false)
    } catch (error) {
      setSystemMessage(`Agent 处理失败：${String(error)}`)
    } finally {
      setIsProcessing(false)
    }
  }

  const applyNaturalLanguageEntryUpdate = async (instruction: string) => {
    const now = new Date().toISOString()

    if (/报销/.test(instruction)) {
      const target = entries.find(
        (entry) =>
          entry.type === 'bookkeeping' &&
          entry.payload.direction !== 'income' &&
          entry.payload.reimbursementStatus !== 'reimbursed' &&
          matchesEntryText(entry, instruction),
      )

      if (!target) return false
      return createReimbursementForEntry(target, instruction)
    }

    if (/删除|移除|作废/.test(instruction)) {
      const targetType: EntryType | undefined = /记账|账目|消费|差旅|报销/.test(instruction)
        ? 'bookkeeping'
        : /研究/.test(instruction)
          ? 'research'
          : /项目/.test(instruction)
            ? 'project'
            : /备忘|灵感/.test(instruction)
              ? 'memo'
              : undefined

      const target = entries.find(
        (entry) => (!targetType || entry.type === targetType) && matchesEntryText(entry, instruction),
      )
      if (!target) return false

      const nextEntries = entries.filter((entry) => entry.id !== target.id)
      await entriesRepository.delete(target.id)
      setEntries(nextEntries)
      setTrace({
        id: createClientId('trace'),
        input: instruction,
        intent: `${target.type}.delete_entry`,
        model: 'client-context-rules-v1',
        confidence: 0.82,
        outputPreview: `已删除 ${target.title}。`,
        steps: [
          { label: '识别删除动作', detail: '检测到删除/移除语义', status: 'done' },
          { label: '匹配记录', detail: `匹配 ${target.title}`, status: 'done' },
          { label: '写入数据源', detail: '从 entries 中删除记录', status: 'done' },
        ],
      })
      setSystemMessage(`已删除 ${target.title}`)
      return true
    }

    const amountMatch = instruction.match(/(?:改成|改为|修改为|更正为|变成)\s*(\d+(?:\.\d+)?)/)
    if (amountMatch) {
      const target = entries.find((entry) => entry.type === 'bookkeeping' && matchesEntryText(entry, instruction))
      if (!target) return false

      const amount = Number(amountMatch[1])
      const updatedEntry: AiEntry = {
        ...target,
        summary: `${target.title} 金额已更正为 ${amount} 元。`,
        payload: {
          ...target.payload,
          amount,
          correctedAt: now,
        },
      }

      await entriesRepository.upsert(updatedEntry)
      setEntries((current) => current.map((entry) => (entry.id === target.id ? updatedEntry : entry)))
      setTrace({
        id: createClientId('trace'),
        input: instruction,
        intent: 'bookkeeping.update_amount',
        model: 'client-context-rules-v1',
        confidence: 0.84,
        outputPreview: `${target.title} 金额已更新为 ${amount} 元。`,
        steps: [
          { label: '识别修改动作', detail: '检测到金额更正语义', status: 'done' },
          { label: '匹配历史账目', detail: `匹配 ${target.title}`, status: 'done' },
          { label: '更新金额', detail: `amount=${amount}`, status: 'done' },
        ],
      })
      setSystemMessage(`已更正 ${target.title} 金额`)
      setActiveFilter('bookkeeping')
      return true
    }

    return false
  }

  const handleManualEntryUpdate = async (entry: AiEntry, summary = '用户手动修改内容') => {
    await saveEntryUpdate(entry, summary)
  }

  const resetDemo = async () => {
    const resetEntries = await entriesRepository.reset()
    setEntries(resetEntries)
    setTrace(seedTrace)
    setActiveDocumentId('entry-project-mvp')
    setActiveFilter('all')
    setSystemMessage('已重置为第一版演示数据')
  }

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="主导航">
        <div className="brand">
          <div className="brand-mark">
            <BrainCircuit size={24} />
          </div>
          <div>
            <strong>AI智能协同助理</strong>
            <span>Personal OS</span>
          </div>
        </div>

        <nav className="nav-list">
          {navItems.map((item) => {
            const Icon = item.icon
            const active = activeFilter === item.key

            return (
              <button
                aria-current={active ? 'page' : undefined}
                aria-label={`${item.label}：${item.hint}`}
                className={active ? 'nav-item active' : 'nav-item'}
                key={item.key}
                onClick={() => setActiveFilter(item.key)}
                type="button"
                title={item.hint}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="sync-panel">
          <div className="sync-icon">
            <Wifi size={18} />
          </div>
          <div>
            <strong>{runtimeMode.data} 优先</strong>
            <span>{systemMessage}</span>
          </div>
        </div>
      </aside>

      <main className="workspace">
        <header className="topbar">
          <div className="topbar-copy">
            <span className="eyebrow">{workspaceDate} · Asia/Shanghai</span>
            <h1>把模糊输入变成结构化行动</h1>
          </div>

          <div className="topbar-actions">
            <button aria-label="搜索" className="icon-button" type="button" title="搜索">
              <Search size={18} />
            </button>
            <button aria-label="通知" className="icon-button" type="button" title="通知">
              <Bell size={18} />
            </button>
            <button
              aria-label={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
              className="icon-button"
              type="button"
              title={theme === 'dark' ? '切换浅色模式' : '切换深色模式'}
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </div>
        </header>

        {isDashboard ? (
          <OverviewDashboard
            data={overviewData}
            onOpenDocument={(entry) => {
              setActiveDocumentId(entry.id)
              setActiveFilter(entry.type)
            }}
            onResetDemo={resetDemo}
            trace={trace}
          />
        ) : null}

        {isDocumentWorkspace ? (
          <DocumentSystem
            activeDomainKey={activeDocumentDomain}
            documents={visibleDocumentEntries}
            onDeleteEntry={handleDeleteEntry}
            onSelectDomain={setActiveDocumentDomain}
            onManualUpdate={handleManualEntryUpdate}
            onProjectProgressChange={updateProjectProgress}
            onSelectDocument={setActiveDocumentId}
            onStatusChange={updateDocumentStatus}
            selected={selectedDocumentEntry}
          />
        ) : null}

        {activeFilter === 'bookkeeping' ? (
          <BookkeepingDashboard
            stats={bookkeepingStats}
            onCreateReimbursement={createReimbursementForEntry}
            onDeleteEntry={handleDeleteEntry}
            onUpdateEntry={handleManualEntryUpdate}
          />
        ) : null}

        {!isDashboard && !isDocumentWorkspace && activeFilter !== 'bookkeeping' ? (
          <section className="content-grid focus-content-grid">
            <section className="feed-panel">
              <div className="section-head">
                <div>
                  <span className="eyebrow">{typeLabel[activeFilter]}</span>
                  <h2>专注列表</h2>
                </div>
                <button className="ghost-button" type="button" onClick={resetDemo}>
                  <Check size={16} />
                  <span>重置演示</span>
                </button>
              </div>

              <div className="entry-list">
                {filteredEntries.map((entry) => (
                  <EntryCard
                    entry={entry}
                    key={entry.id}
                    onDeleteEntry={handleDeleteEntry}
                    onProjectProgressChange={updateProjectProgress}
                    onStatusChange={updateDocumentStatus}
                    onUpdateEntry={handleManualEntryUpdate}
                    onOpenDocument={
                      entry.type === 'project' || entry.type === 'research'
                        ? () => {
                            setActiveDocumentId(entry.id)
                            setActiveFilter(entry.type)
                          }
                        : undefined
                    }
                  />
                ))}
              </div>
            </section>

            <WorkspaceSummary activeFilter={activeFilter} entries={filteredEntries} systemMessage={systemMessage} trace={trace} />
          </section>
        ) : null}
      </main>

      <button aria-label="打开 AI 自然语言助手" className="floating-composer-button" onClick={() => setIsComposerOpen(true)} type="button">
        <Sparkles size={20} />
        <span>新建 / 改写</span>
      </button>

      {isComposerOpen ? (
        <ComposerModal
          input={input}
          isProcessing={isProcessing}
          activeFilter={activeFilter}
          selectedDocument={selectedDocumentEntry}
          activeDomain={activeDocumentDomainDefinition}
          isThinkingEnabled={isThinkingEnabled}
          onClose={() => setIsComposerOpen(false)}
          onInputChange={setInput}
          onThinkingEnabledChange={setIsThinkingEnabled}
          onSubmit={handleSubmit}
        />
      ) : null}
    </div>
  )
}

function OverviewDashboard({
  data,
  trace,
  onOpenDocument,
  onResetDemo,
}: {
  data: ReturnType<typeof getOverviewDashboardData>
  trace: AgentTrace
  onOpenDocument: (entry: AiEntry) => void
  onResetDemo: () => void
}) {
  return (
    <section className="overview-dashboard" aria-label="总览数据看板">
      <div className="overview-hero-panel">
        <div>
          <span className="eyebrow">Overview</span>
          <h2>今日工作台</h2>
        </div>
        <div className="overview-hero-stats">
          <OverviewKpi icon={FileText} label="结构化记录" value={String(data.totalRecords)} tone="iris" />
          <OverviewKpi
            icon={CalendarDays}
            label="今明日程"
            value={`${data.todaySchedule.length}/${data.tomorrowSchedule.length}`}
            tone="green"
          />
          <OverviewKpi icon={Sparkles} label="最近意图" value={trace.intent.split('.').at(-1) ?? trace.intent} tone="coral" />
        </div>
        <button className="ghost-button" type="button" onClick={onResetDemo}>
          <Check size={16} />
          <span>重置演示</span>
        </button>
      </div>

      <div className="overview-grid">
        <section className="overview-panel today-overview">
          <div className="section-head compact">
            <div>
              <span className="eyebrow">Today / Tomorrow</span>
              <h3>今明日程</h3>
            </div>
            <CalendarDays size={18} />
          </div>
          <div className="overview-schedule schedule-day-group">
            {data.schedule.length > 0 ? (
              <>
                <strong>今日</strong>
                {data.todaySchedule.length > 0 ? (
                  data.todaySchedule.map((item) => <ScheduleRow item={item} key={`${item.date}-${item.time}-${item.title}`} />)
                ) : (
                  <p className="empty-bookkeeping-text">今日暂无日程</p>
                )}
                <strong>明日</strong>
                {data.tomorrowSchedule.length > 0 ? (
                  data.tomorrowSchedule.map((item) => <ScheduleRow item={item} key={`${item.date}-${item.time}-${item.title}`} />)
                ) : (
                  <p className="empty-bookkeeping-text">明日暂无日程</p>
                )}
              </>
            ) : (
              <p className="empty-bookkeeping-text">今明两天暂无日程</p>
            )}
          </div>
        </section>

        <section className="overview-panel finance-overview">
          <div className="section-head compact">
            <div>
              <span className="eyebrow">Wallet</span>
              <h3>账目概况</h3>
            </div>
            <CircleDollarSign size={18} />
          </div>
          <div className="finance-balance-line">
            <span>当前收支</span>
            <strong className={data.finance.balance >= 0 ? 'income' : 'expense'}>{formatMoney(data.finance.balance)}</strong>
          </div>
          <div className="overview-money-grid">
            <span>
              收入
              <b>{formatMoney(data.finance.income)}</b>
            </span>
            <span>
              支出
              <b>{formatMoney(data.finance.expense)}</b>
            </span>
            <span>
              待报销
              <b>{formatMoney(data.finance.pendingReimbursement)}</b>
            </span>
          </div>
          <div className="overview-chart">
            <ResponsiveContainer width="100%" height={150}>
              <BarChart data={data.finance.timeline} margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
                <Tooltip cursor={{ fill: 'rgba(124, 92, 255, 0.08)' }} />
                <Bar dataKey="income" name="收入" fill="#25b86a" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="支出" fill="#ff5a7a" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <DocumentOverviewPanel
          icon={KanbanSquare}
          label="Projects"
          title="项目概况"
          data={data.project}
          emptyText="暂无项目文档"
          onOpenDocument={onOpenDocument}
          tone="iris"
        />

        <DocumentOverviewPanel
          icon={BookOpen}
          label="Research"
          title="科研概况"
          data={data.research}
          emptyText="暂无研究文档"
          onOpenDocument={onOpenDocument}
          tone="coral"
        />

        <section className="overview-panel agent-overview">
          <div className="section-head compact">
            <div>
              <span className="eyebrow">Agent</span>
              <h3>最近一次操作</h3>
            </div>
            <Sparkles size={18} />
          </div>
          <div className="trace-box">
            <strong>{trace.intent}</strong>
            <p>{trace.outputPreview}</p>
          </div>
        </section>
      </div>
    </section>
  )
}

function OverviewKpi({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: LucideIcon
  label: string
  value: string
  tone: 'iris' | 'green' | 'coral'
}) {
  return (
    <article className={`overview-kpi ${tone}`}>
      <Icon size={17} />
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  )
}

function DocumentOverviewPanel({
  icon: Icon,
  label,
  title,
  data,
  emptyText,
  tone,
  onOpenDocument,
}: {
  icon: LucideIcon
  label: string
  title: string
  data: ReturnType<typeof getDocumentOverview>
  emptyText: string
  tone: 'iris' | 'coral'
  onOpenDocument: (entry: AiEntry) => void
}) {
  return (
    <section className={`overview-panel document-overview ${tone}`}>
      <div className="section-head compact">
        <div>
          <span className="eyebrow">{label}</span>
          <h3>{title}</h3>
        </div>
        <Icon size={18} />
      </div>

      <div className="document-overview-topline">
        <strong>{data.total}</strong>
        <span>平均进展 {data.averageProgress}%</span>
      </div>
      <div className="overview-progress-line">
        <i style={{ width: `${data.averageProgress}%` }} />
      </div>

      <div className="overview-status-grid">
        <span>
          推进中
          <b>{data.active}</b>
        </span>
        <span>
          复盘中
          <b>{data.review}</b>
        </span>
        <span>
          已完成
          <b>{data.done}</b>
        </span>
      </div>

      <div className="document-overview-body">
        {data.statusData.length > 0 ? (
          <ResponsiveContainer width={112} height={112}>
            <PieChart>
              <Pie data={data.statusData} dataKey="value" innerRadius={34} outerRadius={52} paddingAngle={4} stroke="none">
                {data.statusData.map((item) => (
                  <Cell fill={item.color} key={item.name} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
        ) : null}

        <div className="document-snapshot-list">
          {data.latest.length > 0 ? (
            data.latest.map((entry) => (
              <button className="document-snapshot" key={entry.id} type="button" onClick={() => onOpenDocument(entry)}>
                <strong>{entry.title}</strong>
                <span>{documentStatusLabel[entry.payload.document?.status ?? 'draft']}</span>
              </button>
            ))
          ) : (
            <p className="empty-bookkeeping-text">{emptyText}</p>
          )}
        </div>
      </div>
    </section>
  )
}

function BookkeepingDashboard({
  stats,
  onCreateReimbursement,
  onDeleteEntry,
  onUpdateEntry,
}: {
  stats: ReturnType<typeof getBookkeepingStats>
  onCreateReimbursement: (entry: AiEntry) => void
  onDeleteEntry: (entry: AiEntry) => void
  onUpdateEntry: (entry: AiEntry, summary?: string) => void
}) {
  const dailyEntries = stats.entries.filter(
    (entry) => !isReimbursementRelated(entry),
  )

  return (
    <section className="bookkeeping-dashboard" aria-label="记账看板">
      <div className="bookkeeping-summary-grid">
        <FinanceSummaryCard label="当前结余" value={stats.balance} tone={stats.balance >= 0 ? 'income' : 'expense'} />
        <FinanceSummaryCard label="总收入" value={stats.income} tone="income" />
        <FinanceSummaryCard label="总支出" value={stats.expense} tone="expense" />
        <FinanceSummaryCard label="报销已收" value={stats.reimbursedIncome} tone="income" />
        <FinanceSummaryCard label="待报销" value={stats.pendingReimbursement} tone="warning" />
      </div>

      <div className="bookkeeping-grid">
        <section className="bookkeeping-panel wide">
          <div className="section-head compact">
            <div>
              <span className="eyebrow">Cash Flow</span>
              <h3>近 7 日收支</h3>
            </div>
            <CircleDollarSign size={18} />
          </div>
          <div className="cashflow-chart">
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={stats.timeline} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fontSize: 12 }} />
                <Tooltip cursor={{ fill: 'rgba(47, 158, 145, 0.08)' }} />
                <Bar dataKey="income" name="收入" fill="#56a267" radius={[4, 4, 0, 0]} />
                <Bar dataKey="expense" name="支出" fill="#ed7a5f" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <CategoryPanel title="支出分类" type="expense" data={stats.expenseCategories} />
        <CategoryPanel title="收入分类" type="income" data={stats.incomeCategories} />

        <section className="bookkeeping-panel reimbursement-panel">
          <div className="section-head compact">
            <div>
              <span className="eyebrow">Reimbursement</span>
              <h3>报销情况</h3>
            </div>
            <WalletCards size={18} />
          </div>
          <div className="reimbursement-summary">
            <span>
              待报销
              <b>{formatMoney(stats.pendingReimbursement)}</b>
            </span>
            <span>
              已到账
              <b>{formatMoney(stats.reimbursedIncome)}</b>
            </span>
          </div>
          <div className="reimbursement-list">
            {stats.reimbursements.length > 0 ? (
              stats.reimbursements.map((entry) => (
                <LedgerRow
                  entry={entry}
                  key={entry.id}
                  compact
                  onCreateReimbursement={onCreateReimbursement}
                  onDeleteEntry={onDeleteEntry}
                  onUpdateEntry={onUpdateEntry}
                />
              ))
            ) : (
              <p className="empty-bookkeeping-text">暂无报销相关记录</p>
            )}
          </div>
        </section>

        <section className="bookkeeping-panel ledger-panel">
          <div className="section-head compact">
            <div>
              <span className="eyebrow">Daily Ledger</span>
              <h3>日常流水</h3>
            </div>
            <WalletCards size={18} />
          </div>
          <div className="ledger-list">
            {dailyEntries.map((entry) => (
              <LedgerRow
                entry={entry}
                key={entry.id}
                onCreateReimbursement={onCreateReimbursement}
                onDeleteEntry={onDeleteEntry}
                onUpdateEntry={onUpdateEntry}
              />
            ))}
            {dailyEntries.length === 0 ? <p className="empty-bookkeeping-text">暂无日常流水</p> : null}
          </div>
        </section>
      </div>
    </section>
  )
}

function FinanceSummaryCard({
  label,
  value,
  tone,
}: {
  label: string
  value: number
  tone: 'income' | 'expense' | 'warning'
}) {
  return (
    <article className={`finance-summary-card ${tone}`}>
      <span>{label}</span>
      <strong>{formatMoney(value)}</strong>
    </article>
  )
}

function CategoryPanel({
  title,
  type,
  data,
}: {
  title: string
  type: 'income' | 'expense'
  data: Array<{ name: string; value: number; color?: string }>
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0)

  return (
    <section className="bookkeeping-panel">
      <div className="section-head compact">
        <div>
          <span className="eyebrow">{type === 'income' ? 'Income' : 'Expense'}</span>
          <h3>{title}</h3>
        </div>
        <Tags size={18} />
      </div>
      {data.length > 0 ? (
        <div className="bookkeeping-category-layout">
          <ResponsiveContainer width={136} height={136}>
            <PieChart>
              <Pie data={data} dataKey="value" innerRadius={42} outerRadius={62} paddingAngle={4} stroke="none">
                {data.map((item) => (
                  <Cell fill={item.color} key={item.name} />
                ))}
              </Pie>
            </PieChart>
          </ResponsiveContainer>
          <div className="bookkeeping-category-list">
            {data.map((item) => (
              <div key={item.name}>
                <span>
                  <i style={{ background: item.color }} />
                  {item.name}
                </span>
                <strong>{formatMoney(item.value)}</strong>
                <small>{total ? Math.round((item.value / total) * 100) : 0}%</small>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <p className="empty-bookkeeping-text">暂无{title}</p>
      )}
    </section>
  )
}

function LedgerRow({
  entry,
  compact,
  onCreateReimbursement,
  onDeleteEntry,
  onUpdateEntry,
}: {
  entry: AiEntry
  compact?: boolean
  onCreateReimbursement: (entry: AiEntry) => void
  onDeleteEntry: (entry: AiEntry) => void
  onUpdateEntry: (entry: AiEntry, summary?: string) => void
}) {
  const isIncome = entry.payload.direction === 'income'
  const amount = Number(entry.payload.amount ?? 0)
  const reimbursed = entry.payload.reimbursementStatus === 'reimbursed'

  return (
    <article className={compact ? (isIncome ? 'ledger-row income compact' : 'ledger-row expense compact') : isIncome ? 'ledger-row income' : 'ledger-row expense'}>
      <div>
        <span className="ledger-type">{isIncome ? '收入' : '支出'}</span>
        <InlineTextEditor
          ariaLabel="流水标题"
          className="ledger-title-editor"
          key={`${entry.id}-ledger-title`}
          value={entry.title}
          onCommit={(value) => onUpdateEntry({ ...entry, title: value }, '用户修改流水标题')}
        />
        <small>
          {String(entry.payload.category ?? '未分类')} · {formatDateTime(entry.createdAt)}
          {reimbursed ? ' · 已报销' : ''}
        </small>
      </div>
      <div className="ledger-side">
        <strong>
          {isIncome ? '+' : '-'}
          {formatMoney(amount)}
        </strong>
        <div className="ledger-actions">
          {!isIncome && !reimbursed ? (
            <button className="mini-action-button" type="button" onClick={() => onCreateReimbursement(entry)}>
              报销入账
            </button>
          ) : null}
          <button
            aria-label={`删除流水：${entry.title}`}
            className="mini-icon-button danger"
            title="删除流水"
            type="button"
            onClick={() => onDeleteEntry(entry)}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>
    </article>
  )
}

function ComposerModal({
  input,
  isProcessing,
  activeFilter,
  selectedDocument,
  activeDomain,
  isThinkingEnabled,
  onClose,
  onInputChange,
  onThinkingEnabledChange,
  onSubmit,
}: {
  input: string
  isProcessing: boolean
  activeFilter: EntryFilter
  selectedDocument?: AiEntry
  activeDomain?: DocumentDomainDefinition
  isThinkingEnabled: boolean
  onClose: () => void
  onInputChange: (value: string) => void
  onThinkingEnabledChange: (value: boolean) => void
  onSubmit: (event?: FormEvent) => void
}) {
  const contextLabel = activeFilter === 'all' ? '自动识别板块' : typeLabel[activeFilter]
  const contextPrompts: Array<{ label: string; text: string; type: EntryType }> = selectedDocument
    ? selectedDocument.type === 'research'
      ? [
          { label: '补充当前域', text: `补充当前${activeDomain?.label ?? '研究'}内容，增加可执行细节`, type: 'research' },
          { label: '改写当前域', text: `改写当前${activeDomain?.label ?? '研究'}内容，让表达更清晰`, type: 'research' },
          { label: '删除冗余', text: `删除当前${activeDomain?.label ?? '研究'}中重复或不重要的内容`, type: 'research' },
        ]
      : [
          { label: '补充当前域', text: `补充当前${activeDomain?.label ?? '项目'}内容，增加可执行细节`, type: 'project' },
          { label: '改写当前域', text: `改写当前${activeDomain?.label ?? '项目'}内容，让表达更清晰`, type: 'project' },
          { label: '删减阻塞', text: `删除当前${activeDomain?.label ?? '项目'}中过期或不重要的内容`, type: 'project' },
        ]
    : activeFilter === 'bookkeeping'
      ? [
          { label: '新增支出', text: '出差差旅花费1000', type: 'bookkeeping' },
          { label: '报销入账', text: '差旅已报销', type: 'bookkeeping' },
          { label: '修正金额', text: '把差旅金额改成980', type: 'bookkeeping' },
        ]
      : quickPrompts

  return (
    <div className="composer-modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="composer-modal"
        aria-label="AI 自然语言输入"
        aria-modal="true"
        role="dialog"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="composer-heading">
          <div>
            <span className="eyebrow">Agent Router</span>
            <h2>用一句话创建或修改内容</h2>
          </div>
          <div className="composer-heading-actions">
            <span className={isProcessing ? 'status-pill processing' : 'status-pill'}>
              <Sparkles size={15} />
              {isProcessing ? '处理中' : '就绪'}
            </span>
            <button aria-label="关闭 AI 助手" className="mini-icon-button" onClick={onClose} title="关闭" type="button">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="composer-context">
          <span>{contextLabel}</span>
          {selectedDocument ? (
            <strong>{activeDomain ? `${selectedDocument.title} / ${activeDomain.label}` : selectedDocument.title}</strong>
          ) : (
            <strong>全局输入</strong>
          )}
        </div>

        <button
          aria-checked={isThinkingEnabled}
          className={isThinkingEnabled ? 'thinking-toggle enabled' : 'thinking-toggle'}
          disabled={isProcessing}
          onClick={() => onThinkingEnabledChange(!isThinkingEnabled)}
          role="switch"
          type="button"
        >
          <span className="thinking-switch" aria-hidden="true">
            <span />
          </span>
          <span className="thinking-copy">
            <strong>深度思考</strong>
            <small>{isThinkingEnabled ? '已启用 thinking，适合研究/项目长方案' : '已关闭 thinking，响应更快'}</small>
          </span>
        </button>

        <form className="composer" onSubmit={onSubmit}>
          <textarea
            aria-label="输入自然语言指令"
            value={input}
            onChange={(event) => onInputChange(event.target.value)}
            placeholder="例如：出差差旅花费1000；差旅已报销；删除差旅记录；补充研究评估指标..."
            rows={5}
          />
          <div className="composer-actions">
            <button aria-label="语音输入占位" className="icon-button" type="button" title="语音输入占位">
              <Mic size={18} />
            </button>
            <button className="primary-button" disabled={isProcessing || !input.trim()} type="submit">
              <SendHorizontal size={18} />
              <span>{isProcessing ? '处理中' : '执行'}</span>
            </button>
          </div>
        </form>

        <div className="quick-row" aria-label="输入示例">
          {contextPrompts.map((prompt) => (
            <button
              aria-label={`使用示例：${prompt.label}`}
              className={`quick-chip ${prompt.type}`}
              key={prompt.label}
              onClick={() => onInputChange(prompt.text)}
              type="button"
            >
              <Plus size={14} />
              <span>{prompt.label}</span>
            </button>
          ))}
        </div>

        <button aria-label="关闭 AI 助手" className="modal-close-button" onClick={onClose} type="button">
          关闭
        </button>
      </section>
    </div>
  )
}

function WorkspaceSummary({
  activeFilter,
  entries,
  systemMessage,
  trace,
}: {
  activeFilter: EntryFilter
  entries: AiEntry[]
  systemMessage: string
  trace: AgentTrace
}) {
  const label = activeFilter === 'all' ? '总览' : typeLabel[activeFilter]
  const documentCount = entries.filter((entry) => entry.payload.document).length
  const tags = Array.from(new Set(entries.flatMap((entry) => entry.tags))).slice(0, 8)

  return (
    <aside className="workspace-summary">
      <section className="insight-card">
        <div className="section-head compact">
          <div>
            <span className="eyebrow">Workspace</span>
            <h3>{label}</h3>
          </div>
          <FileText size={18} />
        </div>
        <div className="workspace-stat-list">
          <div>
            <span>当前记录</span>
            <strong>{entries.length}</strong>
          </div>
          <div>
            <span>文档页面</span>
            <strong>{documentCount}</strong>
          </div>
          <div>
            <span>运行模式</span>
            <strong>{systemMessage}</strong>
          </div>
        </div>
      </section>

      <section className="insight-card">
        <div className="section-head compact">
          <div>
            <span className="eyebrow">Tags</span>
            <h3>当前标签</h3>
          </div>
          <Tags size={18} />
        </div>
        <div className="tag-row summary-tags">
          {tags.length > 0 ? tags.map((tag) => <span key={tag}>{tag}</span>) : <span>暂无标签</span>}
        </div>
      </section>

      <section className="insight-card">
        <div className="section-head compact">
          <div>
            <span className="eyebrow">Agent Trace</span>
            <h3>最近一次推理</h3>
          </div>
          <Sparkles size={18} />
        </div>
        <div className="trace-box">
          <strong>{trace.intent}</strong>
          <p>{trace.outputPreview}</p>
        </div>
      </section>
    </aside>
  )
}

function DocumentSystem({
  activeDomainKey,
  documents,
  selected,
  onDeleteEntry,
  onSelectDomain,
  onSelectDocument,
  onManualUpdate,
  onProjectProgressChange,
  onStatusChange,
}: {
  activeDomainKey: string
  documents: AiEntry[]
  selected?: AiEntry
  onDeleteEntry: (entry: AiEntry) => void
  onSelectDomain: (key: string) => void
  onSelectDocument: (id: string) => void
  onManualUpdate: (entry: AiEntry, summary?: string) => void
  onProjectProgressChange: (entry: AiEntry, progress: number) => void
  onStatusChange: (entry: AiEntry, status: KnowledgeDocument['status']) => void
}) {
  if (!selected) {
    return (
      <section className="document-system empty-doc-system">
        <div className="section-head">
          <div>
            <span className="eyebrow">Document System</span>
            <h2>项目和研究会沉淀成完整文档</h2>
          </div>
        </div>
        <p>输入一个项目计划或研究问题后，Agent 会生成可持续编辑的文档页面。</p>
      </section>
    )
  }

  const document = selected.payload.document
  if (!document) return null
  const domains = getDocumentDomains(selected.type)
  const activeDomain = domains.find((domain) => domain.key === activeDomainKey) ?? domains[0]

  const commitDocument = (entry: AiEntry, summary: string) => {
    onManualUpdate(entry, summary)
  }

  const commitDomainMarkdown = (domain: DocumentDomainDefinition, markdown: string) => {
    commitDocument(
      {
        ...selected,
        payload: {
          ...selected.payload,
          document: {
            ...document,
            blocks: replaceDomainMarkdown(document.blocks, domains, domain, markdown),
          },
        },
      },
      `用户保存「${domain.label}」功能域 Markdown`,
    )
  }

  return (
    <section className="document-system" aria-label="项目和研究文档系统">
      <div className="section-head doc-system-head">
        <div>
          <span className="eyebrow">{selected.type === 'project' ? 'Project Workspace' : 'Research Workspace'}</span>
          <h2>{selected.type === 'project' ? '项目执行文档' : '科研研究文档'}</h2>
        </div>
      </div>

      <div className="document-grid">
        <aside className="doc-database" aria-label="文档数据库">
          <div className="doc-panel-title">
            <strong>{selected.type === 'project' ? '项目库' : '研究库'}</strong>
            <span>卡片展示状态，正文沉淀过程</span>
          </div>
          <div className="doc-list">
            {documents.map((entry) => {
              const active = entry.id === selected.id
              const progress = Number(entry.payload.progress ?? 0)

              return (
                <article
                  className={active ? 'doc-row active' : 'doc-row'}
                  key={entry.id}
                >
                  <button
                    aria-label={`打开文档：${entry.title}`}
                    className="doc-row-main"
                    onClick={() => onSelectDocument(entry.id)}
                    type="button"
                  >
                    <span className={`doc-type ${entry.type}`}>{typeLabel[entry.type]}</span>
                    <strong>{entry.title}</strong>
                    <small>{entry.payload.document?.path}</small>
                    <i>
                      {entry.type === 'project' ? `${progress}%` : documentStatusLabel[entry.payload.document?.status ?? 'draft']}
                      <ChevronRight size={14} />
                    </i>
                  </button>
                  <button
                    aria-label={`删除文档：${entry.title}`}
                    className="mini-icon-button danger"
                    title="删除文档"
                    type="button"
                    onClick={() => onDeleteEntry(entry)}
                  >
                    <Trash2 size={15} />
                  </button>
                </article>
              )
            })}
          </div>
        </aside>

        <article className="doc-page">
          <div className="doc-hero">
            <div className="doc-page-top">
              <span className={`doc-type ${selected.type}`}>{typeLabel[selected.type]}</span>
              <span>{document.path}</span>
              <button
                aria-label={`删除当前文档：${selected.title}`}
                className="mini-icon-button danger"
                title="删除当前文档"
                type="button"
                onClick={() => onDeleteEntry(selected)}
              >
                <Trash2 size={15} />
              </button>
            </div>
            <InlineTextEditor
              ariaLabel="文档标题"
              className="doc-title-editor"
              key={`${selected.id}-title`}
              value={selected.title}
              onCommit={(value) => commitDocument({ ...selected, title: value }, '用户修改文档标题')}
            />
            <div className="doc-compact-meta">
              <DocumentStatusControl compact status={document.status} onChange={(status) => onStatusChange(selected, status)} />
              {selected.type === 'project' ? (
                <div className="doc-progress-compact">
                  <span>进度</span>
                  <ProjectProgressEditor
                    key={`${selected.id}-${selected.payload.progress ?? 0}`}
                    progress={Number(selected.payload.progress ?? 0)}
                    onCommit={(progress) => onProjectProgressChange(selected, progress)}
                  />
                </div>
              ) : null}
              <span className="doc-edited-at">更新于 {formatDateTime(document.lastEditedAt)}</span>
            </div>
          </div>

          <div className="doc-domain-shell">
            <aside className="doc-domain-nav" aria-label="文档功能域">
              {domains.map((domain) => {
                const active = activeDomain.key === domain.key

                return (
                  <button
                    aria-current={active ? 'page' : undefined}
                    className={active ? `doc-domain-tab ${domain.tone} active` : `doc-domain-tab ${domain.tone}`}
                    key={domain.key}
                    type="button"
                    onClick={() => onSelectDomain(domain.key)}
                  >
                    <span>{domain.label}</span>
                    <strong>{domain.description}</strong>
                  </button>
                )
              })}
            </aside>

            <div className="doc-domain-editor">
              <div className="doc-domain-head">
                <div>
                  <span className="eyebrow">{selected.type === 'project' ? 'Project Domain' : 'Research Domain'}</span>
                  <h3>{activeDomain.label}</h3>
                  <p>{activeDomain.description}</p>
                </div>
              </div>

              <DomainContentEditor
                key={`${selected.id}-${activeDomain.key}-${document.lastEditedAt}`}
                domain={activeDomain}
                markdown={getDomainMarkdown(document.blocks, domains, activeDomain)}
                onCommit={(markdown) => commitDomainMarkdown(activeDomain, markdown)}
              />
            </div>
          </div>
        </article>
      </div>
    </section>
  )
}

function DocumentStatusControl({
  status,
  compact,
  onChange,
}: {
  status: KnowledgeDocument['status']
  compact?: boolean
  onChange: (status: KnowledgeDocument['status']) => void
}) {
  return (
    <div className={compact ? 'status-segment compact' : 'status-segment'} aria-label="文档状态" role="group">
      {documentStatusOptions.map((option) => (
        <button
          aria-pressed={status === option.value}
          className={status === option.value ? 'active' : ''}
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}

function ProjectProgressEditor({
  progress,
  onCommit,
}: {
  progress: number
  onCommit: (progress: number) => void
}) {
  const [draft, setDraft] = useState(progress)

  const commit = (value = draft) => {
    const nextProgress = Math.max(0, Math.min(100, Math.round(value)))
    setDraft(nextProgress)
    if (nextProgress !== progress) onCommit(nextProgress)
  }

  return (
    <div className="progress-editor">
      <input
        aria-label="项目进度"
        max={100}
        min={0}
        onBlur={(event) => commit(Number(event.currentTarget.value))}
        onChange={(event) => setDraft(Number(event.target.value))}
        onMouseUp={(event) => commit(Number(event.currentTarget.value))}
        onTouchEnd={(event) => commit(Number(event.currentTarget.value))}
        step={5}
        type="range"
        value={draft}
      />
      <output>{draft}%</output>
    </div>
  )
}

function DomainContentEditor({
  domain,
  markdown,
  onCommit,
}: {
  domain: DocumentDomainDefinition
  markdown: string
  onCommit: (markdown: string) => void
}) {
  return (
    <div className={domain.mode === 'table' ? 'domain-content table-mode' : 'domain-content markdown-mode'}>
      {domain.mode === 'table' ? (
        <EditableDomainTable key={`${domain.key}-${markdown}`} domain={domain} markdown={markdown} onCommit={onCommit} />
      ) : null}

      {domain.mode === 'table' ? (
        <details className="table-markdown-source">
          <summary>高级：查看 Markdown 源</summary>
          <MarkdownDocumentEditor
            markdown={markdown}
            label={`${domain.label} Markdown`}
            previewLabel="表格源 Markdown"
            compactPreview
            onCommit={onCommit}
          />
        </details>
      ) : (
        <MarkdownDocumentEditor
          markdown={markdown}
          label={`${domain.label} Markdown`}
          previewLabel={`${domain.label}预览`}
          onCommit={onCommit}
        />
      )}
    </div>
  )
}

function EditableDomainTable({
  domain,
  markdown,
  onCommit,
}: {
  domain: DocumentDomainDefinition
  markdown: string
  onCommit: (markdown: string) => void
}) {
  const initialTable = useMemo(() => getDefaultTable(domain, markdown), [domain, markdown])
  const [rows, setRows] = useState(() => initialTable.rows.length > 0 ? initialTable.rows : [initialTable.headers.map(() => '')])
  const [dirty, setDirty] = useState(false)

  const headers = initialTable.headers

  const updateCell = (rowIndex: number, cellIndex: number, value: string) => {
    setRows((current) =>
      current.map((row, index) =>
        index === rowIndex ? headers.map((_, headerIndex) => (headerIndex === cellIndex ? value : row[headerIndex] ?? '')) : row,
      ),
    )
    setDirty(true)
  }

  const addRow = () => {
    setRows((current) => [...current, headers.map(() => '')])
    setDirty(true)
  }

  const removeRow = (rowIndex: number) => {
    setRows((current) => {
      const nextRows = current.filter((_, index) => index !== rowIndex)
      return nextRows.length > 0 ? nextRows : [headers.map(() => '')]
    })
    setDirty(true)
  }

  const save = () => {
    onCommit(tableToMarkdown(headers, rows))
    setDirty(false)
  }

  return (
    <div className="domain-table-card editable">
      <div className="domain-table-toolbar">
        <div>
          <strong>{domain.label}表格</strong>
          <span>直接编辑单元格，保存后自动同步为 Markdown 文档。</span>
        </div>
        <div className="domain-table-actions">
          <button className="ghost-button" type="button" onClick={addRow}>
            <Plus size={16} />
            <span>新增行</span>
          </button>
          <button className="primary-button" disabled={!dirty} type="button" onClick={save}>
            <Check size={16} />
            <span>{dirty ? '保存表格' : '已保存'}</span>
          </button>
        </div>
      </div>

      <div className="domain-table-wrap">
        <table className="domain-table editable">
          <thead>
            <tr>
              {headers.map((header) => (
                <th key={header}>{header}</th>
              ))}
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={`${rowIndex}-${headers.join('-')}`}>
                {headers.map((header, cellIndex) => (
                  <td key={`${header}-${cellIndex}`}>
                    <textarea
                      aria-label={`${domain.label}表格 ${header}`}
                      value={row[cellIndex] ?? ''}
                      onChange={(event) => updateCell(rowIndex, cellIndex, event.target.value)}
                      rows={2}
                    />
                  </td>
                ))}
                <td className="domain-table-row-actions">
                  <button
                    aria-label={`删除第 ${rowIndex + 1} 行`}
                    className="mini-icon-button danger"
                    type="button"
                    onClick={() => removeRow(rowIndex)}
                  >
                    <Trash2 size={15} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function InlineTextEditor({
  value,
  onCommit,
  className,
  multiline,
  ariaLabel,
}: {
  value: string
  onCommit: (value: string) => void
  className?: string
  multiline?: boolean
  ariaLabel?: string
}) {
  const [draft, setDraft] = useState(value)

  const commit = () => {
    const nextValue = draft.trim()
    if (!nextValue) {
      setDraft(value)
      return
    }

    if (nextValue !== value) {
      onCommit(nextValue)
    }
  }

  if (multiline) {
    return (
      <textarea
        aria-label={ariaLabel}
        className={className}
        value={draft}
        onBlur={commit}
        onChange={(event) => setDraft(event.target.value)}
        rows={3}
      />
    )
  }

  return (
    <input
      aria-label={ariaLabel}
      className={className}
      value={draft}
      onBlur={commit}
      onChange={(event) => setDraft(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.currentTarget.blur()
        }
      }}
    />
  )
}

function MarkdownDocumentEditor({
  markdown,
  label = 'Markdown',
  previewLabel = 'Preview',
  compactPreview,
  onCommit,
}: {
  markdown: string
  label?: string
  previewLabel?: string
  compactPreview?: boolean
  onCommit: (markdown: string) => void
}) {
  const [draft, setDraft] = useState(markdown)
  const [isEditing, setIsEditing] = useState(false)

  const commit = () => {
    if (draft.trim() && draft !== markdown) {
      onCommit(draft)
    }
    setIsEditing(false)
  }

  if (!isEditing) {
    return (
      <div className={compactPreview ? 'markdown-preview-panel compact-source' : 'markdown-preview-panel'}>
        <div className="markdown-editor-head">
          <span>{previewLabel}</span>
          <button className="ghost-button" type="button" onClick={() => setIsEditing(true)}>
            <FileText size={16} />
            <span>编辑 Markdown</span>
          </button>
        </div>
        <div
          className="markdown-preview"
          dangerouslySetInnerHTML={{ __html: renderMarkdownHtml(markdown) }}
        />
      </div>
    )
  }

  return (
    <div className="markdown-editor-panel">
      <div className="markdown-editor-head">
        <span>{label}</span>
        <div className="markdown-editor-actions">
          <button className="ghost-button" type="button" onClick={() => { setDraft(markdown); setIsEditing(false) }}>
            取消
          </button>
          <button className="ghost-button" type="button" onClick={commit}>
            <Check size={16} />
            <span>保存</span>
          </button>
        </div>
      </div>
      <textarea
        aria-label={label}
        value={draft}
        onBlur={commit}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="使用 Markdown 记录研究进展、实施过程、待办与结论..."
        rows={18}
      />
    </div>
  )
}

function EntryCard({
  entry,
  onDeleteEntry,
  onOpenDocument,
  onProjectProgressChange,
  onStatusChange,
  onUpdateEntry,
}: {
  entry: AiEntry
  onDeleteEntry: (entry: AiEntry) => void
  onOpenDocument?: () => void
  onProjectProgressChange: (entry: AiEntry, progress: number) => void
  onStatusChange: (entry: AiEntry, status: KnowledgeDocument['status']) => void
  onUpdateEntry: (entry: AiEntry, summary?: string) => void
}) {
  const Icon = iconMap[entry.ui.icon] ?? FileText
  const document = entry.payload.document

  return (
    <article className={`entry-card ${entry.ui.accent}`}>
      <div className="entry-topline">
        <div className="entry-kind">
          <span className="entry-icon">
            <Icon size={17} />
          </span>
          <span>{typeLabel[entry.type]}</span>
        </div>
        <div className="entry-card-actions">
          {document ? (
            <DocumentStatusControl
              compact
              status={document.status}
              onChange={(status) => onStatusChange(entry, status)}
            />
          ) : null}
          <time>{formatDateTime(entry.createdAt)}</time>
          <button
            aria-label={`删除记录：${entry.title}`}
            className="mini-icon-button danger"
            title="删除记录"
            type="button"
            onClick={() => onDeleteEntry(entry)}
          >
            <Trash2 size={15} />
          </button>
        </div>
      </div>

      <div className="entry-body">
        <InlineTextEditor
          ariaLabel="卡片标题"
          className="entry-title-editor"
          key={`${entry.id}-card-title`}
          value={entry.title}
          onCommit={(value) => onUpdateEntry({ ...entry, title: value }, '用户修改卡片标题')}
        />
        <InlineTextEditor
          ariaLabel="卡片摘要"
          className="entry-summary-editor"
          key={`${entry.id}-card-summary`}
          multiline
          value={entry.summary}
          onCommit={(value) => onUpdateEntry({ ...entry, summary: value }, '用户修改卡片摘要')}
        />
      </div>

      <EntryPayloadView
        entry={entry}
        onDeleteEntry={onDeleteEntry}
        onProjectProgressChange={onProjectProgressChange}
        onUpdateEntry={onUpdateEntry}
      />

      <div className="entry-footer">
        <div className="tag-row">
          {entry.tags.slice(0, 4).map((tag) => (
            <span key={tag}>{tag}</span>
          ))}
        </div>
        {onOpenDocument ? (
          <button aria-label={`打开文档：${entry.title}`} className="open-doc-button" onClick={onOpenDocument} type="button">
            打开文档
          </button>
        ) : (
          <span className="confidence">{Math.round(entry.confidence * 100)}%</span>
        )}
      </div>
    </article>
  )
}

function EntryPayloadView({
  entry,
  onDeleteEntry,
  onProjectProgressChange,
  onUpdateEntry,
}: {
  entry: AiEntry
  onDeleteEntry: (entry: AiEntry) => void
  onProjectProgressChange: (entry: AiEntry, progress: number) => void
  onUpdateEntry: (entry: AiEntry, summary?: string) => void
}) {
  if (entry.type === 'bookkeeping') {
    const amount = Number(entry.payload.amount ?? 0)
    return (
      <div className="payload expense-payload">
        <div>
          <span>金额</span>
          <strong>{formatMoney(amount)}</strong>
        </div>
        <div>
          <span>分类</span>
          <strong>{entry.payload.category}</strong>
        </div>
        <div>
          <span>方向</span>
          <strong>{entry.payload.direction === 'income' ? '收入' : '支出'}</strong>
        </div>
      </div>
    )
  }

  if (entry.type === 'project') {
    const progress = Number(entry.payload.progress ?? 0)
    return (
      <div className="payload project-payload">
        <div className="progress-line">
          <span>进度 {progress}%</span>
          <i>
            <b style={{ width: `${progress}%` }} />
          </i>
        </div>
        <ProjectProgressEditor
          key={`${entry.id}-${progress}`}
          progress={progress}
          onCommit={(value) => onProjectProgressChange(entry, value)}
        />
        <div className="column-row">
          {(entry.payload.columns ?? []).map((column) => (
            <span key={column.name}>
              {column.name}
              <b>
                {column.done}/{column.total}
              </b>
            </span>
          ))}
        </div>
      </div>
    )
  }

  if (entry.type === 'research') {
    return (
      <div className="payload point-list">
        {(entry.payload.keyPoints ?? []).map((point) => (
          <span key={point}>
            <Check size={14} />
            {point}
          </span>
        ))}
      </div>
    )
  }

  if (entry.type === 'daily') {
    const schedule = entry.payload.schedule ?? []
    return (
      <div className="payload schedule-list">
        {schedule.map((item, index) => (
          <ScheduleRow
            item={item}
            key={`${item.time}-${item.title}`}
            onDelete={() => {
              if (schedule.length <= 1) {
                onDeleteEntry(entry)
                return
              }
              onUpdateEntry(
                {
                  ...entry,
                  payload: {
                    ...entry.payload,
                    schedule: schedule.filter((_, itemIndex) => itemIndex !== index),
                  },
                },
                '用户删除日程事项',
              )
            }}
            onStatusChange={(status) =>
              onUpdateEntry(
                {
                  ...entry,
                  payload: {
                    ...entry.payload,
                    schedule: schedule.map((scheduleItem, itemIndex) =>
                      itemIndex === index ? { ...scheduleItem, status } : scheduleItem,
                    ),
                  },
                },
                `用户将日程状态改为${scheduleStatusLabel[status]}`,
              )
            }
          />
        ))}
      </div>
    )
  }

  return (
    <div className="payload memo-payload">
      {(entry.payload.linkedTopics ?? []).map((topic) => (
        <span key={topic}>{topic}</span>
      ))}
    </div>
  )
}

function ScheduleRow({
  item,
  onDelete,
  onStatusChange,
}: {
  item: ScheduleItem
  onDelete?: () => void
  onStatusChange?: (status: ScheduleItem['status']) => void
}) {
  return (
    <div className={`schedule-row ${item.status} ${onStatusChange ? 'editable' : ''}`}>
      <span>{item.endTime ? `${item.time}-${item.endTime}` : item.time}</span>
      <div>
        <strong>{item.title}</strong>
        {item.description || item.location ? (
          <small>
            {item.description ? item.description : null}
            {item.description && item.location ? ' · ' : null}
            {item.location ? item.location : null}
          </small>
        ) : null}
      </div>
      {onStatusChange ? (
        <div className="schedule-actions">
          {(['todo', 'next', 'done'] as ScheduleItem['status'][]).map((status) => (
            <button
              aria-label={`将日程「${item.title}」状态改为${scheduleStatusLabel[status]}`}
              aria-pressed={item.status === status}
              className={item.status === status ? 'mini-action-button active' : 'mini-action-button'}
              key={status}
              type="button"
              onClick={() => onStatusChange(status)}
            >
              {scheduleStatusLabel[status]}
            </button>
          ))}
          {onDelete ? (
            <button
              aria-label={`删除日程：${item.title}`}
              className="mini-icon-button danger"
              title="删除日程"
              type="button"
              onClick={onDelete}
            >
              <Trash2 size={15} />
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  )
}

export default App

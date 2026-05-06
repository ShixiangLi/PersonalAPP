import type { AgentTrace, AiEntry, ChartPoint, QuickPrompt } from '../types'

export const seedEntries: AiEntry[] = [
  {
    id: 'entry-bookkeeping-taxi',
    type: 'bookkeeping',
    title: '打车支出',
    summary: '今天通勤打车花费 30 元，已归类为交通出行。',
    tags: ['交通', '打车', '自动记账'],
    occurredAt: '2026-04-27T09:24:00+08:00',
    createdAt: '2026-04-27T09:25:00+08:00',
    confidence: 0.94,
    payload: {
      amount: 30,
      currency: 'CNY',
      direction: 'expense',
      category: '交通出行',
      subcategory: '打车',
      paymentMethod: null,
    },
    ui: {
      card: 'expense_compact',
      accent: 'teal',
      icon: 'wallet',
    },
  },
  {
    id: 'entry-project-mvp',
    type: 'project',
    title: 'AI协同助理 MVP',
    summary: '先完成输入台、Agent mock、五类卡片和 Supabase 接入准备。',
    tags: ['产品开发', 'MVP', 'Agent'],
    occurredAt: '2026-04-27T08:40:00+08:00',
    createdAt: '2026-04-27T08:42:00+08:00',
    confidence: 0.91,
    payload: {
      progress: 42,
      dueDate: '2026-05-10',
      columns: [
        { name: '输入体验', done: 3, total: 4 },
        { name: '数据模型', done: 2, total: 5 },
        { name: '同步服务', done: 1, total: 4 },
      ],
      document: {
        path: '/Projects/AI协同助理/MVP实施计划.md',
        status: 'active',
        owner: '我',
        lastEditedAt: '2026-04-27T08:42:00+08:00',
        properties: [
          { label: '阶段', value: 'MVP 开发' },
          { label: '优先级', value: 'P0' },
          { label: '目标日期', value: '2026-05-10' },
          { label: '视图', value: '看板 / 时间线 / 文档' },
        ],
        blocks: [
          { id: 'project-block-1', type: 'heading', text: '目标' },
          {
            id: 'project-block-2',
            type: 'paragraph',
            text: '第一版需要证明自然语言输入、Agent 结构化处理、卡片入口和完整文档系统可以形成闭环。',
          },
          { id: 'project-block-3', type: 'heading', text: '实施过程' },
          {
            id: 'project-block-4',
            type: 'todo',
            text: '完成 PC Web/PWA 工作台与 iPhone 窄屏布局',
            checked: true,
          },
          {
            id: 'project-block-5',
            type: 'todo',
            text: '将项目和研究从卡片升级为可持续编辑的文档页面',
            checked: false,
          },
          {
            id: 'project-block-6',
            type: 'todo',
            text: '接入 Supabase Auth、RLS、Realtime 和云端同步',
            checked: false,
          },
          {
            id: 'project-block-7',
            type: 'callout',
            text: '卡片只展示状态、进度和标签；完整决策、实施日志和交付细节必须进入文档。',
          },
          { id: 'project-block-8', type: 'heading', text: '进展' },
          {
            id: 'project-block-9',
            type: 'paragraph',
            text: '当前已完成 Web 工作台总览、项目/研究文档主体、记账收支看板和 iPhone Expo 原型。下一步重点是真机验证、同步链路和真实 Agent 写文档体验。',
          },
          { id: 'project-block-10', type: 'heading', text: '问题' },
          {
            id: 'project-block-11',
            type: 'todo',
            text: '确认 Supabase Realtime 与本地缓存冲突策略',
            checked: false,
          },
          {
            id: 'project-block-12',
            type: 'todo',
            text: '验证大模型长文档 patch 的稳定性和响应速度',
            checked: false,
          },
        ],
        changes: [
          {
            id: 'project-change-1',
            at: '2026-04-27T08:42:00+08:00',
            actor: 'agent',
            summary: '根据一句话输入生成 MVP 实施计划骨架。',
          },
        ],
      },
    },
    ui: {
      card: 'project_board',
      accent: 'iris',
      icon: 'kanban',
    },
  },
  {
    id: 'entry-research-context',
    type: 'research',
    title: '个人知识库的上下文策略',
    summary: 'RAG 应优先检索最近项目、常用标签和高置信度摘要，避免把全部历史塞进上下文。',
    contentMd: '核心判断：短期工作记忆和长期知识库需要分层。短期上下文服务于当前任务，长期知识库服务于关联发现。',
    tags: ['RAG', '上下文工程', '知识库'],
    occurredAt: '2026-04-26T21:18:00+08:00',
    createdAt: '2026-04-26T21:20:00+08:00',
    confidence: 0.88,
    payload: {
      sourceType: 'long_text',
      keyPoints: ['上下文分层', '摘要先行', '引用可追溯'],
      references: ['Agent 工作流草案', 'Supabase pgvector 方案'],
      document: {
        path: '/Research/AI协同助理/上下文策略研究.md',
        status: 'review',
        owner: '我',
        lastEditedAt: '2026-04-26T21:20:00+08:00',
        properties: [
          { label: '研究主题', value: 'RAG 与上下文工程' },
          { label: '可信度', value: '88%' },
          { label: '来源', value: '长文本 / 产品草案' },
          { label: '下一步', value: '补充评估指标' },
        ],
        blocks: [
          { id: 'research-block-1', type: 'heading', text: '研究问题' },
          {
            id: 'research-block-2',
            type: 'paragraph',
            text: '个人知识库如何在不污染上下文窗口的前提下，为 Agent 提供足够相关的长期记忆？',
          },
          { id: 'research-block-3', type: 'heading', text: '阶段性结论' },
          {
            id: 'research-block-4',
            type: 'paragraph',
            text: '短期工作记忆、长期知识库和用户偏好应该分层管理。Agent 先读取当前任务上下文，再按相似度、时间和重要性检索长期知识。',
          },
          {
            id: 'research-block-5',
            type: 'quote',
            text: '不要把所有历史都塞给模型。让检索承担召回，让摘要承担压缩，让引用承担可追溯。',
          },
          { id: 'research-block-9', type: 'heading', text: '创新点' },
          {
            id: 'research-block-10',
            type: 'paragraph',
            text: '将个人知识库拆成当前任务工作记忆、长期事实记忆和用户偏好记忆，并让 Agent 在写作、检索、修改时选择不同上下文预算。',
          },
          { id: 'research-block-11', type: 'heading', text: '实验设计' },
          {
            id: 'research-block-12',
            type: 'todo',
            text: '构造同一问题在无检索、最近记录检索、混合排序检索下的回答质量对比',
            checked: false,
          },
          { id: 'research-block-6', type: 'heading', text: '后续研究计划' },
          {
            id: 'research-block-7',
            type: 'todo',
            text: '设计最近记录、项目记录和高置信摘要的混合排序策略',
            checked: false,
          },
          {
            id: 'research-block-8',
            type: 'todo',
            text: '补充 RAG 命中率、幻觉率和用户修正率指标',
            checked: false,
          },
        ],
        changes: [
          {
            id: 'research-change-1',
            at: '2026-04-26T21:20:00+08:00',
            actor: 'agent',
            summary: '从长文本中提炼研究问题、阶段性结论和后续计划。',
          },
        ],
      },
    },
    ui: {
      card: 'research_note',
      accent: 'coral',
      icon: 'book',
    },
  },
  {
    id: 'entry-daily-calendar',
    type: 'daily',
    title: '今日产品开发日程',
    summary: '上午实现工作台，下午整理 Agent JSON Schema，晚上复盘第一版体验。',
    tags: ['日程', '开发', '复盘'],
    occurredAt: '2026-04-27T07:35:00+08:00',
    createdAt: '2026-04-27T07:36:00+08:00',
    confidence: 0.9,
    payload: {
      schedule: [
        {
          date: '2026-04-29',
          time: '09:30',
          title: '工作台布局',
          description: '优化总览数据看板和日程展示',
          location: 'Home Office',
          status: 'done',
        },
        {
          date: '2026-04-29',
          time: '14:00',
          title: 'Agent Schema 联调',
          description: '验证日程、项目和研究模板输出',
          location: '线上',
          status: 'next',
        },
        {
          date: '2026-04-30',
          time: '10:00',
          title: '移动端联调复盘',
          description: '梳理 iPhone 真机测试问题',
          location: '会议室 A',
          status: 'todo',
        },
      ],
      habits: [
        { name: '晨间计划', done: true },
        { name: '运动', done: false },
      ],
    },
    ui: {
      card: 'daily_timeline',
      accent: 'green',
      icon: 'calendar',
    },
  },
  {
    id: 'entry-memo-design',
    type: 'memo',
    title: '卡片不是装饰，是记忆的外壳',
    summary: '每张卡片都应该对应一种可行动的信息结构，而不是单纯展示文本。',
    tags: ['产品灵感', 'UI', '知识管理'],
    occurredAt: '2026-04-26T16:10:00+08:00',
    createdAt: '2026-04-26T16:11:00+08:00',
    confidence: 0.86,
    payload: {
      mood: '清晰',
      linkedTopics: ['信息架构', '卡片流', '渐进结构化'],
    },
    ui: {
      card: 'memo_spark',
      accent: 'amber',
      icon: 'lightbulb',
    },
  },
]

export const spendingTrend: ChartPoint[] = [
  { name: '周一', value: 30, color: '#2f9e91' },
  { name: '周二', value: 86, color: '#ed7a5f' },
  { name: '周三', value: 42, color: '#e4ad35' },
  { name: '周四', value: 128, color: '#7667e8' },
  { name: '周五', value: 54, color: '#2f9e91' },
  { name: '周六', value: 210, color: '#ed7a5f' },
  { name: '周日', value: 68, color: '#e4ad35' },
]

export const categoryBreakdown: ChartPoint[] = [
  { name: '交通', value: 28, color: '#2f9e91' },
  { name: '餐饮', value: 34, color: '#ed7a5f' },
  { name: '学习', value: 18, color: '#7667e8' },
  { name: '其他', value: 20, color: '#e4ad35' },
]

export const quickPrompts: QuickPrompt[] = [
  {
    label: '记账',
    text: '今天打车花了30',
    type: 'bookkeeping',
  },
  {
    label: '项目',
    text: '把 AI 协同助理第一版拆成三周计划，生成项目实施文档、任务清单和里程碑',
    type: 'project',
  },
  {
    label: '研究',
    text: '完善研究计划文档：RAG 系统需要把短期上下文和长期知识库分层管理，并补充评估指标',
    type: 'research',
  },
  {
    label: '日程',
    text: '明天下午三点提醒我整理 Supabase 数据库 schema，并加入待办',
    type: 'daily',
  },
  {
    label: '备忘',
    text: '灵感：卡片流应该像个人操作系统的记忆层，而不是传统笔记列表',
    type: 'memo',
  },
]

export const seedTrace: AgentTrace = {
  id: 'trace-seed',
  input: '今天打车花了30',
  intent: 'bookkeeping.create_transaction',
  model: 'local-router-mock-v1',
  confidence: 0.94,
  outputPreview: '已创建一条交通出行支出，金额 30 CNY。',
  steps: [
    { label: '输入标准化', detail: '识别中文日期“今天”和金额 30', status: 'done' },
    { label: '意图路由', detail: '命中 bookkeeping.create_transaction', status: 'done' },
    { label: '结构化输出', detail: '生成交易 payload 与展示卡片契约', status: 'done' },
  ],
}

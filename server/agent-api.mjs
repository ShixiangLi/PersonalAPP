import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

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

const getWindowsProxy = () => {
  if (process.platform !== 'win32') return ''

  try {
    const output = execFileSync('reg', [
      'query',
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
      '/v',
      'ProxyEnable',
    ], { encoding: 'utf8', windowsHide: true })
    if (!/\b0x1\b/i.test(output)) return ''

    const proxyOutput = execFileSync('reg', [
      'query',
      'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings',
      '/v',
      'ProxyServer',
    ], { encoding: 'utf8', windowsHide: true })
    const match = proxyOutput.match(/ProxyServer\s+REG_SZ\s+(.+)/i)
    if (!match) return ''

    const proxy = match[1].trim()
    const scopedProxy = proxy.match(/(?:https|http)=([^;]+)/i)?.[1] ?? proxy
    return /^https?:\/\//i.test(scopedProxy) ? scopedProxy : `http://${scopedProxy}`
  } catch {
    return ''
  }
}

const configureProxyEnv = () => {
  const mode = process.env.AGENT_PROXY_MODE ?? 'auto'
  if (mode === 'direct') {
    for (const key of ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']) {
      delete process.env[key]
    }
    process.env.NO_PROXY = '*'
    process.env.no_proxy = '*'
    process.env.NODE_USE_ENV_PROXY = '0'
    return { mode, proxy: '' }
  }

  const existingProxy = process.env.HTTPS_PROXY || process.env.HTTP_PROXY || process.env.https_proxy || process.env.http_proxy
  const proxy = existingProxy || getWindowsProxy()
  if (proxy) {
    process.env.HTTP_PROXY = proxy
    process.env.HTTPS_PROXY = proxy
    process.env.http_proxy = proxy
    process.env.https_proxy = proxy
    process.env.NODE_USE_ENV_PROXY = '1'
    process.env.NO_PROXY = process.env.NO_PROXY || '127.0.0.1,localhost'
    process.env.no_proxy = process.env.no_proxy || process.env.NO_PROXY
    return { mode: existingProxy ? 'env' : 'windows', proxy }
  }

  return { mode: 'none', proxy: '' }
}

loadEnvFile()
const proxyRuntime = configureProxyEnv()

const port = Number(process.env.PORT ?? 8787)
const host = process.env.HOST ?? '0.0.0.0'
const agentProvider = process.env.AGENT_PROVIDER ?? 'mock'
const fallbackToMock = process.env.AGENT_FALLBACK_TO_MOCK !== 'false'
const appTimeZone = process.env.APP_TIMEZONE ?? process.env.TZ ?? 'Asia/Shanghai'
const siliconFlowConfig = {
  apiKey: process.env.SILICONFLOW_API_KEY,
  baseUrl: process.env.SILICONFLOW_BASE_URL ?? 'https://api.siliconflow.cn/v1',
  model: process.env.SILICONFLOW_MODEL ?? 'Qwen/Qwen3-32B',
  responseFormat: process.env.SILICONFLOW_RESPONSE_FORMAT ?? 'json_object',
  temperature: Number(process.env.SILICONFLOW_TEMPERATURE ?? 0.2),
  maxTokens: Number(process.env.SILICONFLOW_MAX_TOKENS ?? 1800),
  thinkingBudget: Number(process.env.SILICONFLOW_THINKING_BUDGET ?? 64),
  enableThinking: process.env.SILICONFLOW_ENABLE_THINKING !== 'false',
  requestTimeoutMs: Number(process.env.SILICONFLOW_REQUEST_TIMEOUT_MS ?? 22000),
}

const normalizeAgentOptions = (options) => ({
  enableThinking: typeof options?.enableThinking === 'boolean' ? options.enableThinking : undefined,
})

const typeConfig = {
  memo: { intent: 'memo.capture', accent: 'amber', icon: 'lightbulb', card: 'memo_spark' },
  project: { intent: 'project.create_plan', accent: 'iris', icon: 'kanban', card: 'project_board' },
  research: { intent: 'research.extract_note', accent: 'coral', icon: 'book', card: 'research_note' },
  daily: { intent: 'daily.create_schedule', accent: 'green', icon: 'calendar', card: 'daily_timeline' },
  bookkeeping: { intent: 'bookkeeping.create_transaction', accent: 'teal', icon: 'wallet', card: 'expense_compact' },
}

const createId = (prefix) => `${prefix}-${randomUUID()}`

const sendJson = (response, statusCode, body) => {
  response.writeHead(statusCode, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json; charset=utf-8',
  })
  response.end(JSON.stringify(body))
}

const readBody = async (request) => {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const raw = Buffer.concat(chunks).toString('utf8')
  return raw ? JSON.parse(raw) : {}
}

const getIntentSignals = (input) => {
  const text = input.toLowerCase()
  const hasAmount = /(\d+(\.\d+)?)/.test(text) || /[一二三四五六七八九十百]+/.test(text)
  const hasScheduleTime = /今天|明天|后天|大后天|这周|本周|下周|周[一二三四五六日天]|星期[一二三四五六日天]|礼拜[一二三四五六日天]|上午|中午|下午|晚上|晚间|早上|今晚|明早|[0-2]?\d[:：点时]([0-5]\d)?|(\d{1,2})[月/-](\d{1,2})[日号]?/.test(text)
  const hasTravelEvent = /出发|到达|抵达|去|前往|赶|坐|乘|从.+到|从.+去|机场|车站|火车站|高铁站|南站|北站|东站|西站|站|航班|高铁|动车|火车|列车|机票|车票/.test(text)
  const hasBookkeeping = (hasAmount && /花|消费|支出|收入|买|打车|付款|报销|转账/.test(text)) || /记账|账单/.test(text)
  const hasResearch = /研究|资料|总结|论文|观点|提炼|调研|引用|长文本/.test(text)
  const hasProject = /项目|任务|里程碑|计划|看板|拆成|推进|上线|排期/.test(text)
  const hasDaily = /提醒|日程|待办|打卡|会议|开会|习惯|预约|面试|拜访|见面|复诊|考试|出差/.test(text) || hasScheduleTime || hasTravelEvent

  return {
    text,
    hasAmount,
    hasScheduleTime,
    hasTravelEvent,
    hasBookkeeping,
    hasResearch,
    hasProject,
    hasDaily,
  }
}

const detectType = (input) => {
  const signals = getIntentSignals(input)

  if (signals.hasBookkeeping) {
    return 'bookkeeping'
  }

  if (signals.hasResearch) return 'research'
  if (signals.hasProject) return 'project'
  if (signals.hasDaily) return 'daily'
  return 'memo'
}

const parseAmount = (input) => {
  const numeric = input.match(/(\d+(?:\.\d+)?)/)
  return numeric ? Number(numeric[1]) : 0
}

const makeDocumentBlock = (type, text, checked) => ({
  id: createId('block'),
  type,
  text,
  checked,
})

const cleanIntentText = (input) =>
  input
    .replace(/^(?:(帮我|请|麻烦|生成一版|生成|创建|写一版|做一个|记录一下|提醒我)\s*)+/g, '')
    .replace(/[，。,.；;：:！？!?]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim()

const formatDateKey = (date) => {
  const parts = new Intl.DateTimeFormat('zh-CN', {
    timeZone: appTimeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const part = (type) => parts.find((item) => item.type === type)?.value
  return `${part('year')}-${part('month')}-${part('day')}`
}

const currentDateKey = (offsetDays = 0) => {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  return formatDateKey(date)
}

const compactTitle = (input, fallback = '未命名记录') => {
  const text = cleanIntentText(input).replace(/[，。,.；;：:]/g, ' ')
  if (!text) return fallback
  return text.length > 18 ? `${text.slice(0, 18)}...` : text
}

const getResearchTopic = (input) =>
  cleanIntentText(input)
    .replace(/^一版/, '')
    .replace(/^(关于|有关)/, '')
    .replace(/的?(研究计划|研究方案|研究文档|调研方案|计划|方案|文档)$/g, '')
    .trim()

const makeTitle = (input, type, amount) => {
  if (type === 'bookkeeping') {
    if (/报销|已报销|到账/.test(input)) return /差旅|出差/.test(input) ? '差旅报销收入' : '报销收入'
    if (/打车|出租|网约车/.test(input)) return '打车支出'
    if (/咖啡|奶茶|吃|餐|饭/.test(input)) return '餐饮支出'
    return amount ? `${amount} 元账目` : '记账记录'
  }

  if (type === 'daily') {
    const route = input.match(/从(.+?)(?:到|去|前往)([^，。,.；;]+)/)
    if (route) return compactTitle(`${route[1].trim()}到${route[2].trim()}`, '出行日程')
    const action = input.match(/(讨论|沟通|确认|复盘|处理|整理|准备|评审|开会)([^，。,.；;]*)/)
    if (action?.[2]?.trim()) return compactTitle(`${action[2].trim()}${action[1]}`, '日程安排')
    return compactTitle(input.replace(/今天|明天|后天|大后天|这周|本周|下周|周[一二三四五六日天]|星期[一二三四五六日天]|礼拜[一二三四五六日天]|上午|中午|下午|晚上|晚间|早上|今晚|明早|[0-2]?\d[:：点时]([0-5]\d)?|在[^，。,.；;]+/g, ''), '日程安排')
  }
  if (type === 'project') return compactTitle(input.replace(/项目|进展|计划/g, ''), '项目进展')
  if (type === 'research') {
    const topic = getResearchTopic(input)
    return compactTitle(topic ? `${topic}研究计划` : '研究计划', '研究计划')
  }
  return compactTitle(input)
}

const extractScheduleDate = (input) => {
  const explicit = input.match(/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})[日号]?/)
  if (explicit) {
    const year = explicit[1] ?? currentDateKey().slice(0, 4)
    return `${year}-${explicit[2].padStart(2, '0')}-${explicit[3].padStart(2, '0')}`
  }
  if (/后天/.test(input)) return currentDateKey(2)
  if (/明天|次日/.test(input)) return currentDateKey(1)
  const weekdayMatch = input.match(/(这周|本周|下周)?(?:周|星期|礼拜)([一二三四五六日天])/)
  if (weekdayMatch) {
    const weekdayMap = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 日: 0, 天: 0 }
    const targetWeekday = weekdayMap[weekdayMatch[2]]
    const now = new Date()
    const currentWeekday = now.getDay()
    let offset = (targetWeekday - currentWeekday + 7) % 7
    if (weekdayMatch[1] === '下周') offset += 7
    if (offset === 0 && !weekdayMatch[1]) offset = 7
    return currentDateKey(offset)
  }
  return currentDateKey()
}

const extractScheduleTime = (input) => {
  const explicit = input.match(/([01]?\d|2[0-3])[:：点时]([0-5]\d)?/)
  if (explicit) {
    const hour = explicit[1].padStart(2, '0')
    const minute = explicit[2] ?? '00'
    return `${hour}:${minute}`
  }
  if (/上午/.test(input)) return '10:00'
  if (/中午/.test(input)) return '12:00'
  if (/下午/.test(input)) return /三点|3点/.test(input) ? '15:00' : '14:00'
  if (/晚上|晚间/.test(input)) return '20:00'
  return '09:30'
}

const extractLocation = (input) => {
  const route = input.match(/从(.+?)(?:到|去|前往)([^，。,.；;]+)/)
  if (route) return `${route[1].trim()} -> ${route[2].trim()}`
  const match = input.match(/(?:在|地点|地址|去)([^，。,.；;]+?)(?:开会|会议|讨论|沟通|见|处理|整理|$)/)
  return match?.[1]?.trim()
}

const makeResearchTemplateBlocks = (input, sources = []) => {
  const topic = getResearchTopic(input) || '该主题'
  const sourceBlocks = sources.slice(0, 8).flatMap((source, index) => [
    makeDocumentBlock('todo', `[R${index + 1}] ${source.title}${source.year ? `（${source.year}）` : ''}：${source.abstract ? source.abstract.slice(0, 180) : '待阅读摘要或全文后补充。'}`, false),
  ])

  return [
    makeDocumentBlock('heading', '研究背景'),
    makeDocumentBlock('paragraph', `${topic}需要基于真实资料持续调研。当前模型调用失败或超时，因此先生成可继续扩写的研究草稿；下面的文献条目来自公开论文索引，后续可要求 Agent 对任一方向继续补充、改写或删除。`),
    makeDocumentBlock('heading', '文献调研'),
    ...(sourceBlocks.length ? sourceBlocks : [makeDocumentBlock('todo', '暂未检索到可靠文献，请补充关键词或开启联网检索后重新生成。', false)]),
    makeDocumentBlock('heading', '瓶颈分析'),
    makeDocumentBlock('todo', `从已检索文献中提炼${topic}的核心瓶颈，区分数据、模型、评估、工程落地和安全可信五类问题。`, false),
    makeDocumentBlock('heading', '可能的方法思路'),
    makeDocumentBlock('todo', '基于文献脉络形成 2-3 条候选技术路线，并为每条路线标注依赖、适用场景、验证方法和失败风险。', false),
    makeDocumentBlock('heading', '实验与验证计划'),
    makeDocumentBlock('todo', '确定可用数据集、baseline、评价指标、消融实验、鲁棒性测试和人工专家评审方式。', false),
    makeDocumentBlock('heading', '后续待补充'),
    makeDocumentBlock('todo', '继续让 Agent 阅读/检索更具体的子方向，逐步把文档从计划扩展为可执行研究方案。', false),
  ]
}

const makeProjectTemplateBlocks = (input) => [
  makeDocumentBlock('heading', '项目目标'),
  makeDocumentBlock('paragraph', input),
  makeDocumentBlock('heading', '当前进展'),
  makeDocumentBlock('paragraph', '先记录项目背景、已完成事项、当前阻塞和下一步推进重点。'),
  makeDocumentBlock('heading', '里程碑'),
  makeDocumentBlock('todo', 'M1：明确范围、验收标准和关键风险', false),
  makeDocumentBlock('todo', 'M2：完成核心功能实现与联调验证', false),
  makeDocumentBlock('todo', 'M3：完成体验优化、测试和发布准备', false),
  makeDocumentBlock('heading', '任务拆解'),
  makeDocumentBlock('todo', '拆解负责人、时间点、依赖关系和交付物', false),
  makeDocumentBlock('heading', '风险与决策'),
  makeDocumentBlock('paragraph', '持续记录延期风险、技术债、资源缺口和关键决策。'),
]

const makePayload = (input, type) => {
  if (type === 'bookkeeping') {
    const amount = parseAmount(input)
    return {
      amount,
      currency: 'CNY',
      direction: /收入|工资|奖金|报销|收到/.test(input) ? 'income' : 'expense',
      category: /差旅|出差|酒店|机票|火车|住宿/.test(input)
        ? '差旅'
        : /打车|交通|地铁|公交|车/.test(input)
          ? '交通出行'
          : '其他',
      subcategory: /打车|网约车/.test(input) ? '打车' : undefined,
      paymentMethod: null,
    }
  }

  if (type === 'project') {
    const now = new Date().toISOString()
    return {
      progress: 8,
      dueDate: '2026-05-17',
      columns: [
        { name: '需求澄清', done: 1, total: 3 },
        { name: '设计开发', done: 0, total: 5 },
        { name: '验证发布', done: 0, total: 3 },
      ],
      document: {
        path: '/Projects/未归档/新项目实施文档.md',
        status: 'draft',
        owner: '我',
        lastEditedAt: now,
        properties: [
          { label: '阶段', value: '计划中' },
          { label: '交付物', value: '实施文档 / 任务清单 / 里程碑' },
        ],
        blocks: [
          ...makeProjectTemplateBlocks(input),
        ],
        changes: [{ id: createId('change'), at: now, actor: 'agent', summary: '通过远程 Agent API 创建项目文档。' }],
      },
    }
  }

  if (type === 'research') {
    const now = new Date().toISOString()
    return {
      sourceType: 'text',
      keyPoints: ['核心观点提炼', '上下文归档', '后续可检索'],
      references: ['本次输入', '个人知识库'],
      document: {
        path: '/Research/未归档/研究计划文档.md',
        status: 'draft',
        owner: '我',
        lastEditedAt: now,
        properties: [
          { label: '研究类型', value: '探索性研究' },
          { label: '下一步', value: '补充假设和指标' },
        ],
        blocks: [
          ...makeResearchTemplateBlocks(input),
        ],
        changes: [{ id: createId('change'), at: now, actor: 'agent', summary: '通过远程 Agent API 创建研究文档。' }],
      },
    }
  }

  if (type === 'daily') {
    const title = makeTitle(input, type)
    return {
      schedule: [
        {
          date: extractScheduleDate(input),
          time: extractScheduleTime(input),
          title,
          description: input,
          location: extractLocation(input),
          status: 'next',
        },
      ],
      habits: [{ name: '日终复盘', done: false }],
    }
  }

  return { mood: '灵感', linkedTopics: ['个人知识库', '产品想法'] }
}

const makeSummary = (type, payload) => {
  if (type === 'bookkeeping') return `已提取金额 ${payload.amount ?? 0} 元，归类为${payload.category ?? '未分类'}。`
  if (type === 'project') return '已生成项目实施文档、任务清单和里程碑。'
  if (type === 'research') return '已生成研究计划文档，并提炼核心观点。'
  if (type === 'daily') return '已识别为日程安排，生成时间点和待办。'
  return '已捕捉为备忘录，并生成标签与摘要。'
}

const makeTags = (type, payload) => {
  if (type === 'bookkeeping') return [String(payload.category ?? '账目'), '自动记账']
  if (type === 'project') return ['项目', '实施文档', '里程碑']
  if (type === 'research') return ['研究', '计划文档', '知识库']
  if (type === 'daily') return ['日程', '待办']
  return ['灵感', '备忘']
}

const buildTrace = ({ input, intent, model, confidence, outputPreview, steps }) => ({
  id: createId('trace'),
  input,
  intent,
  model,
  confidence,
  outputPreview,
  steps,
})

const mockIngest = (input, model = 'node-agent-api-mock-v1') => {
  const type = detectType(input)
  const payload = makePayload(input, type)
  const config = typeConfig[type]
  const now = new Date().toISOString()
  const entry = {
    id: createId('entry'),
    type,
    title: makeTitle(input, type, payload.amount),
    summary: makeSummary(type, payload),
    tags: makeTags(type, payload),
    occurredAt: now,
    createdAt: now,
    confidence: type === 'memo' ? 0.84 : 0.91,
    payload,
    ui: { card: config.card, accent: config.accent, icon: config.icon },
  }

  return {
    entry,
    trace: buildTrace({
      input,
      intent: config.intent,
      model,
      confidence: entry.confidence,
      outputPreview: entry.summary,
      steps: [
        { label: '远程 API 接收', detail: '收到自然语言输入', status: 'done' },
        { label: '意图路由', detail: `命中 ${config.intent}`, status: 'done' },
        { label: '结构化输出', detail: '返回 entry + trace', status: 'done' },
      ],
    }),
  }
}

const mockPatchDocument = (entry, instruction, model = 'node-agent-api-mock-v1') => {
  const now = new Date().toISOString()
  const document = entry.payload?.document ?? {
    path: `/${entry.type === 'research' ? 'Research' : 'Projects'}/${entry.title}.md`,
    status: 'active',
    owner: '我',
    properties: [],
    blocks: [],
    changes: [],
  }

  const wantsMetrics = /指标|评估|衡量|命中率|幻觉|准确/.test(instruction)
  const wantsDelete = /删除|移除|删掉/.test(instruction)
  const wantsRewrite = /修改|改写|重写|替换|更正/.test(instruction)
  const keywordMatch = instruction.match(/(?:删除|移除|删掉|修改|改写|重写|替换|更正)(.+?)(?:内容|段落|部分|$)/)
  const keyword = keywordMatch?.[1]?.replace(/[，。,.]/g, '').trim()
  const generatedBlocks = wantsMetrics
    ? [
        makeDocumentBlock('heading', '评估指标'),
        makeDocumentBlock('todo', '定义结构化输出通过率、用户修正率和文档采纳率', false),
        makeDocumentBlock('todo', '记录模型生成内容的可追溯引用和人工确认结果', false),
      ]
    : [
        makeDocumentBlock('heading', 'AI 追加内容'),
        makeDocumentBlock('paragraph', instruction),
      ]
  const currentBlocks = document.blocks ?? []
  const blocks = wantsDelete
    ? currentBlocks.filter((block) => (keyword ? !block.text.includes(keyword) : block.id !== currentBlocks.at(-1)?.id))
    : wantsRewrite
      ? currentBlocks.map((block, index) =>
          index === 0 || (keyword && block.text.includes(keyword))
            ? { ...block, text: instruction.replace(/^(修改|改写|重写|替换|更正)/, '').trim() || block.text }
            : block,
        )
      : [...currentBlocks, ...generatedBlocks]
  const operation = wantsDelete ? '删除' : wantsRewrite ? '修改' : '追加'

  const updatedEntry = {
    ...entry,
    summary: entry.type === 'research' ? '研究文档已通过远程 API 更新。' : '项目文档已通过远程 API 更新。',
    payload: {
      ...entry.payload,
      document: {
        ...document,
        lastEditedAt: now,
        blocks,
        changes: [
          { id: createId('change'), at: now, actor: 'agent', summary: `远程 Agent ${operation}：${instruction}` },
          ...(document.changes ?? []),
        ],
      },
    },
  }

  return {
    entry: updatedEntry,
    trace: buildTrace({
      input: instruction,
      intent: `${entry.type}.document.patch`,
      model,
      confidence: 0.89,
      outputPreview: `已对 ${updatedEntry.payload.document.path} 执行${operation}操作。`,
      steps: [
        { label: '读取页面上下文', detail: '接收 entry 和 instruction', status: 'done' },
        { label: '生成 patch', detail: `返回${operation}操作`, status: 'done' },
      ],
    }),
  }
}

const extractJsonObject = (content) => {
  try {
    return JSON.parse(content)
  } catch {
    const start = content.indexOf('{')
    const end = content.lastIndexOf('}')
    if (start === -1 || end === -1 || end <= start) throw new Error('model response does not contain JSON')
    return JSON.parse(content.slice(start, end + 1))
  }
}

const getResponseFormat = (schemaName, schema) => {
  if (siliconFlowConfig.responseFormat === 'json_schema') {
    return {
      type: 'json_schema',
      json_schema: {
        name: schemaName,
        schema,
      },
    }
  }

  return { type: 'json_object' }
}

const chatWithSiliconFlow = async ({
  messages,
  schemaName,
  schema,
  maxTokens = siliconFlowConfig.maxTokens,
  thinkingBudget = siliconFlowConfig.thinkingBudget,
  enableThinking = siliconFlowConfig.enableThinking,
  timeoutMs = siliconFlowConfig.requestTimeoutMs,
}) => {
  if (!siliconFlowConfig.apiKey) {
    throw new Error('SILICONFLOW_API_KEY is not configured')
  }

  const body = {
    model: siliconFlowConfig.model,
    messages,
    temperature: siliconFlowConfig.temperature,
    max_tokens: maxTokens,
    response_format: getResponseFormat(schemaName, schema),
  }
  if (typeof enableThinking === 'boolean') body.enable_thinking = enableThinking
  if (enableThinking === true && Number.isFinite(thinkingBudget) && thinkingBudget > 0) {
    body.thinking_budget = thinkingBudget
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)

  try {
    const response = await fetch(`${siliconFlowConfig.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${siliconFlowConfig.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })

    if (!response.ok) {
      const errorText = await response.text()
      throw new Error(`SiliconFlow chat failed with ${response.status}: ${errorText}`)
    }

    const completion = await response.json()
    const content = completion?.choices?.[0]?.message?.content
    if (!content || typeof content !== 'string') {
      throw new Error('SiliconFlow response missing message content')
    }

  return extractJsonObject(content)
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error(`SiliconFlow chat timed out after ${timeoutMs}ms`)
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

const researchQueryPlanSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    title: { type: 'string' },
    topic: { type: 'string' },
    searchQueries: { type: 'array', items: { type: 'string' } },
    focusAreas: { type: 'array', items: { type: 'string' } },
  },
  required: ['title', 'topic', 'searchQueries', 'focusAreas'],
}

const fallbackResearchQueryPlan = (input) => {
  const topic = getResearchTopic(input) || cleanIntentText(input) || input
  const normalizedTopic = topic
    .replace(/工业/g, 'industrial')
    .replace(/时序|时间序列/g, 'time series')
    .replace(/世界模型/g, 'world model')
    .replace(/研究/g, 'research')
    .trim()
  const baseQuery = /[a-z]/i.test(normalizedTopic) ? normalizedTopic : topic
  const expandedQueries = []
  if (/工业/.test(input) || /industrial/i.test(baseQuery)) {
    expandedQueries.push(
      'industrial time series anomaly detection',
      'industrial time series forecasting',
      'industrial digital twin time series',
      'model predictive control industrial systems',
    )
  }
  if (/时序|时间序列/.test(input) || /time series/i.test(baseQuery)) {
    expandedQueries.push(
      'time series forecasting transformer',
      'time series foundation model',
      'multivariate time series anomaly detection',
    )
  }
  if (/世界模型/.test(input) || /world model/i.test(baseQuery)) {
    expandedQueries.push(
      'industrial time series world model',
      'industrial process temporal world model',
      'time series world model control',
      'world models reinforcement learning',
      'latent dynamics model world model',
      'state space model industrial time series',
    )
  }

  return {
    title: makeTitle(input, 'research'),
    topic,
    searchQueries: Array.from(new Set([
      ...expandedQueries,
      baseQuery,
      `${baseQuery} survey`,
      `${baseQuery} methods challenges`,
      `${baseQuery} benchmark dataset evaluation`,
    ])).slice(0, 8),
    focusAreas: ['文献调研', '瓶颈分析', '候选方法', '实验设计', '落地风险'],
  }
}

const expandResearchQueries = (input, queries = []) => {
  const fallback = fallbackResearchQueryPlan(input)
  return Array.from(new Set([...fallback.searchQueries, ...queries])).slice(0, 10)
}

const buildResearchQueryPlan = async (input, options = {}) => {
  if (normalizeAgentOptions(options).enableThinking === false) return fallbackResearchQueryPlan(input)
  if (!siliconFlowConfig.apiKey) return fallbackResearchQueryPlan(input)

  try {
    const raw = await chatWithSiliconFlow({
      schemaName: 'ai_copilot_research_query_plan',
      schema: researchQueryPlanSchema,
      maxTokens: 600,
      thinkingBudget: 0,
      enableThinking: false,
      timeoutMs: Number(process.env.SILICONFLOW_QUERY_PLAN_TIMEOUT_MS ?? 10000),
      messages: [
        {
          role: 'system',
          content:
            '你是研究助理的检索规划器。把中文研究需求转成真实学术检索计划，只输出 JSON。searchQueries 必须优先使用英文专业检索词，覆盖综述、方法、挑战、benchmark/dataset/evaluation。不要编造论文。',
        },
        {
          role: 'user',
          content: JSON.stringify({ input, options: normalizeAgentOptions(options) }),
        },
      ],
    })
    const fallback = fallbackResearchQueryPlan(input)
    return {
      title: typeof raw.title === 'string' && raw.title ? raw.title : fallback.title,
      topic: typeof raw.topic === 'string' && raw.topic ? raw.topic : fallback.topic,
      searchQueries: Array.isArray(raw.searchQueries) && raw.searchQueries.length
        ? expandResearchQueries(input, raw.searchQueries.map(String).filter(Boolean))
        : fallback.searchQueries,
      focusAreas: Array.isArray(raw.focusAreas) && raw.focusAreas.length
        ? raw.focusAreas.map(String).filter(Boolean).slice(0, 8)
        : fallback.focusAreas,
    }
  } catch {
    return fallbackResearchQueryPlan(input)
  }
}

const fetchJsonWithTimeout = async (url, timeoutMs = Number(process.env.RESEARCH_SOURCE_TIMEOUT_MS ?? 8000), headers = {}) => {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'AI-Copilot-Research-Agent/0.1',
        ...headers,
      },
      signal: controller.signal,
    })
    if (!response.ok) throw new Error(`fetch failed ${response.status}`)
    return await response.json()
  } finally {
    clearTimeout(timeout)
  }
}

const decodeHtml = (text = '') =>
  String(text)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")

const abstractFromInvertedIndex = (invertedIndex) => {
  if (!invertedIndex || typeof invertedIndex !== 'object') return ''
  const words = []
  Object.entries(invertedIndex).forEach(([word, positions]) => {
    if (!Array.isArray(positions)) return
    positions.forEach((position) => {
      words[position] = word
    })
  })
  return words.filter(Boolean).join(' ')
}

const normalizeSourceTitle = (title) => String(title ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()

const searchOpenAlex = async (query) => {
  const mailto = process.env.OPENALEX_MAILTO ? `&mailto=${encodeURIComponent(process.env.OPENALEX_MAILTO)}` : ''
  const url = `https://api.openalex.org/works?search=${encodeURIComponent(query)}&per-page=6&sort=cited_by_count:desc${mailto}`
  const data = await fetchJsonWithTimeout(url)

  return (data.results ?? []).map((item) => {
    const doi = typeof item.doi === 'string' ? item.doi.replace(/^https?:\/\/doi.org\//i, '') : ''
    const landingUrl =
      item.primary_location?.landing_page_url ??
      item.open_access?.oa_url ??
      (doi ? `https://doi.org/${doi}` : item.id)
    return {
      source: 'OpenAlex',
      title: decodeHtml(item.title ?? ''),
      year: item.publication_year,
      authors: (item.authorships ?? []).slice(0, 4).map((authorship) => authorship.author?.display_name).filter(Boolean),
      venue: item.primary_location?.source?.display_name ?? item.host_venue?.display_name ?? '',
      abstract: abstractFromInvertedIndex(item.abstract_inverted_index),
      citationCount: Number(item.cited_by_count ?? 0),
      doi,
      url: landingUrl,
      query,
    }
  })
}

const searchSemanticScholar = async (query) => {
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(query)}&limit=6&fields=title,year,authors,abstract,citationCount,url,venue,externalIds`
  const data = await fetchJsonWithTimeout(url)

  return (data.data ?? []).map((item) => ({
    source: 'Semantic Scholar',
    title: decodeHtml(item.title ?? ''),
    year: item.year,
    authors: (item.authors ?? []).slice(0, 4).map((author) => author.name).filter(Boolean),
    venue: item.venue ?? '',
    abstract: item.abstract ?? '',
    citationCount: Number(item.citationCount ?? 0),
    doi: item.externalIds?.DOI ?? '',
    url: item.url,
    query,
  }))
}

const researchStopWords = new Set([
  'with',
  'from',
  'that',
  'this',
  'using',
  'based',
  'model',
  'models',
  'time',
  'series',
  'method',
  'methods',
  'survey',
  'research',
  'study',
  'analysis',
  'benchmark',
  'dataset',
  'evaluation',
  'challenges',
])

const tokenizeResearchText = (text) =>
  String(text ?? '')
    .toLowerCase()
    .replace(/工业/g, ' industrial ')
    .replace(/时序|时间序列/g, ' time series ')
    .replace(/世界模型/g, ' world model ')
    .replace(/异常/g, ' anomaly ')
    .replace(/预测/g, ' forecasting ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 3 && !researchStopWords.has(token))

const buildRelevanceTerms = (queries = []) =>
  Array.from(new Set(queries.flatMap((query) => tokenizeResearchText(query)))).slice(0, 40)

const buildResearchConstraints = (input, queries = []) => {
  const text = `${input} ${queries.join(' ')}`.toLowerCase()
  return {
    needsTemporal: /时序|时间序列|time series|temporal/.test(text),
    needsIndustrial: /工业|industrial|manufacturing|process/.test(text),
    needsWorldModel: /世界模型|world model/.test(text),
  }
}

const researchSourceText = (source) =>
  `${source.title ?? ''} ${source.abstract ?? ''} ${source.venue ?? ''} ${source.query ?? ''}`.toLowerCase()

const inferResearchSourceRole = (source) => {
  const text = researchSourceText(source)
  if (/foundation model|large time series|pre[-\s]?train|transformer|forecast/i.test(text)) return '时序预测/基础模型'
  if (/anomaly|fault|diagnosis|prognostic|predictive maintenance/i.test(text)) return '异常检测/故障诊断'
  if (/digital twin|cyber[-\s]?physical|simulation|model predictive control|control/i.test(text)) return '数字孪生/控制/仿真'
  if (/world model|latent dynamics|state[-\s]?space|dynamics model/i.test(text)) return '世界模型/潜在动力学'
  if (/benchmark|dataset|evaluation|survey|review/i.test(text)) return '综述/数据集/评估'
  return '背景资料'
}

const scoreResearchSource = (source, terms, constraints = {}) => {
  const title = String(source.title ?? '').toLowerCase()
  const abstract = String(source.abstract ?? '').toLowerCase()
  const venue = String(source.venue ?? '').toLowerCase()
  const combined = `${title} ${abstract} ${venue}`
  let score = 0

  terms.forEach((term) => {
    if (title.includes(term)) score += 4
    if (abstract.includes(term)) score += 1
    if (venue.includes(term)) score += 1
  })

  if (/time[-\s]?series/i.test(combined)) score += 5
  if (/state[-\s]?space|sequence model|temporal foundation|large time series/i.test(combined)) score += 4
  if (/industrial|manufacturing|process industry|equipment|sensor|fault diagnosis/i.test(combined)) score += 4
  if (/forecast|anomaly|digital twin|control|world model|latent dynamics|model predictive control/i.test(combined)) {
    score += 3
  }
  if (terms.includes('industrial') && !/industrial|manufacturing|process industry|equipment|sensor|fault|anomaly|digital twin|control/i.test(combined)) {
    score -= 8
  }
  if ((terms.includes('forecasting') || terms.includes('anomaly')) && !/time[-\s]?series|forecast|anomaly|fault|sensor|control/i.test(combined)) {
    score -= 6
  }
  if (constraints.needsTemporal && !/time[-\s]?series|temporal|sequence|sequential|forecast/i.test(combined)) score -= 8
  if (constraints.needsIndustrial && !/industrial|manufacturing|process|factory|equipment|sensor|cyber-physical|fault/i.test(combined)) score -= 5
  if (constraints.needsWorldModel && !/world model|latent dynamics|state[-\s]?space|dynamics model|model predictive control|digital twin|simulation|control/i.test(combined)) score -= 3
  if (/object detection|one-stage object|open-set object|yolo|detr|image|vision/i.test(title) && !/time[-\s]?series|industrial|temporal|sensor/i.test(combined)) {
    score -= 14
  }
  if (/array programming|document recognition|ecological systems|public-private partnerships|bioinformatics enrichment|conference series|structural equation modeling|review of deep learning/i.test(title)) {
    score -= 6
  }

  return score
}

const rankAndDedupeSources = (sources, limit = Number(process.env.RESEARCH_SOURCE_LIMIT ?? 10), relevanceTerms = [], constraints = {}) => {
  const seen = new Set()
  const ranked = sources
    .filter((source) => source.title && source.url)
    .map((source) => ({ ...source, relevanceScore: scoreResearchSource(source, relevanceTerms, constraints) }))
    .filter((source) => source.relevanceScore >= Number(process.env.RESEARCH_FALLBACK_RELEVANCE_SCORE ?? -2))
    .sort((a, b) => {
      const relevanceScore = Number(b.relevanceScore ?? 0) - Number(a.relevanceScore ?? 0)
      if (relevanceScore !== 0) return relevanceScore
      const abstractScore = Number(Boolean(b.abstract)) - Number(Boolean(a.abstract))
      if (abstractScore !== 0) return abstractScore
      return Number(b.citationCount ?? 0) - Number(a.citationCount ?? 0)
    })
    .filter((source) => {
      const key = source.doi ? `doi:${source.doi.toLowerCase()}` : `title:${normalizeSourceTitle(source.title)}`
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })

  const minScore = Number(process.env.RESEARCH_MIN_RELEVANCE_SCORE ?? 4)
  const strict = relevanceTerms.length === 0 ? ranked : ranked.filter((source) => source.relevanceScore >= minScore)
  const selected = strict.length >= Math.min(5, limit) ? strict : ranked

  return selected
    .slice(0, limit)
    .map((source, index) => ({ ...source, id: `R${index + 1}` }))
}

const diversifyAcceptedSources = (input, sources, acceptedSources) => {
  const maxSources = Number(process.env.RESEARCH_EVALUATED_SOURCE_LIMIT ?? 8)
  const constraints = buildResearchConstraints(input, [])
  const accepted = [...acceptedSources]
  const acceptedIds = new Set(accepted.map((source) => source.id))
  const candidates = sources
    .filter((source) => !acceptedIds.has(source.id))
    .map((source) => ({
      ...source,
      role: inferResearchSourceRole(source),
      relevance: Math.max(0, Math.min(1, (scoreResearchSource(source, buildRelevanceTerms([input]), constraints) + 6) / 18)),
    }))
    .sort((a, b) => Number(b.relevance ?? 0) - Number(a.relevance ?? 0))

  const ensureRole = (pattern, fallbackRole, useFor) => {
    if (accepted.length >= maxSources) return
    if (accepted.some((source) => pattern.test(source.role))) return
    const candidate = candidates.find((source) => pattern.test(source.role))
    if (!candidate) return
    acceptedIds.add(candidate.id)
    accepted.push({
      id: candidate.id,
      relevance: Math.max(0.55, candidate.relevance),
      role: candidate.role || fallbackRole,
      rationale: `补充覆盖${fallbackRole}方向，避免研究计划只围绕单一关键词展开。`,
      useFor,
    })
  }

  if (constraints.needsTemporal) {
    ensureRole(/时序|预测|基础模型/, '时序预测/基础模型', ['文献调研', '方法路线', '实验基线'])
  }
  if (constraints.needsIndustrial) {
    ensureRole(/异常|故障|数字孪生|控制|仿真/, '工业场景建模/诊断', ['瓶颈分析', '工程落地', '评估设计'])
  }
  if (constraints.needsWorldModel) {
    ensureRole(/世界模型|潜在动力学|数字孪生|控制|仿真/, '世界模型/潜在动力学', ['方法路线', '实验设计', '风险分析'])
  }

  return accepted.slice(0, maxSources)
}

const rankResearchSourcesByQuery = (sources, queries, input = '', limit = Number(process.env.RESEARCH_SOURCE_LIMIT ?? 10)) => {
  const selected = []
  const seen = new Set()
  const perQueryLimit = Number(process.env.RESEARCH_PER_QUERY_SOURCE_LIMIT ?? 2)

  queries.forEach((query) => {
    const ranked = rankAndDedupeSources(
      sources.filter((source) => source.query === query),
      perQueryLimit,
      buildRelevanceTerms([input, query]),
      buildResearchConstraints(input, [query]),
    )
    ranked.forEach((source) => {
      const key = source.doi ? `doi:${source.doi.toLowerCase()}` : `title:${normalizeSourceTitle(source.title)}`
      if (seen.has(key) || selected.length >= limit) return
      seen.add(key)
      selected.push(source)
    })
  })

  if (selected.length < limit) {
    rankAndDedupeSources(sources, limit, buildRelevanceTerms([input, ...queries]), buildResearchConstraints(input, queries))
      .forEach((source) => {
        const key = source.doi ? `doi:${source.doi.toLowerCase()}` : `title:${normalizeSourceTitle(source.title)}`
        if (seen.has(key) || selected.length >= limit) return
        seen.add(key)
        selected.push(source)
      })
  }

  return selected.map((source, index) => ({ ...source, id: `R${index + 1}` }))
}

const fetchResearchSources = async (queries, input = '') => {
  const jobs = queries.slice(0, 8).flatMap((query) => [
    searchOpenAlex(query).catch(() => []),
    searchSemanticScholar(query).catch(() => []),
  ])
  const results = await Promise.all(jobs)
  return rankResearchSourcesByQuery(results.flat(), queries, input)
}

const sourceReferenceStrings = (sources) =>
  sources.map((source) => `${source.id}. ${source.title}${source.year ? ` (${source.year})` : ''}${source.authors?.length ? ` - ${source.authors.join(', ')}` : ''}. ${source.url}`)

const sourceEvaluationSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    acceptedSources: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          relevance: { type: 'number' },
          role: { type: 'string' },
          rationale: { type: 'string' },
          useFor: { type: 'array', items: { type: 'string' } },
        },
        required: ['id', 'relevance', 'role', 'rationale', 'useFor'],
      },
    },
    rejectedSourceIds: { type: 'array', items: { type: 'string' } },
    coverageGaps: { type: 'array', items: { type: 'string' } },
  },
  required: ['acceptedSources', 'rejectedSourceIds', 'coverageGaps'],
}

const evaluateResearchSourcesByRule = (input, sources) => {
  const constraints = buildResearchConstraints(input, [])
  const terms = buildRelevanceTerms([input])
  const acceptedSources = sources
    .map((source) => ({
      ...source,
      relevance: Math.max(0, Math.min(1, (scoreResearchSource(source, terms, constraints) + 6) / 18)),
    }))
    .filter((source) => source.relevance >= 0.42)
    .slice(0, Number(process.env.RESEARCH_EVALUATED_SOURCE_LIMIT ?? 8))
    .map((source) => ({
      id: source.id,
      relevance: source.relevance,
      role: inferResearchSourceRole(source),
      rationale: '基于标题、摘要和研究主题的规则相关性评分保留。',
      useFor: ['文献调研', '瓶颈分析', '方法路线'],
    }))

  const diversifiedSources = diversifyAcceptedSources(input, sources, acceptedSources)

  return {
    acceptedSources: diversifiedSources,
    rejectedSourceIds: sources.filter((source) => !diversifiedSources.some((item) => item.id === source.id)).map((source) => source.id),
    coverageGaps: acceptedSources.length < 5 ? ['可用高相关来源不足，需要继续补充更具体关键词。'] : [],
  }
}

const evaluateResearchSources = async (input, queryPlan, sources, options = {}) => {
  const fallback = evaluateResearchSourcesByRule(input, sources)
  if (normalizeAgentOptions(options).enableThinking === false) return fallback
  if (!siliconFlowConfig.apiKey || sources.length === 0) return fallback

  try {
    const raw = await chatWithSiliconFlow({
      schemaName: 'ai_copilot_source_evaluation',
      schema: sourceEvaluationSchema,
      maxTokens: Number(process.env.SILICONFLOW_SOURCE_EVAL_MAX_TOKENS ?? 1200),
      thinkingBudget: 0,
      enableThinking: false,
      timeoutMs: Number(process.env.SILICONFLOW_SOURCE_EVAL_TIMEOUT_MS ?? 12000),
      messages: [
        {
          role: 'system',
          content:
            '你是研究文献质量评估器。只输出 JSON。任务：判断候选来源是否真正服务于用户研究主题。拒绝只因关键词碰巧命中的论文，例如目标检测、通用工具库、无关行业、无关综述。保留能支撑文献调研、瓶颈分析、方法路线、实验设计的来源。不要编造来源。',
        },
        {
          role: 'user',
          content: JSON.stringify({
            input,
            queryPlan,
            sources: sources.map((source) => ({
              id: source.id,
              title: source.title,
              year: source.year,
              venue: source.venue,
              query: source.query,
              abstract: source.abstract ? source.abstract.slice(0, 900) : '',
              url: source.url,
              citationCount: source.citationCount,
            })),
            options: normalizeAgentOptions(options),
          }),
        },
      ],
    })
    const acceptedSources = Array.isArray(raw.acceptedSources)
      ? raw.acceptedSources
          .filter((item) => item?.id && sources.some((source) => source.id === item.id))
          .map((item) => ({
            id: String(item.id),
            relevance: Math.max(0, Math.min(1, Number(item.relevance ?? 0))),
            role: typeof item.role === 'string' ? item.role : '相关资料',
            rationale: typeof item.rationale === 'string' ? item.rationale : '',
            useFor: Array.isArray(item.useFor) ? item.useFor.map(String).slice(0, 6) : [],
          }))
          .filter((item) => item.relevance >= Number(process.env.RESEARCH_SOURCE_EVAL_MIN_RELEVANCE ?? 0.55))
          .slice(0, Number(process.env.RESEARCH_EVALUATED_SOURCE_LIMIT ?? 8))
      : []

    if (acceptedSources.length < Number(process.env.RESEARCH_MIN_ACCEPTED_SOURCES ?? 3)) return fallback

    return {
      acceptedSources: diversifyAcceptedSources(input, sources, acceptedSources),
      rejectedSourceIds: Array.isArray(raw.rejectedSourceIds) ? raw.rejectedSourceIds.map(String) : [],
      coverageGaps: Array.isArray(raw.coverageGaps) ? raw.coverageGaps.map(String).slice(0, 8) : [],
    }
  } catch {
    return fallback
  }
}

const formatResearchContextForPrompt = (context) => {
  if (!context?.sources?.length) return '未检索到可用文献来源。必须在文档中标注需要继续检索，不能编造引用。'
  return context.sources
    .map((source) =>
      [
        `${source.id}: ${source.title}`,
        `year: ${source.year ?? 'unknown'}`,
        `authors: ${(source.authors ?? []).join(', ') || 'unknown'}`,
        `venue: ${source.venue || 'unknown'}`,
        `citations: ${source.citationCount ?? 0}`,
        `url: ${source.url}`,
        `query: ${source.query}`,
        `abstract: ${source.abstract ? source.abstract.slice(0, 900) : '摘要缺失，需后续阅读原文确认。'}`,
      ].join('\n'),
    )
    .join('\n\n')
}

const buildResearchContext = async (input, options = {}) => {
  const queryPlan = await buildResearchQueryPlan(input, options)
  const candidateSources = await fetchResearchSources(queryPlan.searchQueries, input)
  const evaluation = await evaluateResearchSources(input, queryPlan, candidateSources, options)
  const acceptedIds = new Set(evaluation.acceptedSources.map((source) => source.id))
  const sources = candidateSources
    .filter((source) => acceptedIds.has(source.id))
    .map((source) => ({
      ...source,
      evaluation: evaluation.acceptedSources.find((item) => item.id === source.id),
    }))
  return {
    queryPlan,
    candidateSources,
    evaluation,
    sources,
    references: sourceReferenceStrings(sources),
    promptContext: formatResearchContextForPrompt({ sources }),
  }
}

const ingestSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    type: { type: 'string', enum: ['memo', 'project', 'research', 'daily', 'bookkeeping'] },
    title: { type: 'string' },
    summary: { type: 'string' },
    tags: { type: 'array', items: { type: 'string' } },
    confidence: { type: 'number' },
    contentMd: { type: 'string' },
    payload: { type: 'object' },
  },
  required: ['type', 'title', 'summary', 'tags', 'confidence', 'payload'],
}

const routerSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    type: { type: 'string', enum: ['memo', 'project', 'research', 'daily', 'bookkeeping'] },
    intent: {
      type: 'string',
      enum: [
        'memo.capture',
        'project.create_plan',
        'research.create_plan',
        'research.extract_note',
        'daily.create_schedule',
        'bookkeeping.create_transaction',
      ],
    },
    confidence: { type: 'number' },
    reasoning: { type: 'string' },
    needsConfirmation: { type: 'boolean' },
    extracted: {
      type: 'object',
      additionalProperties: false,
      properties: {
        title: { type: 'string' },
        date: { type: 'string' },
        time: { type: 'string' },
        endTime: { type: 'string' },
        location: { type: 'string' },
        amount: { type: 'number' },
        direction: { type: 'string', enum: ['income', 'expense', 'unknown'] },
        category: { type: 'string' },
        target: { type: 'string' },
        action: { type: 'string' },
        topic: { type: 'string' },
      },
      required: [],
    },
    alternatives: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          type: { type: 'string', enum: ['memo', 'project', 'research', 'daily', 'bookkeeping'] },
          confidence: { type: 'number' },
          reason: { type: 'string' },
        },
        required: ['type', 'confidence', 'reason'],
      },
    },
  },
  required: ['type', 'intent', 'confidence', 'reasoning', 'needsConfirmation', 'extracted', 'alternatives'],
}

const patchSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    summary: { type: 'string' },
    changeSummary: { type: 'string' },
    appendBlocks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          type: { type: 'string', enum: ['heading', 'paragraph', 'todo', 'callout', 'quote', 'divider'] },
          text: { type: 'string' },
          checked: { type: 'boolean' },
        },
        required: ['type', 'text'],
      },
    },
    updateBlocks: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          text: { type: 'string' },
          checked: { type: 'boolean' },
        },
        required: ['id'],
      },
    },
    deleteBlockIds: {
      type: 'array',
      items: { type: 'string' },
    },
    updateProperties: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          label: { type: 'string' },
          value: { type: 'string' },
        },
        required: ['label', 'value'],
      },
    },
  },
  required: ['summary', 'changeSummary', 'appendBlocks', 'updateBlocks', 'deleteBlockIds', 'updateProperties'],
}

const normalizeBlocks = (blocks) => {
  if (!Array.isArray(blocks)) return []

  return blocks
    .filter((block) => block && typeof block.text === 'string')
    .slice(0, 48)
    .map((block) =>
      makeDocumentBlock(
        ['heading', 'paragraph', 'todo', 'callout', 'quote', 'divider'].includes(block.type)
          ? block.type
          : 'paragraph',
        block.text,
        Boolean(block.checked),
      ),
    )
}

const markdownToDocumentBlocks = (markdown) => {
  if (typeof markdown !== 'string' || !markdown.trim()) return []

  return markdown
    .split(/\n{2,}/)
    .map((rawBlock) => rawBlock.trim())
    .filter(Boolean)
    .slice(0, 48)
    .map((rawBlock) => {
      const todoMatch = rawBlock.match(/^- \[(x|X| )\]\s+(.+)$/s)
      if (todoMatch) return makeDocumentBlock('todo', todoMatch[2].trim(), todoMatch[1].toLowerCase() === 'x')
      if (/^---+$/.test(rawBlock)) return makeDocumentBlock('divider', '')
      if (rawBlock.startsWith('## ')) return makeDocumentBlock('heading', rawBlock.replace(/^##\s+/, '').trim())
      if (rawBlock.startsWith('# ')) return makeDocumentBlock('heading', rawBlock.replace(/^#\s+/, '').trim())
      if (rawBlock.startsWith('> ')) return makeDocumentBlock('quote', rawBlock.replace(/^>\s?/, '').trim())
      if (/^[-*]\s+/.test(rawBlock)) return makeDocumentBlock('todo', rawBlock.replace(/^[-*]\s+/, '').trim(), false)
      return makeDocumentBlock('paragraph', rawBlock)
    })
}

const normalizeProperties = (properties) => {
  if (!Array.isArray(properties)) return []

  return properties
    .filter((property) => property && typeof property.label === 'string' && typeof property.value === 'string')
    .slice(0, 12)
    .map((property) => ({ label: property.label, value: property.value }))
}

const normalizeSchedule = (schedule, input) => {
  const fallback = makePayload(input, 'daily').schedule
  if (!Array.isArray(schedule) || schedule.length === 0) return fallback

  return schedule.slice(0, 8).map((item) => ({
    date: typeof item?.date === 'string' ? item.date : extractScheduleDate(input),
    time: typeof item?.time === 'string' ? item.time : extractScheduleTime(input),
    endTime: typeof item?.endTime === 'string' ? item.endTime : undefined,
    title: typeof item?.title === 'string' && item.title ? compactTitle(item.title, '日程事项') : makeTitle(input, 'daily'),
    description: typeof item?.description === 'string' ? item.description : input,
    location: typeof item?.location === 'string' ? item.location : extractLocation(input),
    status: ['done', 'next', 'todo'].includes(item?.status) ? item.status : 'todo',
  }))
}

const intentForType = (type) => {
  if (type === 'research') return 'research.create_plan'
  return typeConfig[type]?.intent ?? typeConfig.memo.intent
}

const clampConfidence = (value) => Math.min(1, Math.max(0, Number(value)))

const scoreRouterConfidence = ({ rawConfidence, type, fallbackType, signals, corrected }) => {
  const modelConfidence = Number.isFinite(Number(rawConfidence)) ? clampConfidence(rawConfidence) : undefined
  let signalConfidence = type === fallbackType ? 0.82 : 0.68

  if (type === 'bookkeeping' && signals.hasBookkeeping) signalConfidence = 0.94
  else if (type === 'daily' && (signals.hasScheduleTime || signals.hasTravelEvent)) signalConfidence = 0.92
  else if (type === 'daily' && signals.hasDaily) signalConfidence = 0.88
  else if (type === 'research' && signals.hasResearch) signalConfidence = 0.9
  else if (type === 'project' && signals.hasProject) signalConfidence = 0.88
  else if (type === 'memo' && fallbackType === 'memo') signalConfidence = 0.78

  if (corrected) return Math.max(modelConfidence ?? 0, signalConfidence, 0.82)
  if (modelConfidence === undefined) return signalConfidence
  if (type === fallbackType) return Math.max(modelConfidence, signalConfidence)
  return Math.min(modelConfidence, signalConfidence)
}

const normalizeRouterResult = (input, raw, model = 'rule-router-v1') => {
  const fallbackType = detectType(input)
  const fallbackSignals = getIntentSignals(input)
  const isRuleRouter = model === 'rule-router-v1' || model === 'rule-router-after-llm-error'
  const rawType = ['memo', 'project', 'research', 'daily', 'bookkeeping'].includes(raw?.type) ? raw.type : fallbackType
  let type = rawType
  let correction = ''

  if (fallbackSignals.hasBookkeeping && rawType !== 'bookkeeping') {
    type = 'bookkeeping'
    correction = '规则纠偏：检测到金额和记账/消费/报销信号。'
  } else if (fallbackSignals.hasDaily && rawType === 'memo') {
    type = 'daily'
    correction = '规则纠偏：检测到明确时间、出行或日程信号。'
  } else if (fallbackSignals.hasResearch && rawType === 'memo') {
    type = 'research'
    correction = '规则纠偏：检测到研究/论文/调研信号。'
  } else if (fallbackSignals.hasProject && rawType === 'memo') {
    type = 'project'
    correction = '规则纠偏：检测到项目/任务/里程碑信号。'
  }

  const confidence = scoreRouterConfidence({
    rawConfidence: raw?.confidence,
    type,
    fallbackType,
    signals: fallbackSignals,
    corrected: Boolean(correction),
  })

  return {
    type,
    intent: intentForType(type),
    confidence,
    reasoning: correction || (typeof raw?.reasoning === 'string' && raw.reasoning
      ? raw.reasoning
      : isRuleRouter
        ? `规则兜底命中 ${intentForType(type)}`
        : `LLM Router 选择 ${intentForType(type)}，服务端规则未发现冲突。`),
    needsConfirmation: Boolean(raw?.needsConfirmation) && !correction,
    extracted: raw?.extracted && typeof raw.extracted === 'object' ? raw.extracted : {},
    alternatives: Array.isArray(raw?.alternatives) ? raw.alternatives.slice(0, 3) : [],
    model,
    fallbackType,
    corrected: Boolean(correction),
    signals: {
      hasAmount: fallbackSignals.hasAmount,
      hasScheduleTime: fallbackSignals.hasScheduleTime,
      hasTravelEvent: fallbackSignals.hasTravelEvent,
      hasBookkeeping: fallbackSignals.hasBookkeeping,
      hasResearch: fallbackSignals.hasResearch,
      hasProject: fallbackSignals.hasProject,
      hasDaily: fallbackSignals.hasDaily,
    },
  }
}

const fallbackRouteIntent = (input, model = 'rule-router-v1') =>
  normalizeRouterResult(input, {
    type: detectType(input),
    intent: intentForType(detectType(input)),
    confidence: detectType(input) === 'memo' ? 0.72 : 0.86,
    reasoning: 'LLM Router 不可用，使用服务端高置信规则兜底。',
    needsConfirmation: false,
    extracted: {},
    alternatives: [],
  }, model)

const routeIntent = async (input, options = {}) => {
  if (agentProvider !== 'siliconflow' || !siliconFlowConfig.apiKey) {
    return fallbackRouteIntent(input)
  }

  try {
    const raw = await chatWithSiliconFlow({
      schemaName: 'ai_copilot_intent_router',
      schema: routerSchema,
      maxTokens: Number(process.env.SILICONFLOW_ROUTER_MAX_TOKENS ?? 520),
      thinkingBudget: 0,
      enableThinking: false,
      timeoutMs: Number(process.env.SILICONFLOW_ROUTER_TIMEOUT_MS ?? 6000),
      messages: [
        {
          role: 'system',
          content:
            '你是 AI 智能协同助理的意图路由器，只输出 JSON。你的任务是判断用户输入应该进入哪个业务模块，而不是生成最终内容。模块定义：memo=灵感/备忘/模糊记录；daily=日程/提醒/会议/出行/带日期时间的安排；bookkeeping=支出/收入/报销/账单；project=项目管理/任务拆解/实施计划/进展/问题；research=研究计划/论文调研/资料分析/学术方案。若输入含明确日期、周几、时间点、出行路线、车站/机场/航班/高铁，一般应判为 daily。若输入同时有金额和消费/收入/报销，应判为 bookkeeping。若输入要求生成研究计划、文献调研、瓶颈分析或实验设计，应判为 research。若输入要求项目目标、计划、进展、问题、WBS 或里程碑，应判为 project。不要把有明确安排的句子判为 memo。',
        },
        {
          role: 'user',
          content: JSON.stringify({
            input,
            currentDate: currentDateKey(),
            timezone: appTimeZone,
            options: normalizeAgentOptions(options),
          }),
        },
      ],
    })
    return normalizeRouterResult(input, raw, siliconFlowConfig.model)
  } catch (error) {
    const routed = fallbackRouteIntent(input, 'rule-router-after-llm-error')
    routed.reasoning = `LLM Router 失败，已使用规则兜底：${String(error)}`
    return routed
  }
}

const normalizeTitle = (title, input, type, payload) => {
  const candidate = typeof title === 'string' ? compactTitle(title) : ''
  const fallback = makeTitle(input, type, payload.amount)
  if (!candidate || candidate.length < 2) return fallback
  if (/帮我|请|麻烦|生成一版|创建|记录一下|未命名|新记录/.test(candidate)) return fallback
  return candidate
}

const appendMissingTemplateSections = (blocks, templateBlocks, requiredHeadings) => {
  const hasHeading = (heading) => blocks.some((block) => block.type === 'heading' && block.text.includes(heading))
  const mergedBlocks = [...blocks]

  requiredHeadings.forEach((heading) => {
    if (hasHeading(heading)) return
    const startIndex = templateBlocks.findIndex((block) => block.type === 'heading' && block.text.includes(heading))
    if (startIndex === -1) return

    for (let index = startIndex; index < templateBlocks.length; index += 1) {
      const block = templateBlocks[index]
      if (index > startIndex && block.type === 'heading') break
      mergedBlocks.push(block)
    }
  })

  return mergedBlocks
}

const getTemplateSection = (templateBlocks, heading) => {
  const startIndex = templateBlocks.findIndex((block) => block.type === 'heading' && block.text.includes(heading))
  if (startIndex === -1) return []
  const endIndex = templateBlocks.findIndex((block, index) => index > startIndex && block.type === 'heading')
  return templateBlocks.slice(startIndex, endIndex === -1 ? templateBlocks.length : endIndex)
}

const getSectionContentRange = (blocks, heading) => {
  const startIndex = blocks.findIndex((block) => block.type === 'heading' && block.text.includes(heading))
  if (startIndex === -1) return { startIndex: -1, endIndex: -1, content: [] }
  const nextHeadingIndex = blocks.findIndex((block, index) => index > startIndex && block.type === 'heading')
  const endIndex = nextHeadingIndex === -1 ? blocks.length : nextHeadingIndex
  return { startIndex, endIndex, content: blocks.slice(startIndex + 1, endIndex) }
}

const isThinOrGenericSection = (blocks) => {
  const text = blocks.map((block) => block.text).join(' ')
  if (text.trim().length < 70) return true
  return /本计划先基于公开领域常识|围绕问题定义、技术路线|界定研究对象、边界条件|确认数据可得性、外部依赖/.test(text)
}

const enrichThinTemplateSections = (blocks, templateBlocks, requiredHeadings) => {
  let mergedBlocks = appendMissingTemplateSections(blocks, templateBlocks, requiredHeadings)

  requiredHeadings.forEach((heading) => {
    const { endIndex, content } = getSectionContentRange(mergedBlocks, heading)
    if (endIndex === -1 || !isThinOrGenericSection(content)) return
    const templateContent = getTemplateSection(templateBlocks, heading).slice(1)
    if (templateContent.length === 0) return
    mergedBlocks = [
      ...mergedBlocks.slice(0, endIndex),
      ...templateContent,
      ...mergedBlocks.slice(endIndex),
    ]
  })

  return mergedBlocks
}

const normalizeLlmIngest = (input, raw, researchContext) => {
  const fallback = mockIngest(input, siliconFlowConfig.model).entry
  const type = ['memo', 'project', 'research', 'daily', 'bookkeeping'].includes(raw?.type) ? raw.type : fallback.type
  const config = typeConfig[type]
  const now = new Date().toISOString()
  const basePayload = makePayload(input, type)
  const payload = raw?.payload && typeof raw.payload === 'object' ? { ...basePayload, ...raw.payload } : basePayload

  if ((type === 'project' || type === 'research') && payload.document) {
    const rawDocument = raw?.payload?.document && typeof raw.payload.document === 'object' ? raw.payload.document : undefined
    const modelBlocks = normalizeBlocks(rawDocument?.blocks)
    const markdownBlocks = markdownToDocumentBlocks(raw?.contentMd)
    const normalizedBlocks = modelBlocks.length ? modelBlocks : markdownBlocks
    const requiredHeadings =
      type === 'research'
        ? ['研究背景', '核心问题', '初步方案', '研究路径', '评估指标', '风险与待确认']
        : ['项目目标', '当前进展', '里程碑', '任务拆解', '风险与决策']
    const templateSourceBlocks = type === 'research'
      ? makeResearchTemplateBlocks(input, researchContext?.sources ?? [])
      : makeProjectTemplateBlocks(input)
    const hasAnyRequiredHeading = requiredHeadings.some((heading) =>
      normalizedBlocks.some((block) => block.type === 'heading' && block.text.includes(heading)),
    )
    const templateBlocks =
      normalizedBlocks.length >= 6 && hasAnyRequiredHeading
        ? enrichThinTemplateSections(normalizedBlocks, templateSourceBlocks, requiredHeadings)
        : templateSourceBlocks
    payload.document = {
      ...basePayload.document,
      ...rawDocument,
      path: rawDocument?.path ?? basePayload.document?.path,
      status: rawDocument?.status ?? basePayload.document?.status ?? 'draft',
      owner: rawDocument?.owner ?? '我',
      lastEditedAt: now,
      properties: normalizeProperties(rawDocument?.properties).length
        ? normalizeProperties(rawDocument?.properties)
        : basePayload.document?.properties ?? [],
      blocks: templateBlocks,
      changes: [
        { id: createId('change'), at: now, actor: 'agent', summary: '由硅基流动模型生成文档。' },
        ...(Array.isArray(rawDocument?.changes) ? rawDocument.changes : []),
      ],
    }
    if (type === 'research' && researchContext?.references?.length) {
      payload.references = researchContext.references
      payload.researchSources = researchContext.sources
      payload.researchQueryPlan = researchContext.queryPlan
    }
  }

  if (type === 'daily') {
    payload.schedule = normalizeSchedule(payload.schedule, input)
  }

  return {
    id: createId('entry'),
    type,
    title: normalizeTitle(raw?.title, input, type, payload),
    summary: typeof raw?.summary === 'string' && raw.summary ? raw.summary : makeSummary(type, payload),
    contentMd: typeof raw?.contentMd === 'string' ? raw.contentMd : undefined,
    tags: Array.isArray(raw?.tags) && raw.tags.length ? raw.tags.slice(0, 8).map(String) : makeTags(type, payload),
    occurredAt: now,
    createdAt: now,
    confidence: Number.isFinite(Number(raw?.confidence)) ? Math.min(1, Math.max(0, Number(raw.confidence))) : 0.86,
    payload,
    ui: { card: config.card, accent: config.accent, icon: config.icon },
  }
}

const getIngestRuntimeOptions = (type, options = {}) => {
  const enableThinkingOverride = normalizeAgentOptions(options).enableThinking

  if (type === 'project' || type === 'research') {
    const enableThinking = enableThinkingOverride ?? siliconFlowConfig.enableThinking
    return {
      maxTokens: Number(process.env.SILICONFLOW_HEAVY_MAX_TOKENS ?? 2800),
      thinkingBudget: enableThinking ? Number(process.env.SILICONFLOW_HEAVY_THINKING_BUDGET ?? 64) : 0,
      enableThinking,
    }
  }

  const enableThinking = enableThinkingOverride === true
  return {
    maxTokens: type === 'daily' ? 600 : 550,
    thinkingBudget: enableThinking ? Number(process.env.SILICONFLOW_LIGHT_THINKING_BUDGET ?? 32) : 0,
    enableThinking,
  }
}

const makeEntry = ({ input, type, title, summary, tags, payload, confidence = 0.88 }) => {
  const now = new Date().toISOString()
  const config = typeConfig[type]
  return {
    id: createId('entry'),
    type,
    title,
    summary,
    tags,
    occurredAt: now,
    createdAt: now,
    confidence,
    payload,
    ui: { card: config.card, accent: config.accent, icon: config.icon },
    contentMd: undefined,
  }
}

const makeEvidenceBackedResearchBlocks = (input, researchContext) => {
  const topic = researchContext?.queryPlan?.topic ?? getResearchTopic(input) ?? cleanIntentText(input)
  const sources = researchContext?.sources ?? []
  const sourceSummary = sources.slice(0, 8).map((source) => {
    const role = source.evaluation?.role ?? inferResearchSourceRole(source)
    const abstract = source.abstract ? source.abstract.slice(0, 260) : '摘要缺失，后续需要精读原文确认。'
    return makeDocumentBlock(
      'paragraph',
      `[${source.id}] ${source.title}${source.year ? `（${source.year}）` : ''}用于支撑“${role}”方向：${abstract} ${source.url}`,
    )
  })
  const sourceBlocks = sources.slice(0, 8).map((source) =>
    makeDocumentBlock(
      'todo',
      `${source.id} ${source.title}${source.year ? `（${source.year}）` : ''}：${source.evaluation?.rationale || source.abstract?.slice(0, 180) || '需要进一步精读原文。'} ${source.url}`,
      false,
    ),
  )
  const isIndustrialTemporalWorldModel = /工业|industrial|时序|时间序列|time series|世界模型|world model/i.test(`${input} ${topic}`)
  if (!isIndustrialTemporalWorldModel) {
    return [
      makeDocumentBlock('heading', `${topic}：研究目标与边界`),
      makeDocumentBlock('paragraph', `本计划先围绕“${topic}”建立可追溯研究文档：明确核心问题、整理已有文献线索、拆解关键瓶颈、形成候选方法、设计实验验证，并把所有需要继续确认的判断标注为待精读或待补充。`),
      makeDocumentBlock('heading', '已检索文献线索'),
      ...(sourceSummary.length ? sourceSummary : [makeDocumentBlock('paragraph', '当前没有足够可靠来源。请补充更具体的行业、数据类型、应用任务或关键词后继续调研。')]),
      makeDocumentBlock('heading', '文献调研优先级'),
      ...(sourceBlocks.length ? sourceBlocks : [makeDocumentBlock('todo', '补充英文关键词、代表性方法、数据集或评估指标后重新检索。', false)]),
      makeDocumentBlock('heading', '关键瓶颈假设'),
      makeDocumentBlock('paragraph', '数据瓶颈：确认数据来源、标注质量、样本偏差、长期可用性和隐私/合规限制，避免方案只停留在概念层。'),
      makeDocumentBlock('paragraph', '方法瓶颈：区分已有方法可以直接复用的部分、需要重新建模的部分，以及可能因数据规模、噪声或场景差异失效的假设。'),
      makeDocumentBlock('paragraph', '评估瓶颈：建立可复现实验、真实业务指标、消融实验和失败案例分析，否则难以判断方案是否真的优于 baseline。'),
      makeDocumentBlock('heading', '候选方法路线'),
      makeDocumentBlock('paragraph', '路线 A：先做文献矩阵与 baseline 复现，用最小实验闭环确认该方向是否具备继续投入价值。'),
      makeDocumentBlock('paragraph', '路线 B：围绕用户需求中的核心约束设计改进方法，优先处理最影响落地的数据、评估或工程瓶颈。'),
      makeDocumentBlock('paragraph', '路线 C：将研究结果整理成可迭代知识库，持续补充新论文、新实验和阶段性结论。'),
      makeDocumentBlock('heading', '实验与验证计划'),
      makeDocumentBlock('todo', '定义数据集、任务输入输出、训练/验证/测试划分和可复现实验脚本。', false),
      makeDocumentBlock('todo', '选择 baseline、评价指标、消融变量、鲁棒性测试和人工评审方式。', false),
      makeDocumentBlock('todo', '记录失败样例、边界条件和下一轮需要补充的证据。', false),
      makeDocumentBlock('heading', '持续补充方式'),
      makeDocumentBlock('paragraph', '后续可以继续要求智能助手“补充文献矩阵”“扩写方法路线”“删除不相关资料”“把实验计划改成三个月排期”，文档会基于现有内容和新检索资料持续改写。'),
    ]
  }

  return [
    makeDocumentBlock('heading', `${topic}：研究问题与边界`),
    makeDocumentBlock('paragraph', `本计划把“${topic}”拆成三个可验证问题：一是如何把多变量工业时序、设备状态、工况切换和控制动作组织为可预测的状态表示；二是如何让模型同时支持预测、异常解释、反事实推演和策略评估；三是如何在数据稀疏、噪声强、分布漂移明显的真实工业现场建立可信评估闭环。`),
    makeDocumentBlock('heading', '已检索文献线索'),
    ...(sourceSummary.length ? sourceSummary : [makeDocumentBlock('paragraph', '当前没有足够可靠来源。请补充更具体的行业、数据类型、应用任务或关键词后继续调研。')]),
    makeDocumentBlock('heading', '文献调研优先级'),
    ...(sourceBlocks.length ? sourceBlocks : [makeDocumentBlock('todo', '补充英文关键词后重新检索，例如 industrial time series world model、digital twin time series、latent dynamics control。', false)]),
    makeDocumentBlock('heading', '关键瓶颈假设'),
    makeDocumentBlock('paragraph', '数据瓶颈：工业现场数据通常存在采样频率不齐、工况标签缺失、故障样本稀少和传感器漂移，研究方案需要先定义统一时间轴、事件窗口、缺失值策略和训练/验证切分方式。'),
    makeDocumentBlock('paragraph', '建模瓶颈：通用时间序列预测模型能够提供表征与预测能力，但世界模型还需要显式处理动作、外部扰动、状态转移和长时滚动误差；数字孪生/控制类资料可用于补足动力学约束。'),
    makeDocumentBlock('paragraph', '评估瓶颈：仅用 MAE、RMSE 不足以证明“世界模型”有效，还需要滚动预测稳定性、异常提前量、反事实一致性、跨工况泛化和专家可解释性评审。'),
    makeDocumentBlock('heading', '候选方法路线'),
    makeDocumentBlock('paragraph', '路线 A：时序基础模型 + 工况条件化。先用多变量时序预训练模型学习传感器表示，再引入工况、设备、控制动作作为条件变量，适合数据量较大且任务以预测/异常检测为主的场景。'),
    makeDocumentBlock('paragraph', '路线 B：潜在状态空间/世界模型。把观测序列编码为潜在状态，学习状态转移、观测重建和动作影响，可服务于仿真、反事实推演和控制策略评估，但需要更严格的滚动误差约束。'),
    makeDocumentBlock('paragraph', '路线 C：数字孪生约束的混合模型。将机理约束、MPC/控制知识或设备拓扑作为先验，与数据驱动模型结合，适合安全边界明确、控制变量可观测的工业过程。'),
    makeDocumentBlock('heading', '实验设计草案'),
    makeDocumentBlock('todo', '数据：整理至少一个公开工业时序/故障诊断数据集和一组内部或模拟工况数据，建立 train/validation/test 以及跨工况外推测试。', false),
    makeDocumentBlock('todo', 'Baseline：选择传统时序模型、Transformer/基础模型、异常检测模型、数字孪生或状态空间模型作为分层对照。', false),
    makeDocumentBlock('todo', '指标：预测误差、异常检测 F1/提前量、滚动多步稳定性、跨工况泛化、反事实一致性、推理延迟和人工可解释性评分。', false),
    makeDocumentBlock('todo', '消融：去掉工况条件、动作变量、机理约束、长上下文模块和不确定性估计，分别观察对世界模型能力的影响。', false),
    makeDocumentBlock('heading', '阶段路线'),
    makeDocumentBlock('todo', '第 1 阶段：补齐 15-25 篇高相关论文/综述，形成文献矩阵，确认数据集、任务定义和失败标准。', false),
    makeDocumentBlock('todo', '第 2 阶段：完成最小实验闭环，先证明多步预测、异常提前量和跨工况泛化是否优于基线。', false),
    makeDocumentBlock('todo', '第 3 阶段：加入动作/控制变量和机理约束，验证反事实推演与策略评估能力。', false),
    makeDocumentBlock('heading', '持续补充方式'),
    makeDocumentBlock('paragraph', '后续与智能助手对话时，可以要求“补充文献矩阵”“扩写路线 B”“删除不相关资料”“把实验计划改成三个月排期”。Agent 会基于现有文档和新检索来源追加、改写或删除对应内容块。'),
  ]
}

const blocksPlainText = (blocks = []) =>
  blocks.map((block) => `${block.type ?? ''} ${block.text ?? ''}`).join('\n')

const hasMeaningfulDocument = (blocks, { minBlocks = 8, minChars = 600, requiredTerms = [], requireCitation = false } = {}) => {
  const text = blocksPlainText(blocks)
  if (blocks.length < minBlocks) return false
  if (text.length < minChars) return false
  if (requireCitation && !/\[R\d+\]|R\d+/.test(text)) return false
  const matchedTerms = requiredTerms.filter((term) => text.includes(term))
  return matchedTerms.length >= Math.min(requiredTerms.length, 3)
}

const makeProjectPlanningFallbackBlocks = (input) => {
  const topic = cleanIntentText(input) || '项目'
  if (/AI智能协同助理|iPhone|移动端|Expo|多端协同|Agent API/i.test(input)) {
    return [
      makeDocumentBlock('heading', '项目背景与目标'),
      makeDocumentBlock('paragraph', `${topic}。目标是把当前 Web 端已经验证的自然语言录入、文档系统、Agent API 和本地/远程数据能力，落到 iPhone 端形成可真机联调、可持续迭代的第一版移动体验。`),
      makeDocumentBlock('heading', '范围与非范围'),
      makeDocumentBlock('todo', '范围：Expo iPhone 端首页、智能助手浮窗、项目/研究文档浏览、日程/记账基础卡片、远程 Agent API 联调和失败回退提示。', false),
      makeDocumentBlock('todo', '范围：与 Web 端保持同一数据结构，至少保证 AiEntry、payload.document.blocks、trace、thinking 开关和远程 patch 能互通。', false),
      makeDocumentBlock('todo', '非范围：首版不做复杂离线冲突合并、App Store 正式上架、语音识别原生能力和完整日历写入权限。', false),
      makeDocumentBlock('heading', '关键假设'),
      makeDocumentBlock('todo', '开发机和 iPhone 处于同一局域网，iPhone 使用 LAN IP 访问 http://<电脑IP>:8787/api。', false),
      makeDocumentBlock('todo', '硅基流动 API Key 通过系统环境变量提供，移动端不直接持有模型密钥，只访问本地 Agent API。', false),
      makeDocumentBlock('todo', '当前阶段先用 local storage / mock 数据验证体验，后续再接 Supabase 做真实多端同步。', false),
      makeDocumentBlock('heading', '里程碑'),
      makeDocumentBlock('todo', 'M1 真机可访问：完成 mobile/.env 的 EXPO_PUBLIC_AGENT_API_BASE_URL 配置，Expo Go 扫码后能通过 health/ingest 接口创建记录。', false),
      makeDocumentBlock('todo', 'M2 文档闭环：iPhone 端能打开项目/研究文档，向智能助手输入“补充/改写/删除”后由服务端返回 patch 并刷新文档。', false),
      makeDocumentBlock('todo', 'M3 体验验收：补齐 loading、错误、空状态、thinking 开关文案、网络不可达提示和最近 trace 展示。', false),
      makeDocumentBlock('todo', 'M4 安装包准备：确定 Expo Go 调试、EAS development build、preview build 三条路径，并输出安装说明。', false),
      makeDocumentBlock('heading', 'WBS 任务拆解'),
      makeDocumentBlock('todo', '移动端 UI：统一卡片、文档页面、底部输入浮窗、thinking toggle、trace 面板和错误提示样式。负责人：移动端。', false),
      makeDocumentBlock('todo', 'Agent 联调：验证 /agent/ingest 和 /agent/document-patch 在 iPhone LAN 环境下的 CORS、超时、中文编码和失败回退。负责人：后端/Agent。', false),
      makeDocumentBlock('todo', '文档系统：把服务端 document.blocks 转成移动端 Markdown 预览，并保证回传 patch 时能转换回 blocks。负责人：前端。', false),
      makeDocumentBlock('todo', '同步机制：梳理本地变更队列、entry id、lastEditedAt、document.changes 与未来 Supabase upsert 的映射。负责人：全栈。', false),
      makeDocumentBlock('todo', '验证矩阵：覆盖 Wi-Fi 切换、电脑休眠、API 超时、Key 缺失、模型回退、重复提交和中文输入。负责人：测试。', false),
      makeDocumentBlock('heading', '依赖关系'),
      makeDocumentBlock('paragraph', 'iPhone 真机联调依赖 Agent API 服务持续运行、Windows 防火墙允许 8787 端口、Expo Metro 服务可访问、移动端 .env 指向电脑局域网 IP。文档质量依赖服务端研究/项目专用 Agent，而不是移动端本地 mock。'),
      makeDocumentBlock('heading', '风险矩阵'),
      makeDocumentBlock('todo', '高风险：iPhone 无法访问 127.0.0.1。处理：必须改成电脑 LAN IP，并在 README 中明确验证命令。', false),
      makeDocumentBlock('todo', '高风险：模型生成长文档超时。处理：默认关闭 thinking，服务端设置 fast timeout，并提供检索增强兜底草稿。', false),
      makeDocumentBlock('todo', '中风险：移动端 blocks/body 转换丢失属性。处理：保留 changes、status、path，后续补 properties 渲染和回传。', false),
      makeDocumentBlock('todo', '中风险：多端同时编辑冲突。处理：第一版采用 lastEditedAt + changes 记录，第二阶段引入 mutation queue 和版本号。', false),
      makeDocumentBlock('heading', '验收标准'),
      makeDocumentBlock('todo', 'iPhone 上输入“今天 15 点在公司开会”后，能创建日程记录并显示时间、地点和事项描述。', false),
      makeDocumentBlock('todo', 'iPhone 上输入“帮我生成一版工业时序世界模型研究计划”后，能由远程 Agent 返回研究文档或明确的检索增强兜底草稿。', false),
      makeDocumentBlock('todo', 'iPhone 项目/研究文档页输入“补充验收指标/删除过期阻塞”后，文档内容发生对应 patch，并记录 changes。', false),
      makeDocumentBlock('todo', '关闭 Agent API 或断网时，移动端不崩溃，给出远程不可用提示并保留本地草稿。', false),
      makeDocumentBlock('heading', '下一步行动'),
      makeDocumentBlock('todo', '确认电脑局域网 IP，更新 mobile/.env，并用 Expo Go 做一次真机 health + ingest 验证。', false),
      makeDocumentBlock('todo', '把移动端 README 中的部署流程、关闭/启动服务、安装包生成方式与当前端口配置对齐。', false),
    ]
  }
  return [
    makeDocumentBlock('heading', '项目背景与目标'),
    makeDocumentBlock('paragraph', `${topic}。当前项目规划模型未在限定时间内完成，因此先生成一版可继续细化的执行草稿，避免回退到空泛模板。`),
    makeDocumentBlock('heading', '范围与非范围'),
    makeDocumentBlock('todo', '范围：明确本次要交付的核心功能、目标平台、关键用户路径和验收边界。', false),
    makeDocumentBlock('todo', '非范围：标记暂不处理的高级能力、低优先级优化和依赖外部条件的功能，避免范围膨胀。', false),
    makeDocumentBlock('heading', '关键假设'),
    makeDocumentBlock('todo', '确认 API、数据同步、账号体系、iPhone 真机调试和发布证书等前置条件。', false),
    makeDocumentBlock('heading', '里程碑'),
    makeDocumentBlock('todo', 'M1：完成需求澄清、交互主路径和数据契约确认。', false),
    makeDocumentBlock('todo', 'M2：完成核心功能开发、远程 Agent 联调和异常回退。', false),
    makeDocumentBlock('todo', 'M3：完成真机验证、体验修复、性能检查和安装包准备。', false),
    makeDocumentBlock('heading', 'WBS 任务拆解'),
    makeDocumentBlock('todo', '产品/交互：梳理入口、状态、错误提示、空状态和持续对话流程。', false),
    makeDocumentBlock('todo', '前端：实现页面、文档编辑、智能助手浮窗、同步状态和本地缓存。', false),
    makeDocumentBlock('todo', '后端/Agent：实现意图识别、结构化输出、文档 patch、超时回退和日志 trace。', false),
    makeDocumentBlock('todo', '验证：覆盖 Web、iPhone 真机、接口失败、弱网、重复提交和数据一致性。', false),
    makeDocumentBlock('heading', '依赖关系'),
    makeDocumentBlock('paragraph', '真机联调依赖局域网可访问 Agent API；研究/项目文档质量依赖模型响应时间、检索质量和文档 patch 合并策略；安装包依赖 Expo/EAS 或 Xcode 签名链路。'),
    makeDocumentBlock('heading', '风险矩阵'),
    makeDocumentBlock('todo', '高风险：模型超时或输出不稳定。应增加请求级超时、质量校验和人工可编辑兜底。', false),
    makeDocumentBlock('todo', '中风险：多端同步冲突。应设计本地 mutation queue、版本号和最后编辑人。', false),
    makeDocumentBlock('todo', '中风险：iPhone 真机网络不可达。应提供 LAN IP 配置、健康检查和本地 mock fallback。', false),
    makeDocumentBlock('heading', '验收标准'),
    makeDocumentBlock('todo', '用户能用自然语言创建记录、生成/修改文档，并看到 trace 中的处理步骤。', false),
    makeDocumentBlock('todo', 'iPhone 端能连接同一 Agent API，并在失败时给出清晰回退状态。', false),
    makeDocumentBlock('todo', '项目/研究文档保存后默认展示渲染效果，用户可手动编辑 Markdown。', false),
    makeDocumentBlock('heading', '下一步行动'),
    makeDocumentBlock('todo', '补齐本项目的负责人、截止日期、当前阻塞和具体版本目标。', false),
  ]
}

const normalizeDedicatedDocumentBlocks = (raw, fallbackBlocks, minimumBlocks = 10) => {
  const document = raw?.payload?.document && typeof raw.payload.document === 'object' ? raw.payload.document : undefined
  const blocks = normalizeBlocks(document?.blocks)
  const markdownBlocks = markdownToDocumentBlocks(raw?.contentMd)
  const selected = blocks.length ? blocks : markdownBlocks
  return selected.length >= minimumBlocks ? selected : fallbackBlocks
}

const siliconFlowResearchIngest = async (input, options = {}) => {
  const runtimeOptions = getIngestRuntimeOptions('research', options)
  const researchContext = await buildResearchContext(input, options)
  const startedAt = Date.now()
  let raw
  let modelError
  let qualityFallbackReason = ''
  const researchWriterMaxTokens = runtimeOptions.enableThinking
    ? Number(process.env.SILICONFLOW_RESEARCH_MAX_TOKENS ?? 2800)
    : Number(process.env.SILICONFLOW_FAST_RESEARCH_MAX_TOKENS ?? 1400)
  const researchWriterTimeoutMs = runtimeOptions.enableThinking
    ? Number(process.env.SILICONFLOW_RESEARCH_TIMEOUT_MS ?? 45000)
    : Number(process.env.SILICONFLOW_FAST_RESEARCH_TIMEOUT_MS ?? 12000)
  try {
    raw = await chatWithSiliconFlow({
      schemaName: 'ai_copilot_research_writer',
      schema: ingestSchema,
      maxTokens: researchWriterMaxTokens,
      thinkingBudget: runtimeOptions.enableThinking ? Number(process.env.SILICONFLOW_HEAVY_THINKING_BUDGET ?? 64) : 0,
      enableThinking: runtimeOptions.enableThinking,
      timeoutMs: researchWriterTimeoutMs,
      messages: [
        {
          role: 'system',
          content: runtimeOptions.enableThinking
            ? '你是研究方案写作 Agent。只输出严格 JSON，不输出推理过程。你必须基于“已评估来源”写研究计划，不能使用未给出的论文或 URL。输出 payload.document.blocks，章节不要模板化堆标题，而要写具体内容。必须包含：研究背景与问题定义、文献调研、关键瓶颈、可能的方法思路、实验与评估计划、阶段路线、风险与待确认。每个重要判断后用 [R1] 这样的来源编号标注。若来源不足，明确写出证据缺口，不要编造。'
            : '你是研究方案写作 Agent。只输出严格 JSON，不输出推理过程。你必须基于“已评估来源”写紧凑研究计划，不能使用未给出的论文或 URL。payload.document.blocks 控制在 16-24 个，少写标题，多写可直接进入文档的段落。必须覆盖文献调研、瓶颈、3 条方法路线、实验评估和下一步，每个重要判断后用 [R1] 这样的来源编号标注。',
        },
        {
          role: 'user',
          content: JSON.stringify({
            input,
            currentDate: currentDateKey(),
            queryPlan: researchContext.queryPlan,
            evaluatedSources: researchContext.sources.map((source) => ({
              id: source.id,
              title: source.title,
              year: source.year,
              authors: source.authors,
              venue: source.venue,
              url: source.url,
              abstract: source.abstract ? source.abstract.slice(0, 1000) : '',
              evaluation: source.evaluation,
            })),
            coverageGaps: researchContext.evaluation.coverageGaps,
            requiredOutput: runtimeOptions.enableThinking
              ? '生成 24-42 个 document.blocks。文献调研至少覆盖 4 个来源；方法思路至少 3 条路线；实验计划必须包含数据、baseline、指标、消融、鲁棒性与验收标准。'
              : '生成 16-26 个 document.blocks，优先写实质段落而不是堆标题。文献调研至少覆盖 4 个来源；方法路线至少 3 条；实验计划必须包含数据、baseline、指标和消融。',
          }),
        },
      ],
    })
  } catch (error) {
    modelError = error
    raw = {}
  }
  const elapsedMs = Date.now() - startedAt
  const now = new Date().toISOString()
  const fallbackBlocks = makeEvidenceBackedResearchBlocks(input, researchContext)
  const candidateBlocks = normalizeDedicatedDocumentBlocks(raw, fallbackBlocks, 12)
  const blocks = hasMeaningfulDocument(candidateBlocks, {
    minBlocks: 12,
    minChars: 1200,
    requireCitation: researchContext.sources.length > 0,
    requiredTerms: ['文献', '瓶颈', '方法', '实验', '评估', '风险'],
  })
    ? candidateBlocks
    : fallbackBlocks
  if (blocks === fallbackBlocks && !modelError) {
    qualityFallbackReason = '模型输出未通过研究文档质量闸门，已改用证据增强草稿。'
  }
  const rawDocument = raw?.payload?.document && typeof raw.payload.document === 'object' ? raw.payload.document : undefined
  const payload = {
    sourceType: 'retrieval',
    keyPoints: ['文献调研', '瓶颈分析', '方法路线', '实验计划'],
    references: researchContext.references,
    researchSources: researchContext.sources,
    researchQueryPlan: researchContext.queryPlan,
    researchEvaluation: researchContext.evaluation,
    document: {
      path: rawDocument?.path ?? `/Research/未归档/${makeTitle(input, 'research')}.md`,
      status: rawDocument?.status ?? 'draft',
      owner: rawDocument?.owner ?? '我',
      lastEditedAt: now,
      properties: normalizeProperties(rawDocument?.properties).length
        ? normalizeProperties(rawDocument.properties)
        : [
            { label: '研究主题', value: researchContext.queryPlan.topic },
            { label: '资料来源', value: `${researchContext.sources.length} 个已评估来源` },
            { label: '证据缺口', value: researchContext.evaluation.coverageGaps.slice(0, 2).join('；') || '待精读确认' },
          ],
      blocks,
      changes: [{
        id: createId('change'),
        at: now,
        actor: 'agent',
        summary: modelError
          ? '模型写作失败，保留已评估来源草稿。'
          : qualityFallbackReason || '基于真实检索资料生成研究计划。',
      }],
    },
  }
  const entry = makeEntry({
    input,
    type: 'research',
    title: normalizeTitle(raw?.title, input, 'research', payload),
    summary: typeof raw?.summary === 'string' && raw.summary ? raw.summary : `已基于 ${researchContext.sources.length} 个来源生成研究计划。`,
    tags: Array.isArray(raw?.tags) && raw.tags.length ? raw.tags.slice(0, 8).map(String) : ['研究', '文献调研', '方案设计'],
    payload,
    confidence: modelError || qualityFallbackReason ? 0.76 : 0.9,
  })
  return {
    entry,
    trace: buildTrace({
      input,
      intent: typeConfig.research.intent,
      model: siliconFlowConfig.model,
      confidence: entry.confidence,
      outputPreview: entry.summary,
      steps: [
        { label: '检索规划', detail: `生成 ${researchContext.queryPlan.searchQueries.length} 组关键词`, status: 'done' },
        { label: '真实资料检索', detail: `候选 ${researchContext.candidateSources.length} 个，评估通过 ${researchContext.sources.length} 个`, status: 'done' },
        {
          label: modelError || qualityFallbackReason ? '研究写作回退' : '研究写作',
          detail: modelError
            ? `写作模型失败：${String(modelError)}`
            : qualityFallbackReason || `生成研究文档，用时 ${elapsedMs}ms`,
          status: 'done',
        },
        { label: '服务端校验', detail: '保留来源、评估结果、文档 blocks 和变更记录', status: 'done' },
      ],
    }),
  }
}

const siliconFlowProjectIngest = async (input, options = {}) => {
  const runtimeOptions = getIngestRuntimeOptions('project', options)
  const startedAt = Date.now()
  let raw
  let modelError
  let qualityFallbackReason = ''
  const projectWriterMaxTokens = runtimeOptions.enableThinking
    ? Number(process.env.SILICONFLOW_PROJECT_MAX_TOKENS ?? 2200)
    : Number(process.env.SILICONFLOW_FAST_PROJECT_MAX_TOKENS ?? 900)
  const projectWriterTimeoutMs = runtimeOptions.enableThinking
    ? Number(process.env.SILICONFLOW_PROJECT_TIMEOUT_MS ?? 35000)
    : Number(process.env.SILICONFLOW_FAST_PROJECT_TIMEOUT_MS ?? 8000)
  try {
    raw = await chatWithSiliconFlow({
      schemaName: 'ai_copilot_project_planner',
      schema: ingestSchema,
      maxTokens: projectWriterMaxTokens,
      thinkingBudget: runtimeOptions.enableThinking ? Number(process.env.SILICONFLOW_HEAVY_THINKING_BUDGET ?? 64) : 0,
      enableThinking: runtimeOptions.enableThinking,
      timeoutMs: projectWriterTimeoutMs,
      messages: [
        {
          role: 'system',
          content: runtimeOptions.enableThinking
            ? '你是项目规划 Agent。只输出严格 JSON。根据用户输入生成可执行项目文档，不要泛泛套模板。payload.document.blocks 必须包含：项目背景/目标、范围与非范围、关键假设、里程碑、WBS任务拆解、依赖关系、风险矩阵、验收标准、下一步行动。任务要具体到动作、产物、负责人占位、时间窗口或依赖。如果用户主题是 AI智能协同助理/iPhone/多端协同，请围绕本产品真实开发工作展开：移动端联调、Agent API、文档系统、同步机制、错误回退、验收测试。'
            : '你是项目规划 Agent。只输出严格 JSON。生成紧凑但可执行的项目文档，payload.document.blocks 控制在 10-16 个，必须覆盖目标、范围、里程碑、WBS、风险、验收和下一步。不要写空泛模板。如果主题是 AI智能协同助理/iPhone/多端协同，请围绕移动端联调、Agent API、文档系统、同步机制、错误回退、验收测试展开。',
        },
        {
          role: 'user',
          content: JSON.stringify({
            input,
            currentDate: currentDateKey(),
            timezone: appTimeZone,
            productContext:
              '当前项目是一款 AI智能协同助理，包含 Web/PC 端、Expo iPhone 端、Node Agent API、硅基流动大模型接入、项目/研究文档系统、记账和日程模块。',
          }),
        },
      ],
    })
  } catch (error) {
    modelError = error
    raw = {}
  }
  const elapsedMs = Date.now() - startedAt
  const fallbackPayload = makePayload(input, 'project')
  const fallbackBlocks = makeProjectPlanningFallbackBlocks(input)
  const candidateBlocks = normalizeDedicatedDocumentBlocks(raw, fallbackBlocks, 10)
  const blocks = hasMeaningfulDocument(candidateBlocks, {
    minBlocks: 10,
    minChars: 900,
    requiredTerms: ['里程碑', 'WBS', '风险', '验收', '依赖', '下一步'],
  })
    ? candidateBlocks
    : fallbackBlocks
  if (blocks === fallbackBlocks && !modelError) {
    qualityFallbackReason = '模型输出未通过项目文档质量闸门，已改用可执行规划草稿。'
  }
  const rawDocument = raw?.payload?.document && typeof raw.payload.document === 'object' ? raw.payload.document : undefined
  const now = new Date().toISOString()
  const payload = {
    ...fallbackPayload,
    ...(raw?.payload && typeof raw.payload === 'object' ? raw.payload : {}),
    document: {
      ...fallbackPayload.document,
      ...rawDocument,
      path: rawDocument?.path ?? fallbackPayload.document.path,
      status: rawDocument?.status ?? fallbackPayload.document.status,
      owner: rawDocument?.owner ?? '我',
      lastEditedAt: now,
      properties: normalizeProperties(rawDocument?.properties).length ? normalizeProperties(rawDocument.properties) : fallbackPayload.document.properties,
      blocks,
      changes: [{
        id: createId('change'),
        at: now,
        actor: 'agent',
        summary: modelError
          ? '项目规划模型超时，生成可继续细化的执行草稿。'
          : qualityFallbackReason || '由项目规划 Agent 生成项目文档。',
      }],
    },
  }
  const entry = makeEntry({
    input,
    type: 'project',
    title: normalizeTitle(raw?.title, input, 'project', payload),
    summary: typeof raw?.summary === 'string' && raw.summary ? raw.summary : modelError ? '项目规划模型超时，已生成可继续细化的执行草稿。' : '已生成项目目标、WBS、里程碑、风险和验收标准。',
    tags: Array.isArray(raw?.tags) && raw.tags.length ? raw.tags.slice(0, 8).map(String) : ['项目', '实施计划', 'WBS'],
    payload,
    confidence: modelError || qualityFallbackReason ? 0.76 : 0.89,
  })
  return {
    entry,
    trace: buildTrace({
      input,
      intent: typeConfig.project.intent,
      model: siliconFlowConfig.model,
      confidence: entry.confidence,
      outputPreview: entry.summary,
      steps: [
        {
          label: modelError || qualityFallbackReason ? '项目规划回退' : '项目规划',
          detail: modelError
            ? `项目规划模型失败：${String(modelError)}`
            : qualityFallbackReason || `生成项目文档，用时 ${elapsedMs}ms`,
          status: 'done',
        },
        { label: '服务端校验', detail: '校验文档 blocks、属性、变更记录', status: 'done' },
      ],
    }),
  }
}

const addRouterStep = (result, route) => ({
  ...result,
  trace: {
    ...result.trace,
    confidence: Math.min(result.trace?.confidence ?? route.confidence, route.confidence),
    steps: [
      {
        label: route.corrected
          ? 'LLM Router + 规则纠偏'
          : route.model === 'rule-router-v1' || route.model === 'rule-router-after-llm-error'
            ? '规则路由兜底'
            : 'LLM Router',
        detail: `${route.intent}，置信度 ${route.confidence.toFixed(2)}。${route.reasoning}`,
        status: 'done',
      },
      ...(result.trace?.steps ?? []),
    ],
  },
})

const siliconFlowIngest = async (input, options = {}) => {
  const route = await routeIntent(input, options)
  const expectedType = route.type
  if (expectedType === 'research') return addRouterStep(await siliconFlowResearchIngest(input, options), route)
  if (expectedType === 'project') return addRouterStep(await siliconFlowProjectIngest(input, options), route)

  const runtimeOptions = getIngestRuntimeOptions(expectedType, options)
  const startedAt = Date.now()
  let raw = {}
  try {
    raw = await chatWithSiliconFlow({
      schemaName: 'ai_copilot_ingest',
      schema: ingestSchema,
      ...runtimeOptions,
      timeoutMs: siliconFlowConfig.requestTimeoutMs,
      messages: [
        {
          role: 'system',
          content:
            '你是 AI 智能协同助理的业务结构化 Agent。只输出严格 JSON，不要输出 Markdown，也不要输出推理过程。上游 Router 已经决定目标模块，你必须遵守 route.type，不要自行改业务类型。标题必须先总结用户意图，短而具体，禁止照抄整句。daily 必须在 payload.schedule 中提取 date、time、title、description、location；bookkeeping 必须提取 amount、direction、category；memo 必须生成摘要和标签。',
        },
        {
          role: 'user',
          content: JSON.stringify({
            currentDate: currentDateKey(),
            timezone: appTimeZone,
            input,
            route,
            instruction: `请按 route.type=${expectedType} 处理输入并返回结构化 JSON。`,
          }),
        },
      ],
    })
  } catch (error) {
    if (!fallbackToMock) throw error
    raw = {}
  }
  const elapsedMs = Date.now() - startedAt

  const entry = normalizeLlmIngest(input, { ...raw, type: expectedType }, undefined)
  const config = typeConfig[entry.type]
  const modelStep = {
    label: Object.keys(raw).length ? '业务结构化' : '业务结构化回退',
    detail: Object.keys(raw).length
      ? `${siliconFlowConfig.model} 返回 ${expectedType} 结构化 JSON，用时 ${elapsedMs}ms，thinking=${String(runtimeOptions.enableThinking)}，budget=${runtimeOptions.thinkingBudget}`
      : `业务结构化模型失败或超时，已按 Router 类型 ${expectedType} 使用服务端兜底结构。`,
    status: 'done',
  }

  return addRouterStep({
    entry,
    trace: buildTrace({
      input,
      intent: config.intent,
      model: siliconFlowConfig.model,
      confidence: entry.confidence,
      outputPreview: entry.summary,
      steps: [
        modelStep,
        { label: '服务端校验', detail: '补齐 ID、UI 契约、文档变更记录', status: 'done' },
      ],
    }),
  }, route)
}

const findFallbackDeleteBlockIds = (entry, instruction) => {
  if (!/删除|移除|删掉|去掉|清理/.test(instruction)) return []
  const documentBlocks = entry.payload?.document?.blocks ?? []
  const keywords = cleanIntentText(instruction)
    .replace(/删除|移除|删掉|去掉|清理|文档|章节|段落|内容|这个|这条|这些|里面|中的|里|请|帮我/g, ' ')
    .split(/\s+|，|。|、|,|；|;|：|:/)
    .map((keyword) => keyword.trim())
    .filter((keyword) => keyword.length >= 2)
  if (keywords.length === 0) return []

  return documentBlocks
    .filter((block) => keywords.some((keyword) => String(block.text ?? '').includes(keyword)))
    .slice(0, 8)
    .map((block) => block.id)
}

const siliconFlowPatchDocument = async (entry, instruction, options = {}) => {
  const enableThinkingOverride = normalizeAgentOptions(options).enableThinking
  const enableThinking = enableThinkingOverride ?? (process.env.SILICONFLOW_PATCH_ENABLE_THINKING === 'true')
  const researchContext =
    entry.type === 'research'
      ? await buildResearchContext(`${entry.title}\n${entry.summary}\n${instruction}`, options)
      : undefined
  const startedAt = Date.now()
  let raw
  let modelError
  try {
    raw = await chatWithSiliconFlow({
      schemaName: 'ai_copilot_document_patch',
      schema: patchSchema,
      maxTokens: entry.type === 'research'
        ? enableThinking
          ? Number(process.env.SILICONFLOW_RESEARCH_PATCH_MAX_TOKENS ?? 1800)
          : Number(process.env.SILICONFLOW_FAST_RESEARCH_PATCH_MAX_TOKENS ?? 1100)
        : enableThinking
          ? Number(process.env.SILICONFLOW_PATCH_MAX_TOKENS ?? 900)
          : Number(process.env.SILICONFLOW_FAST_PATCH_MAX_TOKENS ?? 700),
      thinkingBudget: enableThinking ? Number(process.env.SILICONFLOW_PATCH_THINKING_BUDGET ?? 32) : 0,
      enableThinking,
      timeoutMs: entry.type === 'research'
        ? enableThinking
          ? Number(process.env.SILICONFLOW_RESEARCH_PATCH_TIMEOUT_MS ?? 30000)
          : Number(process.env.SILICONFLOW_FAST_RESEARCH_PATCH_TIMEOUT_MS ?? 12000)
        : enableThinking
          ? siliconFlowConfig.requestTimeoutMs
          : Number(process.env.SILICONFLOW_FAST_PATCH_TIMEOUT_MS ?? 8000),
      messages: [
        {
          role: 'system',
          content:
            '你是文档编辑 Agent。根据用户指令为项目/研究页面生成 JSON patch，不要展开思考。支持 appendBlocks、updateBlocks、deleteBlockIds、updateProperties。补充/扩写/生成方案时必须给出可直接写入文档的内容块；改写时返回 updateBlocks；删除必须只返回明确匹配的 block id。研究文档 patch 必须基于现有文档和“新检索资料”持续丰富内容，可补充文献调研、瓶颈分析、方法路线、实验计划、风险评估；只能引用检索资料中给出的来源编号，不要编造引用。',
        },
        {
          role: 'user',
          content: JSON.stringify({
            instruction,
            retrievedSources: researchContext?.promptContext,
            researchQueryPlan: researchContext?.queryPlan,
            entry: {
              id: entry.id,
              type: entry.type,
              title: entry.title,
              summary: entry.summary,
              payload: entry.payload,
            },
          }),
        },
      ],
    })
  } catch (error) {
    modelError = error
    const fallbackDeleteBlockIds = findFallbackDeleteBlockIds(entry, instruction)
    if (fallbackDeleteBlockIds.length) {
      raw = {
        summary: '文档已按关键词删除匹配内容。',
        changeSummary: `模型生成 patch 超时，已按关键词删除 ${fallbackDeleteBlockIds.length} 个内容块：${instruction}`,
        appendBlocks: [],
        updateBlocks: [],
        deleteBlockIds: fallbackDeleteBlockIds,
        updateProperties: [{ label: '最近清理', value: instruction.slice(0, 40) }],
      }
    } else if (entry.type === 'research' && researchContext?.sources?.length) {
      raw = {
        summary: '研究文档已补充检索资料，等待进一步精读。',
        changeSummary: `模型生成 patch 超时，已追加与“${instruction}”相关的真实资料清单。`,
        appendBlocks: [
          { type: 'heading', text: `补充调研：${instruction}` },
          ...researchContext.sources.slice(0, 6).map((source) => ({
            type: 'todo',
            text: `${source.id} ${source.title}${source.year ? `（${source.year}）` : ''}：${source.evaluation?.rationale || source.abstract?.slice(0, 220) || '摘要缺失，需后续精读原文。'} ${source.url}`,
            checked: false,
          })),
        ],
        updateBlocks: [],
        deleteBlockIds: [],
        updateProperties: [
          { label: '最近检索', value: researchContext.queryPlan.searchQueries.slice(0, 3).join(' / ') },
        ],
      }
    } else if (entry.type === 'project') {
      raw = {
        summary: '项目文档已补充可执行计划草稿。',
        changeSummary: `模型生成 patch 超时，已追加项目规划草稿：${instruction}`,
        appendBlocks: [
          { type: 'heading', text: `项目补充：${instruction}` },
          { type: 'paragraph', text: '本次补充先按项目执行视角落到可验收条目，后续可继续要求 Agent 改写、拆分负责人或删除过期内容。' },
          { type: 'todo', text: '明确本次变更对应的交付物、负责人占位、截止时间和依赖条件。', checked: false },
          { type: 'todo', text: '补充验收标准：功能可用、数据一致、异常可回退、真机/桌面端均通过验证。', checked: false },
          { type: 'todo', text: '补充风险项：模型超时、网络不可达、文档 patch 冲突、移动端环境配置不一致。', checked: false },
        ],
        updateBlocks: [],
        deleteBlockIds: [],
        updateProperties: [{ label: '最近更新', value: instruction.slice(0, 40) }],
      }
    } else {
      throw error
    }
  }
  const elapsedMs = Date.now() - startedAt

  const now = new Date().toISOString()
  const document = entry.payload?.document ?? {
    path: `/${entry.type === 'research' ? 'Research' : 'Projects'}/${entry.title}.md`,
    status: 'active',
    owner: '我',
    properties: [],
    blocks: [],
    changes: [],
  }
  let appendBlocks = normalizeBlocks(raw.appendBlocks)
  const updateBlocks = Array.isArray(raw.updateBlocks) ? raw.updateBlocks : []
  const deleteBlockIds = Array.isArray(raw.deleteBlockIds) ? raw.deleteBlockIds.map(String) : []
  const updateProperties = normalizeProperties(raw.updateProperties)
  const currentBlocks = document.blocks ?? []
  if (
    appendBlocks.length === 0 &&
    updateBlocks.length === 0 &&
    deleteBlockIds.length === 0 &&
    /补充|追加|增加|完善|扩写|计划|指标|风险|问题|验收/.test(instruction)
  ) {
    appendBlocks = [
      makeDocumentBlock('heading', 'AI 补充'),
      makeDocumentBlock('paragraph', instruction),
    ]
  }
  const mergedBlocks = [
    ...currentBlocks
      .filter((block) => !deleteBlockIds.includes(block.id))
      .map((block) => {
        const update = updateBlocks.find((item) => item?.id === block.id)
        return update
          ? {
              ...block,
              text: typeof update.text === 'string' ? update.text : block.text,
              checked: typeof update.checked === 'boolean' ? update.checked : block.checked,
            }
          : block
      }),
    ...appendBlocks,
  ]
  const mergedProperties = [
    ...updateProperties,
    ...(document.properties ?? []).filter(
      (property) => !updateProperties.some((updated) => updated.label === property.label),
    ),
  ]

  const updatedEntry = {
    ...entry,
    summary: typeof raw.summary === 'string' && raw.summary ? raw.summary : entry.summary,
    payload: {
      ...entry.payload,
      references:
        researchContext?.references?.length
          ? Array.from(new Set([...(entry.payload?.references ?? []), ...researchContext.references])).slice(0, 30)
          : entry.payload?.references,
      researchSources:
        researchContext?.sources?.length
          ? rankAndDedupeSources(
              [...(entry.payload?.researchSources ?? []), ...researchContext.sources],
              30,
              buildRelevanceTerms([entry.title, instruction, ...(researchContext.queryPlan?.searchQueries ?? [])]),
              buildResearchConstraints(`${entry.title}\n${instruction}`, researchContext.queryPlan?.searchQueries ?? []),
            )
          : entry.payload?.researchSources,
      researchQueryPlan: researchContext?.queryPlan ?? entry.payload?.researchQueryPlan,
      document: {
        ...document,
        lastEditedAt: now,
        properties: mergedProperties,
        blocks: mergedBlocks,
        changes: [
          {
            id: createId('change'),
            at: now,
            actor: 'agent',
            summary: typeof raw.changeSummary === 'string'
              ? raw.changeSummary
              : modelError
                ? `AI 检索补充：${instruction}`
                : `AI 修改：${instruction}`,
          },
          ...(document.changes ?? []),
        ],
      },
    },
  }

  return {
    entry: updatedEntry,
    trace: buildTrace({
      input: instruction,
      intent: `${entry.type}.document.patch`,
      model: siliconFlowConfig.model,
      confidence: 0.88,
      outputPreview: `已更新 ${updatedEntry.payload.document.path}：新增 ${appendBlocks.length}，修改 ${updateBlocks.length}，删除 ${deleteBlockIds.length}。`,
      steps: [
        ...(researchContext
          ? [{
              label: '真实资料检索',
              detail: `补充检索 ${researchContext.queryPlan.searchQueries.length} 组关键词，保留 ${researchContext.sources.length} 个候选来源`,
              status: 'done',
            }]
          : []),
        {
          label: modelError ? '模型生成回退' : '硅基流动调用',
          detail: modelError ? `模型 patch 失败，已追加检索资料：${String(modelError)}` : `生成文档 patch JSON，用时 ${elapsedMs}ms`,
          status: 'done',
        },
        { label: '服务端合并', detail: '应用新增、修改、删除 blocks，合并 properties', status: 'done' },
      ],
    }),
  }
}

const ingest = async (input, options = {}) => {
  if (agentProvider !== 'siliconflow') return mockIngest(input)

  try {
    return await siliconFlowIngest(input, options)
  } catch (error) {
    if (!fallbackToMock) throw error
    const result = mockIngest(input, 'node-agent-api-mock-v1')
    result.trace.steps.unshift({
      label: '模型回退',
      detail: `硅基流动调用失败，已回退 mock：${String(error)}`,
      status: 'done',
    })
    return result
  }
}

const patchDocument = async (entry, instruction, options = {}) => {
  if (agentProvider !== 'siliconflow') return mockPatchDocument(entry, instruction)

  try {
    return await siliconFlowPatchDocument(entry, instruction, options)
  } catch (error) {
    if (!fallbackToMock) throw error
    const result = mockPatchDocument(entry, instruction, 'node-agent-api-mock-v1')
    result.trace.steps.unshift({
      label: '模型回退',
      detail: `硅基流动调用失败，已回退 mock：${String(error)}`,
      status: 'done',
    })
    return result
  }
}

const server = createServer(async (request, response) => {
  if (request.method === 'OPTIONS') {
    sendJson(response, 204, {})
    return
  }

  const url = new URL(request.url ?? '/', `http://${request.headers.host}`)

  try {
    if (request.method === 'GET' && url.pathname === '/api/health') {
      sendJson(response, 200, {
        ok: true,
        service: 'agent-api',
        provider: agentProvider,
        model: agentProvider === 'siliconflow' ? siliconFlowConfig.model : 'node-agent-api-mock-v1',
        fallbackToMock,
        proxyMode: proxyRuntime.mode,
        proxy: proxyRuntime.proxy ? 'configured' : 'none',
      })
      return
    }

    if (request.method === 'POST' && url.pathname === '/api/agent/ingest') {
      const body = await readBody(request)
      if (!body.input || typeof body.input !== 'string') {
        sendJson(response, 400, { error: 'input is required' })
        return
      }

      sendJson(response, 200, await ingest(body.input, body.options))
      return
    }

    if (request.method === 'POST' && url.pathname === '/api/agent/route') {
      const body = await readBody(request)
      if (!body.input || typeof body.input !== 'string') {
        sendJson(response, 400, { error: 'input is required' })
        return
      }

      sendJson(response, 200, { route: await routeIntent(body.input, body.options) })
      return
    }

    if (request.method === 'POST' && url.pathname === '/api/agent/document-patch') {
      const body = await readBody(request)
      if (!body.entry || !body.instruction || typeof body.instruction !== 'string') {
        sendJson(response, 400, { error: 'entry and instruction are required' })
        return
      }

      sendJson(response, 200, await patchDocument(body.entry, body.instruction, body.options))
      return
    }

    sendJson(response, 404, { error: 'not found' })
  } catch (error) {
    sendJson(response, 500, { error: String(error) })
  }
})

server.listen(port, host, () => {
  console.log(`Agent API listening on http://${host}:${port}`)
})

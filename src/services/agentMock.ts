import type { Accent, AgentResult, AgentTrace, AiEntry, DocumentBlock, EntryPayload, EntryType } from '../types'

const typeConfig: Record<EntryType, { intent: string; accent: Accent; icon: string; card: string }> = {
  memo: {
    intent: 'memo.capture',
    accent: 'amber',
    icon: 'lightbulb',
    card: 'memo_spark',
  },
  project: {
    intent: 'project.create_plan',
    accent: 'iris',
    icon: 'kanban',
    card: 'project_board',
  },
  research: {
    intent: 'research.extract_note',
    accent: 'coral',
    icon: 'book',
    card: 'research_note',
  },
  daily: {
    intent: 'daily.create_schedule',
    accent: 'green',
    icon: 'calendar',
    card: 'daily_timeline',
  },
  bookkeeping: {
    intent: 'bookkeeping.create_transaction',
    accent: 'teal',
    icon: 'wallet',
    card: 'expense_compact',
  },
}

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms))

const createId = (prefix: string) => {
  if ('crypto' in window && 'randomUUID' in window.crypto) {
    return `${prefix}-${window.crypto.randomUUID()}`
  }

  return `${prefix}-${Date.now()}-${Math.round(Math.random() * 1000)}`
}

const makeDocumentBlock = (type: DocumentBlock['type'], text: string, checked?: boolean): DocumentBlock => ({
  id: createId('block'),
  type,
  text,
  checked,
})

const detectType = (input: string): EntryType => {
  const text = input.toLowerCase()
  const hasAmount = /(\d+(\.\d+)?)/.test(text) || /[一二三四五六七八九十百]+/.test(text)
  const hasScheduleTime = /今天|明天|后天|大后天|这周|本周|下周|周[一二三四五六日天]|星期[一二三四五六日天]|礼拜[一二三四五六日天]|上午|中午|下午|晚上|晚间|早上|今晚|明早|[0-2]?\d[:：点时]([0-5]\d)?|(\d{1,2})[月/-](\d{1,2})[日号]?/.test(text)
  const hasTravelEvent = /出发|到达|抵达|去|前往|赶|坐|乘|从.+到|从.+去|机场|车站|火车站|高铁站|南站|北站|东站|西站|站|航班|高铁|动车|火车|列车|机票|车票/.test(text)

  if ((hasAmount && /花|消费|支出|收入|买|打车|付款|报销|转账/.test(text)) || /记账|账单/.test(text)) {
    return 'bookkeeping'
  }

  if (/研究|资料|总结|论文|观点|提炼|调研|引用|长文本/.test(text)) {
    return 'research'
  }

  if (/项目|任务|里程碑|计划|看板|拆成|推进|上线|排期/.test(text)) {
    return 'project'
  }

  if (/提醒|日程|待办|打卡|会议|开会|习惯|预约|面试|拜访|见面|复诊|考试|出差/.test(text) || hasScheduleTime || hasTravelEvent) {
    return 'daily'
  }

  return 'memo'
}

const parseAmount = (input: string) => {
  const numeric = input.match(/(\d+(?:\.\d+)?)/)
  if (numeric) {
    return Number(numeric[1])
  }

  const normalized = input
    .replace(/两/g, '二')
    .replace(/零/g, '〇')

  const digitMap: Record<string, number> = {
    '〇': 0,
    一: 1,
    二: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
  }

  const tenMatch = normalized.match(/([一二三四五六七八九])?十([一二三四五六七八九])?/)
  if (tenMatch) {
    return (digitMap[tenMatch[1] ?? '一'] ?? 1) * 10 + (digitMap[tenMatch[2] ?? '〇'] ?? 0)
  }

  const simple = normalized.match(/[一二三四五六七八九]/)
  return simple ? digitMap[simple[0]] : 0
}

const makeTitle = (input: string, type: EntryType, amount?: number) => {
  if (type === 'bookkeeping') {
    if (/报销|已报销|到账/.test(input)) return /差旅|出差/.test(input) ? '差旅报销收入' : '报销收入'
    if (/打车|出租|网约车/.test(input)) return '打车支出'
    if (/咖啡|奶茶|吃|餐|饭/.test(input)) return '餐饮支出'
    if (/收入|工资|奖金|报销/.test(input)) return '收入记录'
    return amount ? `${amount} 元账目` : '记账记录'
  }

  const clean = input
    .replace(/^(帮我|请|麻烦|生成一版|生成|创建|写一版|做一个|记录一下|提醒我)/, '')
    .replace(/[，。,.]/g, ' ')
    .trim()
  if (type === 'daily') {
    const route = input.match(/从(.+?)(?:到|去|前往)([^，。,.；;]+)/)
    if (route) return `${route[1].trim()}到${route[2].trim()}`.slice(0, 18) || '出行日程'
    const action = input.match(/(讨论|沟通|确认|复盘|处理|整理|准备|评审|开会)([^，。,.；;]*)/)
    const title = action?.[2]?.trim() ? `${action[2].trim()}${action[1]}` : clean.replace(/今天|明天|后天|大后天|这周|本周|下周|周[一二三四五六日天]|星期[一二三四五六日天]|礼拜[一二三四五六日天]|上午|中午|下午|晚上|晚间|早上|今晚|明早|[0-2]?\d[:：点时]([0-5]\d)?|在[^，。,.；;]+/g, '')
    return title.length <= 18 ? title || '日程安排' : `${title.slice(0, 18)}...`
  }
  if (type === 'project') return clean.replace(/项目|进展|计划/g, '').slice(0, 18) || '项目进展'
  if (type === 'research') return clean.replace(/研究计划|研究|计划/g, '').slice(0, 18) || '研究计划'
  if (clean.length <= 18) return clean
  return `${clean.slice(0, 18)}...`
}

const localDateKey = (date: Date) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const scheduleDate = (input: string) => {
  const explicit = input.match(/(?:(\d{4})[年/-])?(\d{1,2})[月/-](\d{1,2})[日号]?/)
  if (explicit) {
    const year = explicit[1] ?? String(new Date().getFullYear())
    return `${year}-${explicit[2].padStart(2, '0')}-${explicit[3].padStart(2, '0')}`
  }
  const date = new Date()
  if (/后天/.test(input)) date.setDate(date.getDate() + 2)
  if (/明天|次日/.test(input)) date.setDate(date.getDate() + 1)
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
  return localDateKey(date)
}

const scheduleTime = (input: string) => {
  const explicit = input.match(/([01]?\d|2[0-3])[:：点时]([0-5]\d)?/)
  if (explicit) return `${explicit[1].padStart(2, '0')}:${explicit[2] ?? '00'}`
  if (/下午三点|3点/.test(input)) return '15:00'
  if (/下午/.test(input)) return '14:00'
  if (/晚上/.test(input)) return '20:00'
  return '10:00'
}

const scheduleLocation = (input: string) => {
  const route = input.match(/从(.+?)(?:到|去|前往)([^，。,.；;]+)/)
  if (route) return `${route[1].trim()} -> ${route[2].trim()}`
  const match = input.match(/(?:在|地点|地址|去)([^，。,.；;]+?)(?:开会|会议|讨论|沟通|见|处理|整理|$)/)
  return match?.[1]?.trim()
}

const isIndustrialTemporalWorldModelTopic = (input: string) => /工业/.test(input) && /时序|时间序列/.test(input) && /世界模型/.test(input)

const makeResearchBlocks = (input: string) => {
  if (isIndustrialTemporalWorldModelTopic(input)) {
    return [
      makeDocumentBlock('heading', '研究背景'),
      makeDocumentBlock('paragraph', '工业时序世界模型要学习设备、工艺、控制量、事件日志和质量结果的时间演化规律，用于预测、异常预警、what-if 仿真和工艺优化，而不是只做单点时序预测。'),
      makeDocumentBlock('paragraph', '第一版研究从时间序列基础模型、工业异常检测、数字孪生、物理/因果约束和模型预测控制五条线索展开，先建立可验证框架，再补充论文、数据集和企业场景证据。'),
      makeDocumentBlock('heading', '核心问题'),
      makeDocumentBlock('todo', '定义世界模型覆盖的工业变量：传感器、控制指令、工艺阶段、外部扰动、事件日志和质量/能耗结果。', false),
      makeDocumentBlock('todo', '处理采样不齐、缺失噪声、工况切换、少故障样本、标签滞后和分布漂移。', false),
      makeDocumentBlock('todo', '验证模型是否支持多步预测、异常提前预警、根因定位、反事实仿真和策略评估。', false),
      makeDocumentBlock('heading', '初步方案'),
      makeDocumentBlock('paragraph', '采用“工业上下文编码器 + 潜状态动力学模型 + 多任务预测头 + 约束解释层”的架构：编码多源时序和事件，学习 z_t 到 z_t+k 的状态转移，并显式输入控制量与工况上下文。'),
      makeDocumentBlock('todo', '数据层完成统一时间轴、多频率对齐、工况分段、事件编码、控制量滞后特征和设备元数据建模。', false),
      makeDocumentBlock('todo', '预训练任务采用 masked reconstruction、next-state prediction、contrastive learning、event-conditioned forecasting 和 anomaly-aware objective。', false),
      makeDocumentBlock('todo', '应用层先落地异常预警与多步预测，再扩展到工艺参数推荐和数字孪生联动。', false),
      makeDocumentBlock('heading', '研究路径'),
      makeDocumentBlock('todo', '第 1 阶段：选择目标行业/设备，梳理数据字段、工艺阶段和业务指标。', false),
      makeDocumentBlock('todo', '第 2 阶段：扫描 time-series foundation model、industrial anomaly detection、digital twin、MPC 和 causal representation 资料。', false),
      makeDocumentBlock('todo', '第 3 阶段：用公开数据与企业样例建立 baseline，并实现世界模型原型。', false),
      makeDocumentBlock('todo', '第 4 阶段：验证预测、预警、反事实仿真、跨工况迁移和专家可解释性。', false),
      makeDocumentBlock('heading', '评估指标'),
      makeDocumentBlock('paragraph', '预测指标包括 MAE、RMSE、MAPE、多步 horizon 衰减；异常指标包括 F1、AUPRC、提前预警时间和误报率；仿真指标关注反事实趋势与工艺常识一致性、策略排序稳定性和安全约束满足率。'),
      makeDocumentBlock('todo', '补充业务指标：停机减少、质量波动下降、能耗降低、人工排查时间缩短和告警采纳率。', false),
      makeDocumentBlock('heading', '风险与待确认'),
      makeDocumentBlock('todo', '确认真实数据的字段、采样频率、故障记录、标签质量、脱敏要求和是否允许接入控制系统。', false),
      makeDocumentBlock('todo', '避免模型把相关性误当因果关系，所有反事实建议必须经过离线回放和专家审核。', false),
    ]
  }

  return [
    makeDocumentBlock('heading', '研究背景'),
    makeDocumentBlock('paragraph', `${input}。先基于通用领域知识形成初步方案，后续补充可验证资料。`),
    makeDocumentBlock('heading', '核心问题'),
    makeDocumentBlock('todo', '界定研究对象、边界条件和成功标准', false),
    makeDocumentBlock('heading', '初步方案'),
    makeDocumentBlock('paragraph', '围绕问题定义、技术路线、资料来源、实验设计、评估指标和阶段性交付物组织研究。'),
    makeDocumentBlock('heading', '研究路径'),
    makeDocumentBlock('todo', '完成资料收集、概念框架和方案扫描', false),
    makeDocumentBlock('todo', '设计验证样例和评估方法', false),
    makeDocumentBlock('heading', '评估指标'),
    makeDocumentBlock('paragraph', '覆盖有效性、可解释性、实施成本、可复用性和业务价值。'),
    makeDocumentBlock('heading', '风险与待确认'),
    makeDocumentBlock('todo', '确认数据可得性、外部依赖和时间资源约束', false),
  ]
}

const buildPayload = (input: string, type: EntryType): EntryPayload => {
  if (type === 'bookkeeping') {
    const amount = parseAmount(input) || 0
    const isIncome = /收入|工资|奖金|报销|收到/.test(input)
    const category = /打车|交通|地铁|公交|车/.test(input)
      ? '交通出行'
      : /差旅|出差|酒店|机票|火车|住宿/.test(input)
        ? '差旅'
      : /咖啡|奶茶|饭|餐|吃/.test(input)
        ? '餐饮'
        : isIncome
          ? '收入'
          : '其他'

    return {
      amount,
      currency: 'CNY',
      direction: isIncome ? 'income' : 'expense',
      category,
      subcategory: /打车|网约车/.test(input) ? '打车' : undefined,
      paymentMethod: null,
    }
  }

  if (type === 'project') {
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
        lastEditedAt: new Date().toISOString(),
        properties: [
          { label: '阶段', value: '计划中' },
          { label: '优先级', value: 'P1' },
          { label: '交付物', value: '实施文档 / 任务清单 / 里程碑' },
          { label: '视图', value: '文档 / 看板 / 时间线' },
        ],
        blocks: [
          makeDocumentBlock('heading', '项目目标'),
          makeDocumentBlock('paragraph', input),
          makeDocumentBlock('heading', '当前进展'),
          makeDocumentBlock('paragraph', '记录已完成事项、当前阻塞和下一步推进重点。'),
          makeDocumentBlock('heading', '里程碑'),
          makeDocumentBlock('todo', 'M1：明确范围、验收标准和关键风险', false),
          makeDocumentBlock('todo', 'M2：完成核心功能实现与联调验证', false),
          makeDocumentBlock('heading', '任务拆解'),
          makeDocumentBlock('todo', '拆解负责人、时间点、依赖关系和交付物', false),
          makeDocumentBlock('heading', '风险与决策'),
          makeDocumentBlock('paragraph', '持续记录延期风险、技术债、资源缺口和关键决策。'),
        ],
        changes: [
          {
            id: createId('change'),
            at: new Date().toISOString(),
            actor: 'agent',
            summary: '根据自然语言输入创建项目实施文档。',
          },
        ],
      },
    }
  }

  if (type === 'research') {
    return {
      sourceType: 'text',
      keyPoints: ['核心观点提炼', '上下文归档', '后续可检索'],
      references: ['本次输入', '个人知识库'],
      document: {
        path: '/Research/未归档/研究计划文档.md',
        status: 'draft',
        owner: '我',
        lastEditedAt: new Date().toISOString(),
        properties: [
          { label: '研究类型', value: '探索性研究' },
          { label: '可信度', value: '待评估' },
          { label: '来源', value: '用户输入' },
          { label: '下一步', value: '补充问题、假设和指标' },
        ],
        blocks: makeResearchBlocks(input),
        changes: [
          {
            id: createId('change'),
            at: new Date().toISOString(),
            actor: 'agent',
            summary: '根据自然语言输入创建研究计划文档。',
          },
        ],
      },
    }
  }

  if (type === 'daily') {
    return {
      schedule: [
        {
          date: scheduleDate(input),
          time: scheduleTime(input),
          title: makeTitle(input, type),
          description: input,
          location: scheduleLocation(input),
          status: 'next',
        },
      ],
    }
  }

  return {
    mood: '灵感',
    linkedTopics: ['个人知识库', '产品想法'],
  }
}

const makeSummary = (input: string, type: EntryType, payload: EntryPayload) => {
  if (type === 'bookkeeping') {
    const amount = payload.amount ?? 0
    const category = payload.category ?? '未分类'
    return `已提取金额 ${amount} 元，归类为${category}。`
  }

  if (type === 'project') {
    return '已拆解为可推进的项目卡片，包含进度、任务列和里程碑。'
  }

  if (type === 'research') {
    return '已沉淀为研究记录，提炼核心观点并保留后续检索线索。'
  }

  if (type === 'daily') {
    return '已识别为日程安排，生成日期、时间、事项描述和可选地点。'
  }

  return input.length > 42 ? `${input.slice(0, 42)}...` : input
}

const makeTags = (type: EntryType, payload: EntryPayload) => {
  if (type === 'bookkeeping') return [String(payload.category ?? '账目'), '自动记账']
  if (type === 'project') return ['项目', '任务拆解', '里程碑']
  if (type === 'research') return ['研究', '摘要', '知识库']
  if (type === 'daily') return ['日程', '待办', '提醒']
  return ['灵感', '备忘']
}

export const runLocalAgent = async (input: string): Promise<AgentResult> => {
  await sleep(520)

  const type = detectType(input)
  const payload = buildPayload(input, type)
  const config = typeConfig[type]
  const now = new Date().toISOString()
  const confidence = type === 'memo' ? 0.84 : 0.91

  const entry: AiEntry = {
    id: createId('entry'),
    type,
    title: makeTitle(input, type, payload.amount),
    summary: makeSummary(input, type, payload),
    contentMd: type === 'research' ? input : undefined,
    tags: makeTags(type, payload),
    occurredAt: now,
    createdAt: now,
    confidence,
    payload,
    ui: {
      card: config.card,
      accent: config.accent,
      icon: config.icon,
    },
  }

  return {
    entry,
    trace: {
      id: createId('trace'),
      input,
      intent: config.intent,
      model: 'local-router-mock-v1',
      confidence,
      outputPreview: entry.summary,
      steps: [
        { label: '输入标准化', detail: '清洗自然语言，补齐日期与上下文', status: 'done' },
        { label: '意图路由', detail: `命中 ${config.intent}`, status: 'done' },
        { label: '结构化输出', detail: `生成 ${entry.ui.card} 卡片契约`, status: 'done' },
      ],
    },
  }
}

const buildInstructionBlocks = (entry: AiEntry, instruction: string) => {
  const text = instruction.trim()
  const isResearch = entry.type === 'research'
  const wantsMetrics = /指标|评估|衡量|命中率|幻觉|准确/.test(text)
  const wantsPlan = /计划|路线|步骤|里程碑|过程|实施/.test(text)
  const wantsRisk = /风险|问题|阻塞|挑战/.test(text)

  if (wantsMetrics) {
    return [
      makeDocumentBlock('heading', isResearch ? '评估指标' : '验收指标'),
      makeDocumentBlock('todo', '定义可量化成功指标，并记录基线数据', false),
      makeDocumentBlock('todo', '追踪用户修正率、任务完成率和结构化输出通过率', false),
      makeDocumentBlock('callout', '真实 Agent 接入后，这一段应由模型基于全文上下文生成，并写入文档版本记录。'),
    ]
  }

  if (wantsRisk) {
    return [
      makeDocumentBlock('heading', '风险与待确认问题'),
      makeDocumentBlock('todo', '识别依赖外部服务、模型稳定性和同步一致性的风险', false),
      makeDocumentBlock('todo', '为高风险项设置 owner、截止日期和回滚方案', false),
    ]
  }

  if (wantsPlan) {
    return [
      makeDocumentBlock('heading', isResearch ? '下一阶段研究计划' : '下一阶段实施计划'),
      makeDocumentBlock('todo', '把目标拆成 3 个可交付阶段', false),
      makeDocumentBlock('todo', '为每个阶段补充输入、产出和验收标准', false),
      makeDocumentBlock('todo', '每次完成后记录过程、决策和复盘结论', false),
    ]
  }

  return [
    makeDocumentBlock('heading', 'AI 追加内容'),
    makeDocumentBlock('paragraph', text),
    makeDocumentBlock('callout', '这是一条模拟文件编辑结果；真实接入时会由模型返回结构化 patch。'),
  ]
}

export const runDocumentAgent = async (entry: AiEntry, instruction: string): Promise<{ entry: AiEntry; trace: AgentTrace }> => {
  await sleep(460)

  const now = new Date().toISOString()
  const existingDocument = entry.payload.document
  const currentBlocks = existingDocument?.blocks ?? []
  const wantsDelete = /删除|移除|删掉/.test(instruction)
  const wantsRewrite = /修改|改写|重写|替换|更正/.test(instruction)
  const keywordMatch = instruction.match(/(?:删除|移除|删掉|修改|改写|重写|替换|更正)(.+?)(?:内容|段落|部分|$)/)
  const keyword = keywordMatch?.[1]?.replace(/[，。,.]/g, '').trim()
  const generatedBlocks = buildInstructionBlocks(entry, instruction)
  const blocks = wantsDelete
    ? currentBlocks.filter((block) => (keyword ? !block.text.includes(keyword) : block.id !== currentBlocks.at(-1)?.id))
    : wantsRewrite
      ? currentBlocks.map((block, index) =>
          index === 0 || (keyword && block.text.includes(keyword))
            ? {
                ...block,
                text: instruction.replace(/^(修改|改写|重写|替换|更正)/, '').trim() || block.text,
              }
            : block,
        )
      : [...currentBlocks, ...generatedBlocks]
  const summary = instruction.length > 34 ? `${instruction.slice(0, 34)}...` : instruction
  const operation = wantsDelete ? '删除' : wantsRewrite ? '修改' : '追加'

  const updatedEntry: AiEntry = {
    ...entry,
    summary:
      entry.type === 'research'
        ? '研究文档已根据 AI 指令补充新的问题、计划或评估内容。'
        : '项目文档已根据 AI 指令补充新的实施过程、任务或风险内容。',
    payload: {
      ...entry.payload,
      progress:
        entry.type === 'project' ? Math.min(100, Number(entry.payload.progress ?? 0) + 6) : entry.payload.progress,
      document: {
        path: existingDocument?.path ?? `/${entry.type === 'research' ? 'Research' : 'Projects'}/${entry.title}.md`,
        status: existingDocument?.status ?? 'active',
        owner: existingDocument?.owner ?? '我',
        lastEditedAt: now,
        properties: existingDocument?.properties ?? [
          { label: '状态', value: 'AI 生成' },
          { label: '来源', value: '自然语言指令' },
        ],
        blocks,
        changes: [
          {
            id: createId('change'),
            at: now,
            actor: 'agent',
            summary: `AI ${operation}：${summary}`,
          },
          ...(existingDocument?.changes ?? []),
        ],
      },
    },
  }

  return {
    entry: updatedEntry,
    trace: {
      id: createId('trace'),
      input: instruction,
      intent: `${entry.type}.document.patch`,
      model: 'local-document-agent-mock-v1',
      confidence: 0.89,
      outputPreview: `已对 ${updatedEntry.payload.document?.path} 执行${operation}操作。`,
      steps: [
        { label: '读取页面上下文', detail: `定位 ${entry.title} 的文档块与属性`, status: 'done' },
        { label: '生成结构化 patch', detail: `输出 ${operation} 操作与 change_log`, status: 'done' },
        { label: '写入文档系统', detail: '更新正文、最后编辑时间和变更记录', status: 'done' },
      ],
    },
  }
}

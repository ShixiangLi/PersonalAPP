import { env } from '../config/env'
import { runDocumentAgent, runLocalAgent } from '../services/agentMock'
import type { AgentResult, AgentRuntimeOptions, AgentTrace, AiEntry } from '../types'

export interface AgentGateway {
  ingest(input: string, options?: AgentRuntimeOptions): Promise<AgentResult>
  patchDocument(entry: AiEntry, instruction: string, options?: AgentRuntimeOptions): Promise<{ entry: AiEntry; trace: AgentTrace }>
}

export class LocalAgentGateway implements AgentGateway {
  ingest(input: string) {
    return runLocalAgent(input)
  }

  patchDocument(entry: AiEntry, instruction: string) {
    return runDocumentAgent(entry, instruction)
  }
}

export class RemoteAgentGateway implements AgentGateway {
  private readonly baseUrl: string

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl
  }

  async ingest(input: string, options?: AgentRuntimeOptions) {
    return this.post<AgentResult>('/agent/ingest', { input, options })
  }

  async patchDocument(entry: AiEntry, instruction: string, options?: AgentRuntimeOptions) {
    return this.post<{ entry: AiEntry; trace: AgentTrace }>('/agent/document-patch', {
      entry,
      instruction,
      options,
    })
  }

  private async post<T>(path: string, body: unknown): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })

    if (!response.ok) {
      throw new Error(`Agent API ${path} failed with ${response.status}`)
    }

    return response.json() as Promise<T>
  }
}

const entryTypes = ['memo', 'project', 'research', 'daily', 'bookkeeping'] as const

const isEntryType = (value: unknown): value is AiEntry['type'] =>
  typeof value === 'string' && entryTypes.includes(value as AiEntry['type'])

const stripTrailingSlash = (value: string) => value.replace(/\/+$/, '')

const extractJsonObject = (text: string) => {
  const unfenced = text
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/i, '')
    .trim()
  const start = unfenced.indexOf('{')
  const end = unfenced.lastIndexOf('}')
  if (start < 0 || end < start) throw new Error('Direct LLM response does not contain JSON')
  return JSON.parse(unfenced.slice(start, end + 1)) as unknown
}

const compactJson = (value: unknown) => JSON.stringify(value, null, 2)

const normalizeTrace = (
  raw: unknown,
  fallback: AgentTrace,
  input: string,
  model: string,
  outputPreview: string,
): AgentTrace => {
  const trace = (raw ?? {}) as Partial<AgentTrace>
  return {
    id: typeof trace.id === 'string' ? trace.id : fallback.id,
    input: typeof trace.input === 'string' ? trace.input : input,
    intent: typeof trace.intent === 'string' ? trace.intent : fallback.intent,
    model: typeof trace.model === 'string' ? trace.model : model,
    confidence: typeof trace.confidence === 'number' ? trace.confidence : fallback.confidence,
    outputPreview: typeof trace.outputPreview === 'string' ? trace.outputPreview : outputPreview,
    steps: Array.isArray(trace.steps) && trace.steps.length > 0 ? trace.steps : fallback.steps,
  }
}

const normalizeEntry = (raw: unknown, fallback: AiEntry, modelName: string): AiEntry => {
  const entry = (raw ?? {}) as Partial<AiEntry>
  const type = isEntryType(entry.type) ? entry.type : fallback.type
  const payload = entry.payload && typeof entry.payload === 'object' ? entry.payload : fallback.payload
  const ui = entry.ui && typeof entry.ui === 'object' ? entry.ui : fallback.ui

  return {
    ...fallback,
    ...entry,
    id: typeof entry.id === 'string' ? entry.id : fallback.id,
    type,
    title: typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : fallback.title,
    summary: typeof entry.summary === 'string' ? entry.summary : fallback.summary,
    contentMd: typeof entry.contentMd === 'string' ? entry.contentMd : fallback.contentMd,
    tags: Array.isArray(entry.tags) ? entry.tags.filter((tag): tag is string => typeof tag === 'string') : fallback.tags,
    occurredAt: typeof entry.occurredAt === 'string' ? entry.occurredAt : fallback.occurredAt,
    createdAt: typeof entry.createdAt === 'string' ? entry.createdAt : fallback.createdAt,
    confidence: typeof entry.confidence === 'number' ? Math.min(1, Math.max(0, entry.confidence)) : fallback.confidence,
    payload: {
      ...fallback.payload,
      ...payload,
      directModel: modelName,
    },
    ui: {
      ...fallback.ui,
      ...ui,
    },
  }
}

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string }

const directIngestPrompt = (input: string, fallback: AgentResult): ChatMessage[] => {
  const now = new Date().toISOString()
  return [
    {
      role: 'system',
      content: [
        'You are the direct on-device agent for a personal productivity and knowledge-management app.',
        'Return JSON only. Do not wrap it in markdown.',
        'The JSON shape must be: {"entry": AiEntry, "trace": AgentTrace}.',
        'AiEntry.type must be one of: memo, project, research, daily, bookkeeping.',
        'Important routing rules:',
        '- A sentence with a date/time/travel/event such as "this Friday go from Beijing South Station to Xuzhou Station" is daily, not memo.',
        '- Expenses, income and reimbursements are bookkeeping. Reimbursements should be income records, not deletion of the original expense.',
        '- Research requests must create a concrete research document, not a hollow template. Include literature directions, bottlenecks, method ideas, experiments and risks in payload.document.blocks.',
        '- Project requests must create an executable project document with goals, plan, progress and issues.',
        'Use concise Chinese for user-facing text. Generate a short, specific title by summarizing the actual user need.',
        'For document records, payload.document.blocks is an array of {id,type,text,checked?}; type can be heading, paragraph, todo, callout, quote, divider.',
        'For daily records, payload.schedule is an array with date, time, title, description, location, status.',
        'For bookkeeping, include amount, currency, direction, category and optional reimbursementStatus/source.',
        `Current time is ${now}; timezone is Asia/Shanghai.`,
      ].join('\n'),
    },
    {
      role: 'user',
      content: compactJson({
        input,
        fallbackSchemaExample: fallback,
      }),
    },
  ]
}

const directPatchPrompt = (
  entry: AiEntry,
  instruction: string,
  fallback: { entry: AiEntry; trace: AgentTrace },
): ChatMessage[] => [
  {
    role: 'system',
    content: [
      'You are the direct on-device document editing agent for a personal OS app.',
      'Return JSON only. Do not wrap it in markdown.',
      'The JSON shape must be: {"entry": AiEntry, "trace": AgentTrace}.',
      'Preserve entry.id, entry.type, entry.createdAt and existing payload fields unless the instruction explicitly changes them.',
      'Apply the user instruction to payload.document.blocks and document metadata.',
      'Support three operations: add new content, rewrite existing content, and delete obsolete content.',
      'When deleting content, remove only the matching blocks and add a concise change log entry.',
      'When rewriting, replace or refine the relevant blocks instead of appending duplicates.',
      'For research/project documents, keep content concrete and useful for real work. Use Chinese for user-facing text.',
    ].join('\n'),
  },
  {
    role: 'user',
    content: compactJson({
      instruction,
      currentEntry: entry,
      fallbackSchemaExample: fallback,
    }),
  },
]

export class DirectLlmAgentGateway implements AgentGateway {
  private readonly baseUrl: string
  private readonly apiKey: string
  private readonly model: string

  constructor(baseUrl: string, apiKey: string, model = 'Qwen/Qwen3-32B') {
    this.baseUrl = stripTrailingSlash(baseUrl)
    this.apiKey = apiKey
    this.model = model
  }

  async ingest(input: string, options?: AgentRuntimeOptions) {
    const fallback = await runLocalAgent(input)

    try {
      const raw = await this.chatJson(directIngestPrompt(input, fallback), options, input)
      const result = raw as { entry?: unknown; trace?: unknown }
      const entry = normalizeEntry(result.entry ?? raw, fallback.entry, this.model)
      const trace = normalizeTrace(result.trace, fallback.trace, input, this.model, entry.summary)
      return { entry, trace }
    } catch (error) {
      return {
        ...fallback,
        trace: {
          ...fallback.trace,
          model: 'direct-llm-fallback-local',
          outputPreview: `${fallback.trace.outputPreview} (Direct LLM fallback: ${String(error)})`,
        },
      }
    }
  }

  async patchDocument(entry: AiEntry, instruction: string, options?: AgentRuntimeOptions) {
    const fallback = await runDocumentAgent(entry, instruction)

    try {
      const raw = await this.chatJson(directPatchPrompt(entry, instruction, fallback), options, instruction)
      const result = raw as { entry?: unknown; trace?: unknown }
      const updatedEntry = normalizeEntry(result.entry ?? raw, fallback.entry, this.model)
      return {
        entry: {
          ...updatedEntry,
          id: entry.id,
          type: entry.type,
          createdAt: entry.createdAt,
        },
        trace: normalizeTrace(result.trace, fallback.trace, instruction, this.model, updatedEntry.summary),
      }
    } catch (error) {
      return {
        ...fallback,
        trace: {
          ...fallback.trace,
          model: 'direct-llm-fallback-local',
          outputPreview: `${fallback.trace.outputPreview} (Direct LLM fallback: ${String(error)})`,
        },
      }
    }
  }

  private async chatJson(messages: ChatMessage[], options: AgentRuntimeOptions | undefined, input: string) {
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), options?.enableThinking ? 60000 : 28000)
    const body: Record<string, unknown> = {
      model: this.model,
      messages,
      temperature: 0.2,
      max_tokens: options?.enableThinking ? 2800 : 1600,
      response_format: { type: 'json_object' },
    }

    if (this.baseUrl.includes('siliconflow')) {
      body.enable_thinking = options?.enableThinking === true
      if (options?.enableThinking) body.thinking_budget = 64
    }

    try {
      const response = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(body),
        signal: controller.signal,
      })

      if (!response.ok) {
        const text = await response.text()
        throw new Error(`Direct LLM failed with ${response.status}: ${text.slice(0, 240)}`)
      }

      const data = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> }
      const content = data.choices?.[0]?.message?.content
      if (!content) throw new Error(`Direct LLM returned empty content for: ${input.slice(0, 40)}`)
      return extractJsonObject(content)
    } finally {
      window.clearTimeout(timeout)
    }
  }
}

export const createAgentGateway = (mode: 'local' | 'remote' | 'direct'): AgentGateway => {
  if (mode === 'direct' && env.directLlmBaseUrl && env.directLlmApiKey) {
    return new DirectLlmAgentGateway(env.directLlmBaseUrl, env.directLlmApiKey, env.directLlmModel)
  }

  if (mode === 'remote' && env.agentApiBaseUrl) {
    return new RemoteAgentGateway(env.agentApiBaseUrl)
  }

  return new LocalAgentGateway()
}

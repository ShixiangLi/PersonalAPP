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

export const createAgentGateway = (mode: 'local' | 'remote'): AgentGateway => {
  if (mode === 'remote' && env.agentApiBaseUrl) {
    return new RemoteAgentGateway(env.agentApiBaseUrl)
  }

  return new LocalAgentGateway()
}

export const env = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  supabasePublishableKey: (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY
  ) as string | undefined,
  workspaceId: import.meta.env.VITE_WORKSPACE_ID as string | undefined,
  userId: import.meta.env.VITE_USER_ID as string | undefined,
  agentApiBaseUrl: import.meta.env.VITE_AGENT_API_BASE_URL as string | undefined,
  directLlmBaseUrl: import.meta.env.VITE_LLM_BASE_URL as string | undefined,
  directLlmApiKey: import.meta.env.VITE_LLM_API_KEY as string | undefined,
  directLlmModel: import.meta.env.VITE_LLM_MODEL as string | undefined,
  dataSource: (import.meta.env.VITE_DATA_SOURCE as 'local' | 'supabase' | undefined) ?? 'local',
  agentProvider: (import.meta.env.VITE_AGENT_PROVIDER as 'local' | 'remote' | 'direct' | undefined) ?? 'local',
}

export const hasSupabaseConfig = Boolean(env.supabaseUrl && env.supabasePublishableKey)

export const hasSupabaseWriteScope = Boolean(hasSupabaseConfig && env.workspaceId && env.userId)

export const shouldUseSupabase = env.dataSource === 'supabase' && hasSupabaseWriteScope

export const shouldUseRemoteAgent = env.agentProvider === 'remote' && Boolean(env.agentApiBaseUrl)

export const shouldUseDirectAgent = env.agentProvider === 'direct' && Boolean(env.directLlmBaseUrl && env.directLlmApiKey)

export const env = {
  supabaseUrl: import.meta.env.VITE_SUPABASE_URL as string | undefined,
  supabaseAnonKey: import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined,
  workspaceId: import.meta.env.VITE_WORKSPACE_ID as string | undefined,
  userId: import.meta.env.VITE_USER_ID as string | undefined,
  agentApiBaseUrl: import.meta.env.VITE_AGENT_API_BASE_URL as string | undefined,
  dataSource: (import.meta.env.VITE_DATA_SOURCE as 'local' | 'supabase' | undefined) ?? 'local',
  agentProvider: (import.meta.env.VITE_AGENT_PROVIDER as 'local' | 'remote' | undefined) ?? 'local',
}

export const hasSupabaseConfig = Boolean(env.supabaseUrl && env.supabaseAnonKey)

export const hasSupabaseWriteScope = Boolean(hasSupabaseConfig && env.workspaceId && env.userId)

export const shouldUseSupabase = env.dataSource === 'supabase' && hasSupabaseWriteScope

export const shouldUseRemoteAgent = env.agentProvider === 'remote' && Boolean(env.agentApiBaseUrl)

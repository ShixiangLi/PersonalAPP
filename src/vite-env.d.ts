/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DATA_SOURCE?: 'local' | 'supabase'
  readonly VITE_AGENT_PROVIDER?: 'local' | 'remote' | 'direct'
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
  readonly VITE_WORKSPACE_ID?: string
  readonly VITE_USER_ID?: string
  readonly VITE_AGENT_API_BASE_URL?: string
  readonly VITE_LLM_BASE_URL?: string
  readonly VITE_LLM_API_KEY?: string
  readonly VITE_LLM_MODEL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}

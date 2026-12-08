'use client'

import { createBrowserClient } from '@supabase/ssr'

let client: ReturnType<typeof createBrowserClient> | null = null
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? ''
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? ''
export const hasSupabaseConfig = Boolean(supabaseUrl && supabaseAnonKey)
export const storageMode = hasSupabaseConfig ? 'hybrid' : 'local'

export function supabase() {
  if (!hasSupabaseConfig) return null
  if (!client) client = createBrowserClient(supabaseUrl, supabaseAnonKey)
  return client
}

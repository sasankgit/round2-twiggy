import { createClient } from '@supabase/supabase-js'

export function required(name) {
  if (!process.env[name]) throw new Error('Set ' + name + ' in .env')
  return process.env[name]
}

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }

export const geminiModel = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite'
export const admin = createClient(required('SUPABASE_URL'), required('SUPABASE_SERVICE_ROLE_KEY'), options)
export const publicAuth = () => createClient(required('SUPABASE_URL'), required('SUPABASE_ANON_KEY'), options)

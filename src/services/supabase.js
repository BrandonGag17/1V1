import { createClient } from '@supabase/supabase-js'

const urlConfigurada = import.meta.env.VITE_SUPABASE_URL
const supabaseUrl = urlConfigurada?.replace(/\/rest\/v1\/?$/, '')
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

export const configurationSupabasePendiente = !supabase

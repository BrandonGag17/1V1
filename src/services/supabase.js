import { createClient } from '@supabase/supabase-js'

const urlConfigurada = import.meta.env.VITE_SUPABASE_URL
const urlNormalizada = urlConfigurada?.replace(/\/rest\/v1\/?$/, '')
const supabaseUrl = import.meta.env.DEV
  ? `${globalThis.location.origin}/supabase`
  : urlNormalizada
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey)
  : null

export const supabaseUrlPublica = supabaseUrl
export const supabaseAnonKeyPublica = supabaseAnonKey

export const configurationSupabasePendiente = !supabase

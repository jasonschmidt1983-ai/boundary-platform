import { createClient } from '@supabase/supabase-js';

// These are public browser credentials. Row-level security protects the data.
// Environment variables can override the defaults in hosted deployments.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://hjtpfnodnnssisekyfkz.supabase.co';
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hIWrxeHEo81jb0TvqWKluQ_ljHRdo4p';

export const isSupabaseConfigured = Boolean(url && key);
export const supabase = isSupabaseConfigured
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    })
  : null;

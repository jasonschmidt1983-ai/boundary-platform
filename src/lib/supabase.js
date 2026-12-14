import { createClient } from '@supabase/supabase-js';

// These are public browser credentials. Row-level security protects the data.
// Environment variables can override the defaults in hosted deployments.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://hjtpfnodnnssisekyfkz.supabase.co';
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hIWrxeHEo81jb0TvqWKluQ_ljHRdo4p';

// Public demo must never initialise Auth or connect to hosted data.
const preview = import.meta.env.VITE_TEST_PREVIEW === 'true' || new URLSearchParams(window.location.search).get('preview') === '1';
export const isSupabaseConfigured = !preview && Boolean(url && key);
export const supabase = isSupabaseConfigured
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    })
  : null;

// Separate ephemeral Auth client: no saved session or privileged key.
export function createSecuritySetupClient(){return isSupabaseConfigured?createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'boundary-security-setup-'+crypto.randomUUID()}}):null;}

import { createClient } from '@supabase/supabase-js';
import { errorLog, requestError } from '../errorLog.js';

// These are public browser credentials. Row-level security protects the data.
// Environment variables can override the defaults in hosted deployments.
const url = import.meta.env.VITE_SUPABASE_URL || 'https://hjtpfnodnnssisekyfkz.supabase.co';
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hIWrxeHEo81jb0TvqWKluQ_ljHRdo4p';

// Public demo must never initialise Auth or connect to hosted data.
const preview = import.meta.env.VITE_TEST_PREVIEW === 'true' || new URLSearchParams(window.location.search).get('preview') === '1';
export const isSupabaseConfigured = !preview && Boolean(url && key);
// Report requests the server refused or could not answer: which one and its status, nothing else.
async function watchedFetch(input, init) {
  const response = await fetch(input, init);
  if (!response.ok) {
    const problem = requestError(typeof input === 'string' ? input : input.url || String(input), init?.method, response.status);
    if (problem) errorLog.report(problem);
  }
  return response;
}
export const supabase = isSupabaseConfigured
  ? createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      global: { fetch: watchedFetch }
    })
  : null;

// Separate ephemeral Auth client: no saved session or privileged key.
export function createSecuritySetupClient(){return isSupabaseConfigured?createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'boundary-security-setup-'+crypto.randomUUID()}}):null;}

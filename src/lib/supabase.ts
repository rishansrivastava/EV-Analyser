import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '../types/database';

const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured
  ? createClient<Database>(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        flowType: 'pkce',
      },
    })
  : null;

/**
 * Computes the canonical redirect URL preserving the Vite base path (e.g. /EV-Analyser/)
 * for GitHub Pages and local development email/PKCE callbacks.
 */
export function getAuthRedirectUrl(): string {
  const basePath = import.meta.env.BASE_URL || '/';
  return new URL(basePath, window.location.origin).toString();
}

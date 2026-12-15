import { createClient } from '@supabase/supabase-js';
import type { SupabaseClient, User } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(
  supabaseUrl &&
    supabaseAnonKey &&
    !supabaseUrl.includes('your-project-ref') &&
    !supabaseAnonKey.includes('your-supabase-anon-key')
);

let client: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!client && supabaseUrl && supabaseAnonKey) {
    client = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
      },
    });
  }
  return client;
}

export async function signInWithGoogle(): Promise<{ ok: boolean; message?: string }> {
  const sb = getSupabaseClient();
  if (!sb) {
    return {
      ok: false,
      message: 'Cloud Sync is optional and activates once Supabase env vars are added. All your data is safely saved locally in this browser.',
    };
  }
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: window.location.href,
    },
  });
  if (error) {
    return { ok: false, message: error.message };
  }
  return { ok: true };
}

export async function signOutUser(): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  await sb.auth.signOut();
}

export async function syncStudyDataToCloud(user: User, payload: Record<string, unknown>): Promise<void> {
  const sb = getSupabaseClient();
  if (!sb) return;
  await sb.from('user_study_data').upsert(
    {
      user_id: user.id,
      ...payload,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
}

export async function loadStudyDataFromCloud(user: User): Promise<Record<string, unknown> | null> {
  const sb = getSupabaseClient();
  if (!sb) return null;
  const { data } = await sb
    .from('user_study_data')
    .select('*')
    .eq('user_id', user.id)
    .maybeSingle();
  return (data as Record<string, unknown>) || null;
}

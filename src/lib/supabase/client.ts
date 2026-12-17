import type { SupabaseClient } from "@supabase/supabase-js";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Accounts, official scores and leaderboards exist only when Supabase is configured; guest play always works. */
export const backendEnabled = !!(SUPABASE_URL && SUPABASE_ANON_KEY);

let pending: Promise<SupabaseClient> | null = null;

/**
 * The browser Supabase client, loaded on first use so the SDK never delays the first paint or
 * gameplay. Returns null when the backend isn't configured.
 */
export function getSupabase(): Promise<SupabaseClient> | null {
  if (!backendEnabled) return null;
  pending ??= import("@supabase/supabase-js").then(({ createClient }) =>
    createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, {
      auth: { flowType: "pkce", persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    }),
  );
  return pending;
}

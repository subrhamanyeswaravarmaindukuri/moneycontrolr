import { createBrowserClient } from "@supabase/ssr";
import { getNormalizedSupabaseEnv } from "@/lib/security/supabase-config";
import { Database } from "@/types/database.types";

/**
 * Creates a Supabase client for use in Client Components ('use client').
 * This client persists authentication state across page navigations in the browser.
 */
export function createClient() {
  const { url, anonKey } = getNormalizedSupabaseEnv();
  const supabaseUrl = url || "https://placeholder-project.supabase.co";
  const supabaseAnonKey = anonKey || "placeholder-anon-key";

  return createBrowserClient<Database>(supabaseUrl, supabaseAnonKey);
}


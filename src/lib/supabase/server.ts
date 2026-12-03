import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getNormalizedSupabaseEnv } from "@/lib/security/supabase-config";
import { Database } from "@/types/database.types";

interface CookieToSet {
  name: string;
  value: string;
  options?: CookieOptions;
}

/**
 * Creates a Supabase client for use in Server Components, Route Handlers, and Server Actions.
 * Handles reading and setting secure HTTP-only session cookies.
 */
export async function createClient() {
  const cookieStore = await cookies();

  const { url, anonKey } = getNormalizedSupabaseEnv();
  const supabaseUrl = url || "https://placeholder-project.supabase.co";
  const supabaseAnonKey = anonKey || "placeholder-anon-key";

  return createServerClient<Database>(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: CookieToSet[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // The `setAll` method was called from a Server Component.
            // This can be ignored if you have middleware refreshing user sessions.
          }
        },
      },
    }
  );
}

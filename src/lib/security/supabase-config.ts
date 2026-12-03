function stripSurroundingQuotes(value: string | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Normalizes public Supabase credentials from environment variables,
 * safely trimming whitespace and accidental surrounding quotes.
 */
export function getNormalizedSupabaseEnv(
  url: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL,
  anonKey: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
): { url: string; anonKey: string } {
  return {
    url: stripSurroundingQuotes(url),
    anonKey: stripSurroundingQuotes(anonKey),
  };
}

/**
 * Central check verifying that real Supabase URL & anon key credentials are configured.
 * Replaces scattered placeholder fallbacks so auth always fails closed when unconfigured.
 */
export function hasConfiguredSupabaseEnv(
  url: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_URL,
  anonKey: string | undefined = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
): boolean {
  const { url: cleanUrl, anonKey: cleanKey } = getNormalizedSupabaseEnv(url, anonKey);

  if (!cleanUrl || !cleanKey) return false;
  if (cleanUrl.toLowerCase().includes("placeholder") || cleanKey.toLowerCase().includes("placeholder")) {
    return false;
  }
  if (cleanKey.length < 20) return false;

  try {
    const parsed = new URL(cleanUrl);
    return parsed.protocol === "https:" || parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}


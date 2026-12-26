export function isSupabaseConfigured(): boolean {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return Boolean(
    url &&
      anonKey &&
      url.startsWith("https://") &&
      !url.includes("your-project-id") &&
      !anonKey.includes("your-supabase-anon-key")
  );
}

export function getSupabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  return { url, anonKey, configured: isSupabaseConfigured() };
}

export function isOwnerEmailAllowed(email: string | undefined | null): boolean {
  const configuredOwner = process.env.NEXORA_OWNER_EMAIL?.trim().toLowerCase();
  if (!configuredOwner) return true;
  if (!email) return false;
  return email.trim().toLowerCase() === configuredOwner;
}

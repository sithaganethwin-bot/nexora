/**
 * Validates a post-authentication redirect path to guarantee same-origin navigation.
 * Rejects absolute URLs, protocol-relative paths (`//...`), backslashes, and control characters.
 */
export function sanitizeRedirectPath(next: string | null | undefined): string {
  if (!next) return "/";
  const trimmed = next.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\") ||
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return "/";
  }

  try {
    const parsed = new URL(trimmed, "http://nexora.local");
    if (parsed.origin !== "http://nexora.local") {
      return "/";
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
}

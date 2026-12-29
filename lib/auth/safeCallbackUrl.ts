// lib/auth/safeCallbackUrl.ts
//
// Where to send someone after signing in (?callbackUrl=). Only a path on
// this site is accepted ("/events/x?tier=1#tickets"); anything else, such
// as another site, "//evil.com" or "/\evil.com", falls back to the
// dashboard so the sign-in page can't be used to send people elsewhere.

export const DEFAULT_AFTER_SIGN_IN = "/dashboard"

export function safeCallbackUrl(
  value: unknown,
): string {
  if (
    typeof value !== "string" ||
    value.length > 1000 ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\") ||
    /[\u0000-\u001f]/.test(value)
  ) {
    return DEFAULT_AFTER_SIGN_IN
  }

  return value
}

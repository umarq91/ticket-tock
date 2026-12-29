export const supportedLocales = [
  "es-MX",
  "en",
  "pt-BR",
] as const

export type SupportedLocale =
  (typeof supportedLocales)[number]

export const defaultLocale:
  SupportedLocale = "es-MX"

export const localeCookieName =
  "tickettock-locale"

export function isSupportedLocale(
  value: unknown,
): value is SupportedLocale {
  return (
    typeof value === "string" &&
    supportedLocales.includes(
      value as SupportedLocale,
    )
  )
}

// The Spanish site's code before Mexico. Saved cookies, stored records and
// older versions of the mobile app still use it.
export const LEGACY_SPANISH_LOCALE = "es-CL"

export function currentLocale<T>(value: T) {
  return value === LEGACY_SPANISH_LOCALE ? defaultLocale : value
}

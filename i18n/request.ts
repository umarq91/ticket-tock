import {
  cookies,
  headers,
} from "next/headers"
import {
  getRequestConfig,
} from "next-intl/server"

import {
  defaultLocale,
  isSupportedLocale,
  currentLocale,
  localeCookieName,
  type SupportedLocale,
} from "@/i18n/config"

interface BrowserLanguage {
  language: string
  quality: number
  position: number
}

function detectBrowserLocale(
  acceptLanguage:
    | string
    | null,
): SupportedLocale {
  if (!acceptLanguage) {
    return defaultLocale
  }

  const preferredLanguages:
    BrowserLanguage[] =
    acceptLanguage
      .split(",")
      .map(
        (
          entry,
          position,
        ) => {
          const [
            languagePart,
            ...parameters
          ] =
            entry.split(";")

          const qualityParameter =
            parameters.find(
              (parameter) =>
                parameter
                  .trim()
                  .startsWith(
                    "q=",
                  ),
            )

          const parsedQuality =
            qualityParameter
              ? Number(
                  qualityParameter
                    .trim()
                    .slice(2),
                )
              : 1

          return {
            language:
              languagePart
                ?.trim()
                .toLowerCase() ??
              "",

            quality:
              Number.isFinite(
                parsedQuality,
              )
                ? parsedQuality
                : 0,

            position,
          }
        },
      )
      .filter(
        ({ language }) =>
          Boolean(language),
      )
      .sort(
        (
          first,
          second,
        ) =>
          second.quality -
            first.quality ||
          first.position -
            second.position,
      )

  for (
    const {
      language,
    } of preferredLanguages
  ) {
    if (
      language.startsWith(
        "pt",
      )
    ) {
      return "pt-BR"
    }

    if (
      language.startsWith(
        "es",
      )
    ) {
      return "es-MX"
    }

    if (
      language.startsWith(
        "en",
      )
    ) {
      return "en"
    }
  }

  return defaultLocale
}

// Each product area keeps its interface copy in its own file
// (messages/ui/<area>.<locale>.json), merged in as extra top-level namespaces.
const UI_AREAS = [
  "motion",
  "shell",
  "discovery",
  "selling",
  "account",
  "dashboard",
  "admin",
  "notifications",
  "noticesResale",
  "noticesPlatform",
] as const

async function loadMessages(locale: SupportedLocale) {
  const [base, ...areas] = await Promise.all([
    import(`../messages/${locale}.json`).then(module => module.default),
    ...UI_AREAS.map(area =>
      import(`../messages/ui/${area}.${locale}.json`).then(module => module.default),
    ),
  ])
  return Object.assign({}, base, ...areas) as Record<string, unknown>
}

export default getRequestConfig(
  async ({ locale: requested }) => {
    // Asked for by name, as emails do: the reader is not always the visitor.
    // Emails say "es", so match the language, not the exact code.
    if (requested) {
      const locale = detectBrowserLocale(requested)
      return { locale, messages: await loadMessages(locale) }
    }

    const [
      cookieStore,
      headerStore,
    ] = await Promise.all([
      cookies(),
      headers(),
    ])

    const savedLocale =
      currentLocale(
        cookieStore.get(
          localeCookieName,
        )?.value,
      )

    const locale =
      isSupportedLocale(
        savedLocale,
      )
        ? savedLocale
        : detectBrowserLocale(
            headerStore.get(
              "accept-language",
            ),
          )

    return {
      locale,

      messages: await loadMessages(locale),
    }
  },
)
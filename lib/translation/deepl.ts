// lib/translation/deepl.ts

export type ContentLocale =
  | "es"
  | "en"
  | "pt"

export type SourceLocale =
  | "es-MX"
  | "en"
  | "pt-BR"

interface DeepLTranslation {
  detected_source_language?: string
  text: string
}

interface DeepLResponse {
  translations: DeepLTranslation[]
}

export interface TranslationResult<
  TFields extends Record<
    string,
    string
  >,
> {
  sourceLocale: SourceLocale
  content: Record<
    ContentLocale,
    TFields
  >
}

const TARGET_LANGUAGES = {
  en: "EN",
  es: "ES",
  pt: "PT-BR",
} as const

function getDeepLUrl() {
  const apiKey =
    process.env.DEEPL_API_KEY

  if (!apiKey) {
    throw new Error(
      "DEEPL_API_KEY is not configured",
    )
  }

  return apiKey.endsWith(
    ":fx",
  )
    ? "https://api-free.deepl.com/v2/translate"
    : "https://api.deepl.com/v2/translate"
}

// The languages TicketTock writes in. Anything else DeepL "detects" (e.g.
// "Door" read as Dutch) is a misread of a short text.
function isSupportedLanguage(
  language: string,
) {
  return [
    "EN",
    "ES",
    "PT",
    "PT-BR",
    "PT-PT",
  ].includes(
    language.toUpperCase(),
  )
}

function mapDetectedLocale(
  language: string,
): SourceLocale {
  switch (
    language.toUpperCase()
  ) {
    case "EN":
      return "en"

    case "PT":
    case "PT-BR":
    case "PT-PT":
      return "pt-BR"

    case "ES":
    default:
      return "es-MX"
  }
}

function toContentLocale(
  locale: SourceLocale,
): ContentLocale {
  if (locale === "en") {
    return "en"
  }

  if (locale === "pt-BR") {
    return "pt"
  }

  return "es"
}

async function translateTexts({
  texts,
  targetLanguage,
  sourceLanguage,
}: {
  texts: string[]
  targetLanguage: string
  sourceLanguage?: string
}) {
  const apiKey =
    process.env.DEEPL_API_KEY

  if (!apiKey) {
    throw new Error(
      "DEEPL_API_KEY is not configured",
    )
  }

  const body =
    new URLSearchParams()

  for (const value of texts) {
    body.append(
      "text",
      value,
    )
  }

  body.set(
    "target_lang",
    targetLanguage,
  )

  if (sourceLanguage) {
    body.set(
      "source_lang",
      sourceLanguage,
    )
  }

  const response =
    await fetch(
      getDeepLUrl(),
      {
        method: "POST",

        headers: {
          Authorization:
            `DeepL-Auth-Key ${apiKey}`,

          "Content-Type":
            "application/x-www-form-urlencoded",
        },

        body,
        cache: "no-store",
      },
    )

  if (!response.ok) {
    const responseText =
      await response.text()

    throw new Error(
      `DeepL request failed (${response.status}): ${responseText.slice(0, 300)}`,
    )
  }

  return (
    await response.json()
  ) as DeepLResponse
}

export async function translateLocalizedFields<
  TFields extends Record<
    string,
    string
  >,
>(
  fields: TFields,
  options: {
    // The language the promoter is writing in (their screen language).
    // Used when DeepL guesses a language TicketTock doesn't use.
    sourceHint?: SourceLocale
  } = {},
): Promise<
  TranslationResult<TFields>
> {
  const entries =
    Object.entries(fields)

  const nonEmptyEntries =
    entries.filter(
      ([, value]) =>
        value.trim().length > 0,
    )

  if (
    nonEmptyEntries.length === 0
  ) {
    throw new Error(
      "No text supplied for translation",
    )
  }

  const keys =
    nonEmptyEntries.map(
      ([key]) => key,
    )

  const texts =
    nonEmptyEntries.map(
      ([, value]) => value,
    )

  let englishResponse =
    await translateTexts({
      texts,
      targetLanguage:
        TARGET_LANGUAGES.en,
    })

  const detectedLanguage =
    englishResponse
      .translations[0]
      ?.detected_source_language

  if (!detectedLanguage) {
    throw new Error(
      "DeepL did not return a detected source language",
    )
  }

  // Short names are easy to misread ("Door" as Dutch for "by"): if DeepL
  // detects a language we don't use, trust the promoter's language instead.
  const misread =
    !isSupportedLanguage(
      detectedLanguage,
    )

  const sourceLocale: SourceLocale =
    misread
      ? options.sourceHint ?? "es-MX"
      : mapDetectedLocale(
        detectedLanguage,
      )

  const deepLSourceLanguage =
    sourceLocale === "pt-BR"
      ? "PT"
      : sourceLocale === "es-MX"
        ? "ES"
        : "EN"

  if (misread) {
    englishResponse =
      sourceLocale === "en"
        ? {
          translations:
            texts.map(text => ({
              text,
              detected_source_language:
                "EN",
            })),
        }
        : await translateTexts({
          texts,
          targetLanguage:
            TARGET_LANGUAGES.en,
          sourceLanguage:
            deepLSourceLanguage,
        })
  }

  const [
    spanishResponse,
    portugueseResponse,
  ] = await Promise.all([
    translateTexts({
      texts,
      targetLanguage:
        TARGET_LANGUAGES.es,
      sourceLanguage:
        deepLSourceLanguage,
    }),

    translateTexts({
      texts,
      targetLanguage:
        TARGET_LANGUAGES.pt,
      sourceLanguage:
        deepLSourceLanguage,
    }),
  ])

  function buildFields(
    translatedTexts:
      DeepLTranslation[],
  ) {
    const translated = {
      ...fields,
    }

    keys.forEach(
      (key, index) => {
        translated[key as
          keyof TFields] =
          (
            translatedTexts[index]
              ?.text ?? ""
          ) as TFields[keyof TFields]
      },
    )

    return translated
  }

  const content = {
    en: buildFields(
      englishResponse.translations,
    ),

    es: buildFields(
      spanishResponse.translations,
    ),

    pt: buildFields(
      portugueseResponse.translations,
    ),
  }

  content[
    toContentLocale(
      sourceLocale,
    )
  ] = {
    ...fields,
  }

  return {
    sourceLocale,
    content,
  }
}
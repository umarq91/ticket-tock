// lib/translation/translationMaintenance.ts
//
// Run by /api/cron/translations every 30 minutes.
//
// 1. Retries translation for events and ticket tiers that were saved without
//    one (DeepL was down, the key was wrong, or the character limit was
//    reached). Creating an event never waits for this; it saves in the
//    promoter's language and this job fills in the other two.
// 2. Emails an alert when DeepL refuses requests, and an early warning when
//    80% of the DeepL character allowance is used. Each alert is sent at most
//    once a day.

import "server-only"

import { createResendClient } from "@/lib/resendClient"

import { currentLocale } from "@/i18n/config"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  isEmailDeliveryAllowed,
  withStagingLabel,
} from "@/lib/deployment/environment"
import {
  translateLocalizedFields,
  type SourceLocale,
} from "@/lib/translation/deepl"
import Event from "@/models/Event"
import TicketTier from "@/models/TicketTier"

// Items per run, so one run stays well inside the time limit and the
// character allowance isn't spent all at once.
const BATCH_SIZE = 10

// Give the create request time to finish before retrying it.
const MIN_AGE_MS =
  5 * 60 * 1000

const USAGE_WARNING_SHARE = 0.8

const ALERT_INTERVAL_MS =
  24 * 60 * 60 * 1000

// Who hears about translation problems. Defaults to Chad only.
const DEFAULT_ALERT_EMAILS = [
  "chad@tickettock.app",
]

const ALERT_COLLECTION =
  "system_alerts"

type ContentKey =
  | "es"
  | "en"
  | "pt"

function contentKey(
  locale: string | null | undefined,
): ContentKey {
  if (locale === "en") {
    return "en"
  }

  if (locale === "pt-BR") {
    return "pt"
  }

  return "es"
}

function sourceKeyFor(
  locale: SourceLocale,
): ContentKey {
  return contentKey(locale)
}

export interface TranslationMaintenanceSummary {
  eventsTranslated: number
  eventsFailed: number
  tiersTranslated: number
  tiersFailed: number
  stillPending: number
  usage: {
    used: number
    limit: number
  } | null
  alertsSent: string[]
}

async function retryEvents(
  errors: string[],
) {
  let translated = 0
  let failed = 0

  const events =
    await Event.find({
      translationStatus: {
        $in: [
          "pending",
          "failed",
        ],
      },
      createdAt: {
        $lte: new Date(
          Date.now() -
          MIN_AGE_MS,
        ),
      },
    })
      .select(
        "sourceLocale content translationStatus",
      )
      .sort({
        createdAt: 1,
      })
      .limit(BATCH_SIZE)

  for (const event of events) {
    const source =
      event.content?.[
        contentKey(
          event.sourceLocale,
        )
      ]

    if (!source?.title) {
      continue
    }

    try {
      const result =
        await translateLocalizedFields({
          title:
            source.title,
          summary:
            source.shortDescription ??
            "",
          description:
            source.description ??
            "",
        }, {
          sourceHint:
            event.sourceLocale,
        })

      const now =
        new Date()

      const sourceKey =
        sourceKeyFor(
          result.sourceLocale,
        )

      const content: Record<
        ContentKey,
        unknown
      > = {
        es: null,
        en: null,
        pt: null,
      }

      for (const key of [
        "es",
        "en",
        "pt",
      ] as const) {
        const fields =
          result.content[key]

        content[key] = {
          title:
            fields.title,
          shortDescription:
            fields.summary ||
            null,
          description:
            fields.description,
          translationSource:
            key === sourceKey
              ? "provider"
              : "machine",
          translationStatus:
            key === sourceKey
              ? "original"
              : "ready",
          updatedAt:
            now,
        }
      }

      await Event.updateOne(
        {
          _id: event._id,
          // Skip if the promoter edited it meanwhile.
          translationStatus:
            event.translationStatus,
        },
        {
          $set: {
            sourceLocale:
              result.sourceLocale,
            content,
            translationStatus:
              "complete",
          },
        },
      )

      translated++
    } catch (error) {
      failed++

      errors.push(
        error instanceof Error
          ? error.message
          : String(error),
      )

      // DeepL refusing one request means it will refuse the rest.
      break
    }
  }

  return {
    translated,
    failed,
  }
}

async function retryTiers(
  errors: string[],
) {
  let translated = 0
  let failed = 0

  const tiers =
    await TicketTier.find({
      translationStatus: {
        $in: [
          "pending",
          "failed",
        ],
      },
      createdAt: {
        $lte: new Date(
          Date.now() -
          MIN_AGE_MS,
        ),
      },
    })
      .select(
        "sourceLocale content translationStatus",
      )
      .sort({
        createdAt: 1,
      })
      .limit(BATCH_SIZE)

  for (const tier of tiers) {
    const source =
      tier.content?.[
        contentKey(
          tier.sourceLocale,
        )
      ]

    if (!source?.name) {
      continue
    }

    try {
      const result =
        await translateLocalizedFields({
          name:
            source.name,
          description:
            source.description ??
            "",
        }, {
          sourceHint:
            currentLocale(tier.sourceLocale) as SourceLocale,
        })

      await TicketTier.updateOne(
        {
          _id: tier._id,
          translationStatus:
            tier.translationStatus,
        },
        {
          $set: {
            sourceLocale:
              result.sourceLocale,
            content:
              result.content,
            translationStatus:
              "complete",
          },
        },
      )

      translated++
    } catch (error) {
      failed++

      errors.push(
        error instanceof Error
          ? error.message
          : String(error),
      )

      break
    }
  }

  return {
    translated,
    failed,
  }
}

async function countStillPending() {
  const [
    events,
    tiers,
  ] = await Promise.all([
    Event.countDocuments({
      translationStatus: {
        $in: [
          "pending",
          "failed",
        ],
      },
    }),
    TicketTier.countDocuments({
      translationStatus: {
        $in: [
          "pending",
          "failed",
        ],
      },
    }),
  ])

  return events + tiers
}

// DeepL's own usage counter: characters used and the plan's limit.
async function getDeepLUsage() {
  const apiKey =
    process.env.DEEPL_API_KEY

  if (!apiKey) {
    return null
  }

  const url =
    apiKey.endsWith(":fx")
      ? "https://api-free.deepl.com/v2/usage"
      : "https://api.deepl.com/v2/usage"

  try {
    const response =
      await fetch(url, {
        headers: {
          Authorization:
            `DeepL-Auth-Key ${apiKey}`,
        },
        cache: "no-store",
      })

    if (!response.ok) {
      return null
    }

    const data =
      (await response.json()) as {
        character_count?: number
        character_limit?: number
      }

    if (
      typeof data.character_count !== "number" ||
      typeof data.character_limit !== "number" ||
      data.character_limit <= 0
    ) {
      return null
    }

    return {
      used:
        data.character_count,
      limit:
        data.character_limit,
    }
  } catch {
    return null
  }
}

function alertRecipients() {
  const configured =
    process.env.TRANSLATION_ALERT_EMAILS?.trim()

  const addresses =
    configured
      ? configured
        .split(",")
        .map(value =>
          value.trim(),
        )
        .filter(Boolean)
      : DEFAULT_ALERT_EMAILS

  return addresses.filter(
    address =>
      isEmailDeliveryAllowed(
        address,
      ),
  )
}

// Sends an alert unless the same alert went out in the last 24 hours.
async function sendAlertOncePerDay({
  id,
  subject,
  lines,
}: {
  id: string
  subject: string
  lines: string[]
}) {
  const connection =
    await dbConnect()

  const collection =
    connection.connection.db?.collection<{
      _id: string
      lastSentAt: Date
    }>(ALERT_COLLECTION)

  if (!collection) {
    return false
  }

  const previous =
    await collection.findOne({
      _id: id,
    })

  if (
    previous &&
    Date.now() -
      previous.lastSentAt.getTime() <
      ALERT_INTERVAL_MS
  ) {
    return false
  }

  const recipients =
    alertRecipients()

  const apiKey =
    process.env.RESEND_API_KEY

  const from =
    process.env.EMAIL_FROM

  const fullSubject =
    withStagingLabel(
      `[Ticket-Tock] ${subject}`,
    )

  if (
    recipients.length === 0 ||
    !apiKey ||
    !from
  ) {
    console.warn(
      "Translation alert not emailed (no recipients or email settings):",
      {
        subject: fullSubject,
        lines,
      },
    )

    return false
  }

  const html =
    `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5">${
      lines
        .map(
          line =>
            `<p>${line
              .replaceAll("&", "&amp;")
              .replaceAll("<", "&lt;")
              .replaceAll(">", "&gt;")}</p>`,
        )
        .join("")
    }</div>`

  await createResendClient(apiKey).emails.send({
    from,
    to: recipients,
    subject: fullSubject,
    html,
    text: lines.join("\n\n"),
  })

  await collection.updateOne(
    {
      _id: id,
    },
    {
      $set: {
        lastSentAt:
          new Date(),
      },
    },
    {
      upsert: true,
    },
  )

  return true
}

export async function runTranslationMaintenance(): Promise<TranslationMaintenanceSummary> {
  await dbConnect()

  const errors: string[] = []

  const events =
    await retryEvents(errors)

  // If DeepL just refused, don't spend another request on tiers.
  const tiers =
    errors.length > 0
      ? {
        translated: 0,
        failed: 0,
      }
      : await retryTiers(errors)

  const stillPending =
    await countStillPending()

  const usage =
    await getDeepLUsage()

  const alertsSent: string[] = []

  if (errors.length > 0) {
    const sent =
      await sendAlertOncePerDay({
        id: "deepl-failing",
        subject:
          "Automatic translation is failing",
        lines: [
          "DeepL refused to translate Ticket-Tock content.",
          `${stillPending} event or ticket texts are waiting for translation. They show only in the language the promoter wrote them in until this is fixed.`,
          `DeepL said: ${errors[0]}`,
          "Usual causes: the DeepL character limit is used up (upgrade the plan at deepl.com), or the DEEPL_API_KEY setting in Vercel is wrong. Translation retries every 30 minutes once it's fixed.",
        ],
      })

    if (sent) {
      alertsSent.push("deepl-failing")
    }
  }

  if (
    usage &&
    usage.used >=
      usage.limit *
        USAGE_WARNING_SHARE
  ) {
    const percent =
      Math.floor(
        (usage.used /
          usage.limit) *
          100,
      )

    const sent =
      await sendAlertOncePerDay({
        id: "deepl-usage",
        subject:
          `DeepL translation allowance ${percent}% used`,
        lines: [
          `Ticket-Tock has used ${usage.used.toLocaleString("en-US")} of ${usage.limit.toLocaleString("en-US")} DeepL characters (${percent}%).`,
          "When it reaches 100%, new events stop being translated. Upgrade the DeepL API plan at deepl.com before then.",
        ],
      })

    if (sent) {
      alertsSent.push("deepl-usage")
    }
  }

  return {
    eventsTranslated:
      events.translated,
    eventsFailed:
      events.failed,
    tiersTranslated:
      tiers.translated,
    tiersFailed:
      tiers.failed,
    stillPending,
    usage,
    alertsSent,
  }
}

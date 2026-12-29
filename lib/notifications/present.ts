// lib/notifications/present.ts
//
// Turns a stored notification into the text people read, in their language.
// Messages can use the stored params, plus:
// - {somethingAt} is a readable date and time in the event's time zone;
// - {amount} is money, already formatted with its currency;
// - {hasNote} is "yes" or "no" for each param, for optional parts.
import "server-only"

import { createTranslator } from "next-intl"

import type { SupportedLocale } from "@/i18n/config"
import {
  NOTIFICATION_TYPES,
  notificationNamespace,
  type NotificationItem,
} from "@/lib/notifications/types"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import type { INotification, NotificationParams } from "@/models/Notification"

function readableParams(params: NotificationParams, locale: string) {
  const values: Record<string, string | number> = {}
  const timeZone = typeof params.timeZone === "string" ? params.timeZone : "America/Mexico_City"

  for (const [name, value] of Object.entries(params)) {
    values[`has${name[0].toUpperCase()}${name.slice(1)}`] = value === null || value === "" ? "no" : "yes"
    if (value === null) {
      values[name] = ""
    } else if (name.endsWith("At")) {
      values[name] = new Intl.DateTimeFormat(locale, {
        weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone,
      }).format(new Date(value))
    } else if (name === "amount" && typeof params.currency === "string") {
      values.amount = new Intl.NumberFormat(locale, {
        style: "currency", currency: params.currency, currencyDisplay: "code",
      }).format(toMajorUnits(Number(value), params.currency))
    } else {
      values[name] = value
    }
  }
  return values
}

type Translate = ((key: string, values?: Record<string, string | number>) => string) & {
  has(key: string): boolean
}

// Only these two files, instead of every text on the site.
async function loadTranslators(locale: SupportedLocale) {
  const files = await Promise.all([
    import(`../../messages/ui/noticesResale.${locale}.json`),
    import(`../../messages/ui/noticesPlatform.${locale}.json`),
  ])
  // The type names come from the catalogue, checked in scripts/test-notifications.mjs.
  return (["NoticesResale", "NoticesPlatform"] as const).map((namespace, index) =>
    createTranslator({ locale, namespace, messages: files[index].default }) as unknown as Translate)
}

export async function presentNotifications(
  rows: (INotification & { _id: { toString(): string } })[],
  locale: SupportedLocale,
): Promise<NotificationItem[]> {
  const [resale, platform] = await loadTranslators(locale)

  return rows.flatMap(row => {
    const info = NOTIFICATION_TYPES[row.type]
    // Written by a newer or older version of the site.
    if (!info) return []
    const t = notificationNamespace(row.type) === "NoticesResale" ? resale : platform
    const values = readableParams(row.params ?? {}, locale)
    return [{
      id: row._id.toString(),
      type: row.type,
      tone: info.tone,
      icon: info.icon,
      title: t(`${row.type}.title`, values),
      body: t(`${row.type}.body`, values),
      cta: t.has(`${row.type}.cta`) ? t(`${row.type}.cta`, values) : null,
      href: row.href,
      at: row.at.toISOString(),
      read: Boolean(row.readAt),
      action: row.action,
      dueAt: row.dueAt?.toISOString() ?? null,
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
    }]
  })
}

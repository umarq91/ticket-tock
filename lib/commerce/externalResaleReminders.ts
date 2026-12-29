// lib/commerce/externalResaleReminders.ts
//
// TockTrade, tickets from other apps: reminders to a buyer whose seller says
// the transfer is sent, to confirm receiving it or report a problem. One
// when the seller taps "sent", one shortly before the event. Each is
// recorded on the order before it is sent (lib/commerce/externalOrderRules.ts),
// so a rerun of the job, or the job and the "sent" button at the same
// moment, never send it twice. A reminder that fails to send is logged and
// not retried: better one missing than duplicates.
//
// Orders marked sent before the confirmation rule get no reminders.

import "server-only"

import {
  getTranslations,
} from "next-intl/server"

import {
  buyerReminderFilter,
  type BuyerReminderKind,
} from "@/lib/commerce/externalOrderRules"
import { listingTimeZone } from "@/lib/commerce/resaleMarkets"
import {
  otherAppPlatformName,
} from "@/lib/commerce/otherAppPlatforms"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  sendOtherAppConfirmReminderEmail,
  type EmailLocale,
} from "@/lib/email"
import {
  sendPushNotification,
} from "@/lib/notifications/sendPushNotification"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"
import User from "@/models/User"

// No language is stored per customer: go by the market of the currency
// (as the TockCredit reminders do).
function localeForCurrency(
  currency: string,
): EmailLocale {
  if (currency === "BRL") {
    return "pt-BR"
  }

  if (
    ["CLP", "MXN", "PEN", "ARS", "COP"].includes(
      currency,
    )
  ) {
    return "es"
  }

  return "en"
}

function applicationUrl() {
  return (
    process.env.APP_URL ??
    process.env.NEXT_PUBLIC_APP_URL ??
    ""
  ).replace(/\/+$/, "")
}

// Claims the reminder (writes its time) and, if this call got it, sends it.
// Returns true when this call sent it.
export async function sendBuyerReminder(
  kind: BuyerReminderKind,
  orderId: unknown,
  now = new Date(),
) {
  await dbConnect()

  const order =
    await ExternalResaleOrder.findOneAndUpdate(
      buyerReminderFilter(
        kind,
        now,
        orderId,
      ),
      {
        $set:
          kind === "sent"
            ? {
              sentReminderAt:
                now,
            }
            : {
              eventReminderAt:
                now,
            },
      },
      {
        new: true,
      },
    )
      .lean()

  if (!order) {
    return false
  }

  const [buyer, listing] =
    await Promise.all([
      User.findById(order.buyerId)
        .select("name email")
        .lean(),
      ExternalResaleListing.findById(
        order.listingId,
      )
        .select("platform platformName event.name event.timeZone")
        .lean(),
    ])

  const locale =
    localeForCurrency(
      order.currency,
    )

  const t =
    await getTranslations({
      locale,
      namespace:
        "Emails.otherAppConfirmReminder",
    })

  const eventName =
    listing?.event?.name ?? ""

  const platform =
    otherAppPlatformName(
      listing?.platform,
      listing?.platformName,
    ) ||
    t("ticketApp")

  const path =
    `/resale/other-app-tickets?order=${order._id.toString()}`

  if (buyer?.email) {
    try {
      await sendOtherAppConfirmReminderEmail({
        email:
          buyer.email,
        name:
          buyer.name ?? "",
        locale,
        kind,
        eventName,
        platform,
        eventStartsAt:
          order.eventStartsAt,
        timeZone: listingTimeZone(listing?.event),
        orderUrl:
          `${applicationUrl()}${path}`,
      })
    } catch (error) {
      console.error(
        "TockTrade confirmation reminder email failed:",
        order._id.toString(),
        error,
      )
    }
  }

  try {
    await sendPushNotification({
      userId:
        order.buyerId.toString(),
      title:
        t(`${kind}.pushTitle`, {
          event: eventName,
        }),
      body:
        t(`${kind}.pushBody`, {
          platform,
        }),
      url:
        path,
      tag:
        `other-app-confirm-${order._id.toString()}`,
    })
  } catch (error) {
    console.error(
      "TockTrade confirmation reminder push failed:",
      order._id.toString(),
      error,
    )
  }

  return true
}

// The scheduled job: every reminder that is due. Returns how many were sent.
export async function sendDueBuyerReminders(
  now = new Date(),
) {
  await dbConnect()

  let sent = 0

  for (const kind of [
    "sent",
    "event",
  ] as const) {
    const due =
      await ExternalResaleOrder.find(
        buyerReminderFilter(
          kind,
          now,
        ),
      )
        .select("_id")
        .limit(100)
        .lean()

    for (const order of due) {
      if (
        await sendBuyerReminder(
          kind,
          order._id,
          now,
        )
      ) {
        sent += 1
      }
    }
  }

  return sent
}

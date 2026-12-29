// lib/pricing/tockCreditReminders.ts
//
// Thirty days before TockCredit expires (12 months after it was earned), the
// customer gets one email: how much is waiting and the date to use it by.
// Run daily by app/api/cron/tockcredit-reminders/route.ts.

import { Types } from "mongoose"

import { dbConnect } from "@/lib/dbConnect"
import { syncNotifications } from "@/lib/notifications/sync"
import {
  sendTockCreditExpiryEmail,
  type EmailLocale,
} from "@/lib/email"
import {
  CREDIT_REMINDER_DAYS,
  CREDIT_VALID_MONTHS,
  creditExpiresAt,
} from "@/lib/pricing/tockCreditRules"
import {
  getCreditEntries,
  isSpendable,
} from "@/lib/pricing/tockCreditSpending"
import TockCredit from "@/models/TockCredit"
import User from "@/models/User"
import type { CommerceCurrency } from "@/types/commerce"

// No language is stored per customer: go by the market of the currency.
function localeForCurrency(
  currency: CommerceCurrency,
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

export async function sendDueTockCreditReminders(
  now = new Date(),
) {
  await dbConnect()

  const reminderUntil =
    new Date(
      now.getTime() +
        CREDIT_REMINDER_DAYS * 24 * 60 * 60 * 1000,
    )

  // Earned long enough ago to expire within the reminder window (a day of
  // slack either side; the exact expiry is checked below).
  const earnedAfter =
    new Date(now.getTime())

  earnedAfter.setUTCMonth(
    earnedAfter.getUTCMonth() -
      CREDIT_VALID_MONTHS,
  )

  earnedAfter.setUTCDate(
    earnedAfter.getUTCDate() - 1,
  )

  const due =
    await TockCredit.find({
      expiryReminderSentAt: null,
      createdAt: {
        $gt: earnedAfter,
      },
    })
      .select("_id userId createdAt")
      .lean()

  const dueByUser =
    new Map<string, Types.ObjectId[]>()

  for (const credit of due) {
    const expiresAt =
      creditExpiresAt(credit.createdAt)

    if (
      expiresAt <= now ||
      expiresAt > reminderUntil
    ) {
      continue
    }

    const key =
      credit.userId.toString()

    dueByUser.set(key, [
      ...(dueByUser.get(key) ?? []),
      credit._id,
    ])
  }

  let sent = 0

  for (const [userId, creditIds] of dueByUser) {
    const dueIds =
      new Set(
        creditIds.map((id) => id.toString()),
      )

    const entries =
      (await getCreditEntries(userId)).filter(
        (entry) =>
          dueIds.has(entry.creditId) &&
          isSpendable(entry, now),
      )

    const byCurrency =
      new Map<
        CommerceCurrency,
        { amount: number; expiresAt: Date }
      >()

    for (const entry of entries) {
      const total =
        byCurrency.get(entry.currency)

      byCurrency.set(entry.currency, {
        amount:
          (total?.amount ?? 0) + entry.remaining,
        expiresAt:
          total && total.expiresAt < entry.expiresAt
            ? total.expiresAt
            : entry.expiresAt,
      })
    }

    const user =
      byCurrency.size > 0
        ? await User.findById(userId)
          .select("name email")
          .lean()
        : null

    let delivered =
      byCurrency.size === 0

    if (user?.email) {
      delivered = true

      for (const [currency, total] of byCurrency) {
        try {
          await sendTockCreditExpiryEmail({
            email: user.email,
            name: user.name ?? "",
            currency,
            amount: total.amount,
            expiresAt: total.expiresAt,
            locale:
              localeForCurrency(currency),
          })

          sent += 1
        } catch (error) {
          delivered = false

          console.error(
            "TockCredit reminder email failed:",
            error,
          )
        }
      }
    } else if (byCurrency.size > 0) {
      // No address to write to: nothing more to try.
      delivered = true
    }

    await syncNotifications("tock_credit", userId)

    // Spent, refunded or not reachable also count as done: one reminder
    // per credit, never again. A failed send is tried again tomorrow.
    if (delivered) {
      await TockCredit.updateMany(
        {
          _id: { $in: creditIds },
          expiryReminderSentAt: null,
        },
        {
          $set: {
            expiryReminderSentAt: now,
          },
        },
      )
    }
  }

  return {
    checked: dueByUser.size,
    sent,
  }
}

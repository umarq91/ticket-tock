// lib/email.ts

import "server-only"

import {
  EMAIL_BRAND_HEADER,
  EMAIL_BRAND_HEADER_KEPT,
  EMAIL_LOGO_ATTACHMENTS,
  darkEmailDocument,
  emailImageAttachment,
  emailImageTag,
  keepBackground,
  keepText,
  uniqueMarker,
} from "@/lib/emailBrand"

import {
  getLocale,
  getTranslations,
} from "next-intl/server"
import { createResendClient } from "@/lib/resendClient"

import {
  OTHER_APP_TIME_ZONE,
} from "@/lib/commerce/otherAppPlatforms"
import {
  toMajorUnits,
} from "@/lib/pricing/currencyUnits"
import {
  isEmailDeliveryAllowed,
  maskEmailAddress,
  withStagingLabel,
} from "@/lib/deployment/environment"

export type EmailLocale =
  | "en"
  | "es"
  | "pt-BR"

/** The visitor's language, for an email they asked for themselves. */
export async function requestEmailLocale(): Promise<EmailLocale> {
  const locale =
    await getLocale()

  return locale === "en" || locale === "pt-BR"
    ? locale
    : "es"
}

interface SendPasswordResetEmailInput {
  email: string
  name: string
  resetUrl: string
  locale: EmailLocale
}

interface SendVerificationEmailInput {
  email: string
  name: string
  verificationUrl: string
  locale: EmailLocale
}

function escapeHtml(
  value: string,
) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll(
      '"',
      "&quot;",
    )
    .replaceAll(
      "'",
      "&#039;",
    )
}

function getEmailClient() {
  const apiKey =
    process.env.RESEND_API_KEY

  const from =
    process.env.EMAIL_FROM

  if (!apiKey) {
    throw new Error(
      "RESEND_API_KEY is not configured",
    )
  }

  if (!from) {
    throw new Error(
      "EMAIL_FROM is not configured",
    )
  }

  return {
    resend:
      createResendClient(apiKey),
    from,
  }
}

export async function sendPasswordResetEmail({
  email,
  name,
  resetUrl,
  locale,
}: SendPasswordResetEmailInput) {
  const deliveryMode =
    process.env
      .EMAIL_DELIVERY_MODE

  if (
    process.env.NODE_ENV !==
      "production" &&
    deliveryMode === "console"
  ) {
    console.log(
      "Password reset URL:",
      resetUrl,
    )

    return
  }

  // Staging only sends to STAGING_EMAIL_ALLOWLIST. Always allowed on live.
  if (!isEmailDeliveryAllowed(email)) {
    console.warn(
      "Staging: skipped password reset email to a non-allowlisted address:",
      maskEmailAddress(email),
    )

    return
  }

  const t =
    await getTranslations({
      locale,
      namespace:
        "Emails.passwordReset",
    })

  const {
    resend,
    from,
  } = getEmailClient()

  const safeName =
    escapeHtml(name)

  const safeResetUrl =
    escapeHtml(resetUrl)

  const safeGreeting =
    escapeHtml(
      t("greeting", {
        name: safeName,
      }),
    )

  const safeDescription =
    escapeHtml(
      t("description"),
    )

  const safeIgnoreNotice =
    escapeHtml(
      t("ignoreNotice"),
    )

  const {
    error,
  } =
    await resend.emails.send({
      attachments:
        EMAIL_LOGO_ATTACHMENTS,
      from,
      to: email,
      subject:
        withStagingLabel(
          t("subject"),
        ),
      html: `
        <div style="background:#08090b;padding:40px 20px;font-family:Arial,sans-serif;color:#ffffff;">
          <div style="max-width:560px;margin:0 auto;background:#111316;border:1px solid #25282c;border-radius:18px;padding:32px;">
            ${EMAIL_BRAND_HEADER}

            <h1 style="font-size:24px;margin:0 0 16px;">
              ${escapeHtml(
                t("title"),
              )}
            </h1>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${safeGreeting}
            </p>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${safeDescription}
            </p>

            <a
              href="${safeResetUrl}"
              style="display:inline-block;margin:20px 0;background:#c7ff1a;color:#000000;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:999px;"
            >
              ${escapeHtml(
                t("action"),
              )}
            </a>

            <p style="color:#777777;font-size:13px;line-height:1.6;">
              ${safeIgnoreNotice}
            </p>
          </div>
        </div>
      `,
    })

  if (error) {
    throw new Error(
      error.message,
    )
  }
}

export async function sendVerificationEmail({
  email,
  name,
  verificationUrl,
  locale,
}: SendVerificationEmailInput) {
  const deliveryMode =
    process.env
      .EMAIL_DELIVERY_MODE

  if (
    process.env.NODE_ENV !==
      "production" &&
    deliveryMode === "console"
  ) {
    console.log(
      "Email verification URL:",
      verificationUrl,
    )

    return
  }

  // Staging only sends to STAGING_EMAIL_ALLOWLIST. Always allowed on live.
  if (!isEmailDeliveryAllowed(email)) {
    console.warn(
      "Staging: skipped verification email to a non-allowlisted address:",
      maskEmailAddress(email),
    )

    return
  }

  const t =
    await getTranslations({
      locale,
      namespace:
        "Emails.verification",
    })

  const {
    resend,
    from,
  } = getEmailClient()

  const safeName =
    escapeHtml(name)

  const safeVerificationUrl =
    escapeHtml(
      verificationUrl,
    )

  const safeGreeting =
    escapeHtml(
      t("greeting", {
        name: safeName,
      }),
    )

  const safeDescription =
    escapeHtml(
      t("description"),
    )

  const safeIgnoreNotice =
    escapeHtml(
      t("ignoreNotice"),
    )

  const {
    error,
  } =
    await resend.emails.send({
      attachments:
        EMAIL_LOGO_ATTACHMENTS,
      from,
      to: email,
      subject:
        withStagingLabel(
          t("subject"),
        ),
      html: `
        <div style="background:#08090b;padding:40px 20px;font-family:Arial,sans-serif;color:#ffffff;">
          <div style="max-width:560px;margin:0 auto;background:#111316;border:1px solid #25282c;border-radius:18px;padding:32px;">
            ${EMAIL_BRAND_HEADER}

            <h1 style="font-size:24px;margin:0 0 16px;">
              ${escapeHtml(
                t("title"),
              )}
            </h1>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${safeGreeting}
            </p>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${safeDescription}
            </p>

            <a
              href="${safeVerificationUrl}"
              style="display:inline-block;margin:20px 0;background:#c7ff1a;color:#000000;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:999px;"
            >
              ${escapeHtml(
                t("action"),
              )}
            </a>

            <p style="color:#777777;font-size:13px;line-height:1.6;">
              ${safeIgnoreNotice}
            </p>
          </div>
        </div>
      `,
    })

  if (error) {
    throw new Error(
      error.message,
    )
  }
}
interface SendEventCancelledEmailInput {
  email: string
  name: string
  eventTitle: string
  reason: string
  locale: EmailLocale
}

export async function sendEventCancelledEmail({
  email,
  name,
  eventTitle,
  reason,
  locale,
}: SendEventCancelledEmailInput) {
  // Staging only sends to STAGING_EMAIL_ALLOWLIST. Always allowed on live.
  if (!isEmailDeliveryAllowed(email)) {
    console.warn(
      "Staging: skipped event cancellation email to a non-allowlisted address:",
      maskEmailAddress(email),
    )

    return
  }

  const t =
    await getTranslations({
      locale,
      namespace:
        "Emails.eventCancelled",
    })

  const {
    resend,
    from,
  } = getEmailClient()

  const appUrl =
    (process.env.NEXT_PUBLIC_APP_URL ?? "")
      .replace(/\/$/, "")

  const {
    error,
  } =
    await resend.emails.send({
      attachments:
        EMAIL_LOGO_ATTACHMENTS,
      from,
      to: email,
      subject:
        withStagingLabel(
          t("subject", {
            event: eventTitle,
          }),
        ),
      html: `
        <div style="background:#08090b;padding:40px 20px;font-family:Arial,sans-serif;color:#ffffff;">
          <div style="max-width:560px;margin:0 auto;background:#111316;border:1px solid #25282c;border-radius:18px;padding:32px;">
            ${EMAIL_BRAND_HEADER}

            <h1 style="font-size:24px;margin:0 0 16px;">
              ${escapeHtml(
                t("title", {
                  event: eventTitle,
                }),
              )}
            </h1>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${escapeHtml(
                t("greeting", {
                  name,
                }),
              )}
            </p>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${escapeHtml(
                t("description", {
                  event: eventTitle,
                }),
              )}
            </p>

            ${
              reason
                ? `<p style="color:#a6a6a6;line-height:1.6;"><strong style="color:#ffffff;">${escapeHtml(
                  t("reasonLabel"),
                )}</strong> ${escapeHtml(reason)}</p>`
                : ""
            }

            <p style="color:#ffffff;line-height:1.6;">
              ${escapeHtml(
                t("refundNotice"),
              )}
            </p>

            ${
              appUrl
                ? `<a href="${escapeHtml(
                  `${appUrl}/tickets`,
                )}" style="display:inline-block;margin:20px 0;background:#c7ff1a;color:#000000;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:999px;">${escapeHtml(
                  t("action"),
                )}</a>`
                : ""
            }

            <p style="color:#777777;font-size:13px;line-height:1.6;">
              ${escapeHtml(
                t("help"),
              )}
            </p>
          </div>
        </div>
      `,
    })

  if (error) {
    throw new Error(
      error.message,
    )
  }
}

interface SendEventRescheduledEmailInput {
  email: string
  name: string
  eventTitle: string
  newDate: string
  venueName: string
  locale: EmailLocale
}

export async function sendEventRescheduledEmail({
  email,
  name,
  eventTitle,
  newDate,
  venueName,
  locale,
}: SendEventRescheduledEmailInput) {
  // Staging only sends to STAGING_EMAIL_ALLOWLIST. Always allowed on live.
  if (!isEmailDeliveryAllowed(email)) {
    console.warn(
      "Staging: skipped event date change email to a non-allowlisted address:",
      maskEmailAddress(email),
    )

    return
  }

  const t =
    await getTranslations({
      locale,
      namespace:
        "Emails.eventRescheduled",
    })

  const {
    resend,
    from,
  } = getEmailClient()

  const appUrl =
    (process.env.NEXT_PUBLIC_APP_URL ?? "")
      .replace(/\/$/, "")

  const {
    error,
  } =
    await resend.emails.send({
      attachments:
        EMAIL_LOGO_ATTACHMENTS,
      from,
      to: email,
      subject:
        withStagingLabel(
          t("subject", {
            event: eventTitle,
          }),
        ),
      html: `
        <div style="background:#08090b;padding:40px 20px;font-family:Arial,sans-serif;color:#ffffff;">
          <div style="max-width:560px;margin:0 auto;background:#111316;border:1px solid #25282c;border-radius:18px;padding:32px;">
            ${EMAIL_BRAND_HEADER}

            <h1 style="font-size:24px;margin:0 0 16px;">
              ${escapeHtml(
                t("title", {
                  event: eventTitle,
                }),
              )}
            </h1>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${escapeHtml(
                t("greeting", {
                  name,
                }),
              )}
            </p>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${escapeHtml(
                t("description", {
                  event: eventTitle,
                }),
              )}
            </p>

            <div style="margin:20px 0;padding:16px 18px;border:2px solid #c7ff1a;border-radius:14px;">
              <div style="color:#c7ff1a;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">
                ${escapeHtml(t("newDateLabel"))}
              </div>
              <div style="color:#ffffff;font-size:18px;font-weight:700;margin-top:6px;">
                ${escapeHtml(newDate)}
              </div>
              ${
                venueName
                  ? `<div style="color:#a6a6a6;margin-top:4px;">${escapeHtml(venueName)}</div>`
                  : ""
              }
            </div>

            <p style="color:#ffffff;line-height:1.6;">
              ${escapeHtml(t("ticketsValid"))}
            </p>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${escapeHtml(t("refundOption"))}
            </p>

            ${
              appUrl
                ? `<a href="${escapeHtml(
                  `${appUrl}/tickets`,
                )}" style="display:inline-block;margin:20px 0;background:#c7ff1a;color:#000000;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:999px;">${escapeHtml(
                  t("action"),
                )}</a>`
                : ""
            }
          </div>
        </div>
      `,
    })

  if (error) {
    throw new Error(
      error.message,
    )
  }
}

interface SendCancellationRequestEmailInput {
  email: string
  name: string
  eventId: string
  eventTitle: string
  reason: string
}

// Sent to TicketTock admins when a promoter asks to cancel an event that has
// sales. Internal, so English only.
export async function sendCancellationRequestEmail({
  email,
  name,
  eventId,
  eventTitle,
  reason,
}: SendCancellationRequestEmailInput) {
  if (!isEmailDeliveryAllowed(email)) {
    console.warn(
      "Staging: skipped cancellation request email to a non-allowlisted address:",
      maskEmailAddress(email),
    )

    return
  }

  const {
    resend,
    from,
  } = getEmailClient()

  const appUrl =
    (process.env.NEXT_PUBLIC_APP_URL ?? "")
      .replace(/\/$/, "")

  const reviewUrl =
    `${appUrl}/dashboard/events/${encodeURIComponent(eventId)}/edit`

  const {
    error,
  } =
    await resend.emails.send({
      attachments:
        EMAIL_LOGO_ATTACHMENTS,
      from,
      to: email,
      subject:
        withStagingLabel(
          `Cancellation request: ${eventTitle}`,
        ),
      html: `
        <div style="background:#08090b;padding:40px 20px;font-family:Arial,sans-serif;color:#ffffff;">
          <div style="max-width:560px;margin:0 auto;background:#111316;border:1px solid #25282c;border-radius:18px;padding:32px;">
            ${EMAIL_BRAND_HEADER}

            <h1 style="font-size:24px;margin:0 0 16px;">
              A promoter wants to cancel ${escapeHtml(eventTitle)}
            </h1>

            <p style="color:#a6a6a6;line-height:1.6;">
              Hi ${escapeHtml(name || "there")}, ticket sales for this event are paused. Nothing has been refunded yet: review the refund total and approve or reject the request.
            </p>

            <p style="color:#a6a6a6;line-height:1.6;"><strong style="color:#ffffff;">Reason:</strong> ${escapeHtml(reason)}</p>

            ${
              appUrl
                ? `<a href="${escapeHtml(reviewUrl)}" style="display:inline-block;margin:20px 0;background:#ff65d8;color:#000000;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:999px;">Review the request</a>`
                : ""
            }
          </div>
        </div>
      `,
    })

  if (error) {
    throw new Error(
      error.message,
    )
  }
}

interface SendTeamInviteEmailInput {
  email: string
  inviterName: string
  teamName: string
  // manager | marketing | door | readonly: picks the coloured role badge.
  role: "manager" | "marketing" | "door" | "readonly"
  roleLabel: string
  inviteUrl: string
  locale: EmailLocale
}

// Invite to a promoter's team (Cantina build list item 6).
// Returns false when no email went out on purpose (local console mode, or a
// test-site address that isn't allowlisted), so the owner is told to share the link.
export async function sendTeamInviteEmail({
  email,
  inviterName,
  teamName,
  role,
  roleLabel,
  inviteUrl,
  locale,
}: SendTeamInviteEmailInput) {
  if (
    process.env.NODE_ENV !==
      "production" &&
    process.env
      .EMAIL_DELIVERY_MODE ===
      "console"
  ) {
    console.log(
      "Team invite URL:",
      inviteUrl,
    )

    return false
  }

  // Staging only sends to STAGING_EMAIL_ALLOWLIST. Always allowed on live.
  if (!isEmailDeliveryAllowed(email)) {
    console.warn(
      "Staging: skipped team invite email to a non-allowlisted address:",
      maskEmailAddress(email),
    )

    return false
  }

  const t =
    await getTranslations({
      // Message files are named es-MX.
      locale:
        locale === "es"
          ? "es-MX"
          : locale,
      namespace:
        "Emails.teamInvite",
    })

  // The lime button is an image in the reader's language (Gmail's dark
  // mode re-colours text and buttons, never images).
  const imageLocale =
    locale === "es"
      ? "es"
      : locale === "pt-BR"
        ? "pt"
        : "en"

  const buttonImage =
    `invite-${imageLocale}` as const

  // The role as a coloured badge (an image for the same reason).
  const roleImage =
    `role-${role}-${imageLocale}` as const

  const {
    resend,
    from,
  } = getEmailClient()

  const values = {
    inviter:
      inviterName,
    team:
      teamName,
    role:
      roleLabel,
  }

  const {
    error,
  } =
    await resend.emails.send({
      attachments: [
        ...EMAIL_LOGO_ATTACHMENTS,
        emailImageAttachment("wordmark"),
        emailImageAttachment(buttonImage),
        emailImageAttachment(roleImage),
      ],
      from,
      to: email,
      subject:
        withStagingLabel(
          t("subject", values),
        ),
      html: darkEmailDocument(`
        <div style="${keepBackground("#08090b")}padding:40px 20px;font-family:Arial,sans-serif;color:#ffffff;">
          <div style="max-width:560px;margin:0 auto;${keepBackground("#2b3036")}border-radius:19px;padding:1px;">
          <div style="${keepBackground("#111316")}border-radius:18px;padding:32px;">
            ${EMAIL_BRAND_HEADER_KEPT}

            <h1 style="font-size:24px;margin:0 0 16px;color:#ffffff;">
              ${keepText(
                escapeHtml(
                  t("title", values),
                ),
              )}
            </h1>

            <div style="color:#d0d0d0;line-height:1.6;font-size:16px;">
              ${keepText(
                escapeHtml(
                  t("description", values),
                ),
              )}
            </div>

            <div style="margin:18px 0 0;">
              ${emailImageTag(
                roleImage,
                escapeHtml(roleLabel),
              )}
            </div>

            ${uniqueMarker()}
            <a
              href="${escapeHtml(inviteUrl)}"
              style="display:inline-block;margin:24px 0;text-decoration:none;"
            >
              ${emailImageTag(
                buttonImage,
                escapeHtml(
                  t("action"),
                ),
              )}
            </a>

            <div style="color:#a6a6a6;font-size:13px;line-height:1.6;">
              ${keepText(
                escapeHtml(
                  t("ownLogin"),
                ),
              )}
              ${uniqueMarker()}
            </div>
          </div>
          </div>
        </div>
      `),
    })

  if (error) {
    throw new Error(
      error.message,
    )
  }
}

interface SendTockCreditExpiryEmailInput {
  email: string
  name: string
  currency: string
  // Smallest currency unit.
  amount: number
  expiresAt: Date
  locale: EmailLocale
}

// Thirty days before TockCredit expires (lib/pricing/tockCreditReminders.ts).
export async function sendTockCreditExpiryEmail({
  email,
  name,
  currency,
  amount,
  expiresAt,
  locale,
}: SendTockCreditExpiryEmailInput) {
  // Staging only sends to STAGING_EMAIL_ALLOWLIST. Always allowed on live.
  if (!isEmailDeliveryAllowed(email)) {
    console.warn(
      "Staging: skipped TockCredit reminder email to a non-allowlisted address:",
      maskEmailAddress(email),
    )

    return
  }

  const t =
    await getTranslations({
      locale,
      namespace:
        "Emails.tockCreditExpiry",
    })

  const intlLocale =
    locale === "es"
      ? "es-MX"
      : locale

  const money =
    new Intl.NumberFormat(
      intlLocale,
      {
        style: "currency",
        currencyDisplay: "code",
        currency,
        maximumFractionDigits:
          currency === "CLP" ? 0 : 2,
      },
    ).format(
      toMajorUnits(amount, currency),
    )

  const date =
    new Intl.DateTimeFormat(
      intlLocale,
      {
        day: "numeric",
        month: "long",
        year: "numeric",
        timeZone: "UTC",
      },
    ).format(expiresAt)

  const {
    resend,
    from,
  } = getEmailClient()

  const appUrl =
    (process.env.NEXT_PUBLIC_APP_URL ?? "")
      .replace(/\/$/, "")

  const {
    error,
  } =
    await resend.emails.send({
      attachments:
        EMAIL_LOGO_ATTACHMENTS,
      from,
      to: email,
      subject:
        withStagingLabel(
          t("subject"),
        ),
      html: `
        <div style="background:#08090b;padding:40px 20px;font-family:Arial,sans-serif;color:#ffffff;">
          <div style="max-width:560px;margin:0 auto;background:#111316;border:1px solid #25282c;border-radius:18px;padding:32px;">
            ${EMAIL_BRAND_HEADER}

            <h1 style="font-size:24px;margin:0 0 16px;">
              ${escapeHtml(
                t("title", {
                  amount: money,
                }),
              )}
            </h1>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${escapeHtml(
                t("greeting", {
                  name,
                }),
              )}
            </p>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${escapeHtml(
                t("description", {
                  date,
                }),
              )}
            </p>

            <div style="margin:20px 0;padding:16px 18px;border:2px solid #c7ff1a;border-radius:14px;">
              <div style="color:#c7ff1a;font-size:12px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">
                ${escapeHtml(t("useByLabel"))}
              </div>
              <div style="color:#ffffff;font-size:18px;font-weight:700;margin-top:6px;">
                ${escapeHtml(date)}
              </div>
            </div>

            ${
              appUrl
                ? `<a href="${escapeHtml(
                  `${appUrl}/events`,
                )}" style="display:inline-block;margin:20px 0;background:#c7ff1a;color:#000000;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:999px;">${escapeHtml(
                  t("action"),
                )}</a>`
                : ""
            }
          </div>
        </div>
      `,
    })

  if (error) {
    throw new Error(
      error.message,
    )
  }
}

interface SendOtherAppConfirmReminderEmailInput {
  email: string
  name: string
  locale: EmailLocale
  // "sent": the seller just said they sent it. "event": the event is soon.
  kind:
    | "sent"
    | "event"
  eventName: string
  platform: string
  eventStartsAt: Date
  timeZone?: string
  orderUrl: string
}

// TockTrade, ticket from another app: the seller says they've sent the
// transfer, and the buyer hasn't confirmed or reported a problem yet. The
// money stays held; nothing is refunded or paid automatically.
export async function sendOtherAppConfirmReminderEmail({
  email,
  name,
  locale,
  kind,
  eventName,
  platform,
  eventStartsAt,
  timeZone = OTHER_APP_TIME_ZONE,
  orderUrl,
}: SendOtherAppConfirmReminderEmailInput) {
  // Staging only sends to STAGING_EMAIL_ALLOWLIST. Always allowed on live.
  if (!isEmailDeliveryAllowed(email)) {
    console.warn(
      "Staging: skipped TockTrade confirmation reminder to a non-allowlisted address:",
      maskEmailAddress(email),
    )

    return
  }

  const t =
    await getTranslations({
      locale,
      namespace:
        "Emails.otherAppConfirmReminder",
    })

  const intlLocale =
    locale === "es"
      ? "es-MX"
      : locale

  // The event's own time zone, as on the website.
  const when =
    new Intl.DateTimeFormat(
      intlLocale,
      {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      },
    ).format(eventStartsAt)

  const {
    resend,
    from,
  } = getEmailClient()

  const {
    error,
  } =
    await resend.emails.send({
      attachments:
        EMAIL_LOGO_ATTACHMENTS,
      from,
      to: email,
      subject:
        withStagingLabel(
          t(`${kind}.subject`, {
            event: eventName,
          }),
        ),
      html: `
        <div style="background:#08090b;padding:40px 20px;font-family:Arial,sans-serif;color:#ffffff;">
          <div style="max-width:560px;margin:0 auto;background:#111316;border:1px solid #25282c;border-radius:18px;padding:32px;">
            ${EMAIL_BRAND_HEADER}

            <h1 style="font-size:24px;margin:0 0 16px;">
              ${escapeHtml(
                t(`${kind}.title`, {
                  event: eventName,
                }),
              )}
            </h1>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${escapeHtml(
                t("greeting", {
                  name,
                }),
              )}
            </p>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${escapeHtml(
                t(`${kind}.description`, {
                  event: eventName,
                  platform,
                  when,
                }),
              )}
            </p>

            <p style="color:#a6a6a6;line-height:1.6;">
              ${escapeHtml(
                t("held"),
              )}
            </p>

            <a href="${escapeHtml(
              orderUrl,
            )}" style="display:inline-block;margin:20px 0;background:#c7ff1a;color:#000000;text-decoration:none;font-weight:700;padding:13px 22px;border-radius:999px;">${escapeHtml(
              t("action"),
            )}</a>
          </div>
        </div>
      `,
    })

  if (error) {
    throw new Error(
      error.message,
    )
  }
}

// Transactional order notices; retry with the same provider idempotency key.
// A skipped staging recipient is deliberately NOT marked notified.
// Local development without real email: the notice is printed instead, and
// counts as delivered so the whole sale can be tested.
const CONSOLE_NOTICE_PREFIX = "console:"

function printsOrderNotices() {
  return process.env.NODE_ENV !== "production" && process.env.EMAIL_DELIVERY_MODE === "console"
}

export async function sendExternalOrderNoticeEmail(input: {
  email: string; subject: string; lines: string[]; orderUrl: string; idempotencyKey: string
}) {
  if (printsOrderNotices()) {
    console.log("Order notice:", input.subject, input.orderUrl)
    return `${CONSOLE_NOTICE_PREFIX}${input.idempotencyKey}`
  }
  if (!isEmailDeliveryAllowed(input.email)) throw new Error("order_notice_recipient_not_allowed")
  const { resend, from } = getEmailClient()
  const { data, error } = await resend.emails.send({
    from, to: input.email, subject: withStagingLabel(input.subject),
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto">${EMAIL_BRAND_HEADER}
      <h2>${escapeHtml(input.subject)}</h2>
      ${input.lines.map(line => `<p>${escapeHtml(line)}</p>`).join("")}
      <a href="${escapeHtml(input.orderUrl)}">Ticket-Tock · Ver pedido / View order</a></div>`,
    attachments: EMAIL_LOGO_ATTACHMENTS,
  }, { idempotencyKey: input.idempotencyKey })
  if (error || !data?.id) throw new Error(error?.message ?? "order_notice_id_missing")
  return data.id
}

export async function getExternalOrderNoticeDelivery(emailId: string) {
  if (printsOrderNotices() && emailId.startsWith(CONSOLE_NOTICE_PREFIX)) return "delivered"
  const { resend } = getEmailClient()
  const { data, error } = await resend.emails.get(emailId)
  if (error || !data) throw new Error(error?.message ?? "order_notice_status_missing")
  return data.last_event
}

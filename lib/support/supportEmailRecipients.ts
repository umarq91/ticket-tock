// lib/support/supportEmailRecipients.ts
//
// Who receives support-ticket notification emails.
//
// - SUPPORT_NOTIFICATION_EMAILS set: exactly those recipients.
// - Not set on live: Dan and Chad (unchanged behaviour).
// - Not set on staging (DEPLOY_ENV=staging): nobody.
//
// On staging, recipients must also be on STAGING_EMAIL_ALLOWLIST.

import {
  isEmailDeliveryAllowed,
  isStagingDeployment,
  maskEmailAddress,
} from "@/lib/deployment/environment"

export interface SupportEmailRecipient {
  name: string
  email: string
}

// Live default, used when SUPPORT_NOTIFICATION_EMAILS is not set.
const DEFAULT_SUPPORT_EMAIL_RECIPIENTS: readonly SupportEmailRecipient[] = [
  {
    name: "Dan",
    email: "dan@tickettock.app",
  },
  {
    name: "Chad",
    email: "chad@tickettock.app",
  },
]

/**
 * Parses SUPPORT_NOTIFICATION_EMAILS: a comma-separated list of
 * "Name <email@example.com>" or plain "email@example.com" entries.
 * Invalid entries are skipped.
 */
export function parseSupportEmailRecipients(
  value: string,
): SupportEmailRecipient[] {
  return value
    .split(",")
    .map(entry => entry.trim())
    .filter(Boolean)
    .flatMap(entry => {
      const named = entry.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/)

      if (named) {
        const email = named[2]

        return [
          {
            name: named[1].trim() || email.split("@")[0],
            email,
          },
        ]
      }

      if (/^[^<>\s]+@[^<>\s]+$/.test(entry)) {
        return [
          {
            name: entry.split("@")[0],
            email: entry,
          },
        ]
      }

      console.error(
        "Ignoring an invalid SUPPORT_NOTIFICATION_EMAILS entry.",
      )

      return []
    })
}

export function getSupportEmailRecipients(): SupportEmailRecipient[] {
  const configured =
    process.env.SUPPORT_NOTIFICATION_EMAILS?.trim()

  const recipients = configured
    ? parseSupportEmailRecipients(configured)
    : isStagingDeployment()
      ? []
      : [...DEFAULT_SUPPORT_EMAIL_RECIPIENTS]

  return recipients.filter(recipient => {
    if (isEmailDeliveryAllowed(recipient.email)) {
      return true
    }

    console.warn(
      "Staging: skipped support notification to a non-allowlisted address:",
      maskEmailAddress(recipient.email),
    )

    return false
  })
}

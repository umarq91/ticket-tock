// lib/team/routeHelpers.ts
//
// Small shared pieces for the team routes (Cantina build list item 6).

import "server-only"

import {
  getLocale,
  getTranslations,
} from "next-intl/server"

import {
  apiError,
} from "@/lib/api/apiResponse"
import type {
  EmailLocale,
} from "@/lib/email"
import {
  TeamError,
} from "@/lib/team/manage"
import type {
  TeamRole,
} from "@/lib/team/permissions"

export async function emailLocale(): Promise<EmailLocale> {
  const locale =
    await getLocale()

  return locale === "pt-BR"
    ? "pt-BR"
    : locale === "en"
      ? "en"
      : "es"
}

// The role's name in the invite email's language.
export async function roleLabel(
  role: TeamRole,
  locale: EmailLocale,
) {
  const t =
    await getTranslations({
      locale:
        locale === "es"
          ? "es-MX"
          : locale,
      namespace:
        "TeamPage.roles",
    })

  return t(`${role}.name`)
}

export function teamErrorResponse(
  error: unknown,
) {
  if (error instanceof TeamError) {
    return apiError(
      error.code,
      error.status,
    )
  }

  console.error(
    "Team route error:",
    error,
  )

  return apiError(
    "team_request_failed",
    500,
  )
}

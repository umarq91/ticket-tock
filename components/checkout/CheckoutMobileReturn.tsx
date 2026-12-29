"use client"

import {
  useEffect,
} from "react"
import {
  ArrowLeft,
  CheckCircle2,
} from "lucide-react"
import {
  useTranslations,
} from "next-intl"

// Opens the TicketTock app, which closes this browser and shows the
// buyer's tickets, or, after Back on Stripe ("cancelled"), the event they
// were buying. appReturnUrl comes from the server (lib/mobile/appScheme):
// the test site uses the test app's own scheme.
export function CheckoutMobileReturn({
  appReturnUrl,
  cancelled = false,
}: {
  appReturnUrl: string
  cancelled?: boolean
}) {
  const t =
    useTranslations(
      cancelled
        ? "CheckoutSuccess.mobileCancelled"
        : "CheckoutSuccess.mobile",
    )

  const Icon =
    cancelled
      ? ArrowLeft
      : CheckCircle2

  useEffect(() => {
    window.location.href =
      appReturnUrl
  }, [appReturnUrl])

  return (
    <div className="w-full max-w-lg py-6 text-center">
      <Icon className="mx-auto h-14 w-14 text-lime" />

      <h1 className="tt-display mt-3 text-4xl leading-tight text-white sm:text-5xl">
        {t("title")}
      </h1>

      <p className="mt-3 text-sm leading-6 text-white/78">
        {t("description")}
      </p>

      <a
        href={appReturnUrl}
        className="tt-primary mt-8"
      >
        {t("backToApp")}
      </a>
    </div>
  )
}

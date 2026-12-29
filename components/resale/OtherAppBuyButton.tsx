// components/resale/OtherAppBuyButton.tsx
//
// TockTrade, ticket from another app: "Buy with TicketTock Guarantee". Holds
// the ticket for 30 minutes and opens Stripe checkout (same server route as
// the app; the website's sign-in is accepted there). First the buyer
// confirms the event's date and time: "This ticket is for Sat 20 Dec, 21:00.
// Does that match?". The server refuses a checkout without it.

"use client"

import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"

import { CalendarCheck, ShieldCheck } from "lucide-react"
import { Magnetic, ProgressButton } from "@/components/motion"
import { useRouter } from "next/navigation"
import { useFormatter, useLocale, useTranslations } from "next-intl"
import { useEffect, useRef, useState } from "react"

export function OtherAppBuyButton({
  returnTo,
  listingId,
  signedIn,
  ownListing,
  startsAt,
  timeZone,
}: {
  returnTo?: string
  listingId: string
  signedIn: boolean
  ownListing: boolean
  // The listing's event start (ISO) and the time zone it's shown in.
  startsAt: string
  timeZone: string
}) {
  const t = useTranslations("OtherAppResale")
  const mvp = useTranslations("ResaleMvp")
  const format = useFormatter()
  const locale = useLocale()
  const router = useRouter()
  const ui = useTranslations("UiDiscovery.offer")
  const [loading, setLoading] = useState(false)
  // Checkout opened: the button shows a check while the browser leaves.
  const [redirecting, setRedirecting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  // null: not asked yet; "asking": showing the date; "mismatch": buyer said no.
  const [confirmStep, setConfirmStep] = useState<null | "asking" | "mismatch">(null)

  const question = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (confirmStep) question.current?.focus()
  }, [confirmStep])

  const eventDate = format.dateTime(new Date(startsAt), {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  })

  if (ownListing) {
    return (
      <p className="rounded-md border border-white/15 px-4 py-3 text-center text-sm font-semibold text-white/80">
        {t("market.yourListing")}
      </p>
    )
  }

  function start() {
    if (!signedIn) {
      const query = window.location.pathname === "/resale" || window.location.pathname === "/" ? window.location.search : ""
      router.push(`/signin?callbackUrl=${encodeURIComponent(returnTo ?? `/resale${query}#t-${listingId}`)}`)
      return
    }

    setError(null)
    setConfirmStep("asking")
  }

  async function buy() {
    if (loading) return

    setLoading(true)
    setError(null)

    try {
      const response = await fetch(`/api/mobile/resale/external-listings/${listingId}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          locale: locale === "en" || locale === "pt-BR" ? locale : "es-MX",
          confirmedEventStartsAt: startsAt,
        }),
      })
      const result = (await response.json().catch(() => null)) as
        | { success?: boolean; data?: { checkoutUrl?: string }; error?: string }
        | null

      if (!response.ok || !result?.success || !result.data?.checkoutUrl) {
        const key = `market.buyErrors.${result?.error ?? "generic"}`
        setError(t.has(key) ? t(key) : t("market.buyErrors.generic"))
        setLoading(false)
        return
      }

      setRedirecting(true)
      window.location.assign(result.data.checkoutUrl)
    } catch {
      setError(t("market.buyErrors.generic"))
      setLoading(false)
    }
  }

  if (confirmStep === "asking" || confirmStep === "mismatch") {
    return (
      <div className="tt-handoff rounded-md border border-lime/40 bg-lime/5 p-4">
        <p ref={question} tabIndex={-1} className="flex items-start gap-2 text-base font-semibold text-white">
          <CalendarCheck aria-hidden className="mt-1 size-4 shrink-0 text-lime" />
          <span>{t("market.confirmDate.question", { date: eventDate })}</span>
        </p>

        {confirmStep === "mismatch" ? (
          <>
            <p className="mt-3 text-sm text-white/80">{t("market.confirmDate.mismatch")}</p>
            <button
              type="button"
              onClick={() => setConfirmStep(null)}
              className="tt-secondary mt-4 w-full"
            >
              {t("market.confirmDate.back")}
            </button>
          </>
        ) : (
          <div className="mt-4 grid gap-2">
            <ProgressButton
              type="button"
              onClick={buy}
              state={redirecting ? "success" : loading ? "loading" : error ? "error" : "idle"}
              loadingLabel={t("opening")}
              successLabel={ui("redirecting")}
              errorLabel={t("market.confirmDate.yes")}
              className="w-full"
            >
              {t("market.confirmDate.yes")}
            </ProgressButton>
            <button
              type="button"
              onClick={() => setConfirmStep("mismatch")}
              disabled={loading}
              className="tt-secondary"
            >
              {t("market.confirmDate.no")}
            </button>
          </div>
        )}

        {error && (
          <p role="alert" className="mt-3 text-center text-sm font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
    )
  }

  return (
    <div>
      <Magnetic className="w-full" max={6}>
        <button
          type="button"
          onClick={start}
          className="tt-primary w-full"
        >
          <ShieldCheck aria-hidden className="h-4 w-4" />
          {signedIn ? (PRIMARY_TICKETING_ENABLED ? t("market.buy") : mvp("buy")) : t("signInToBuy")}
        </button>
      </Magnetic>

      {error && (
        <p role="alert" className="mt-3 text-center text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  )
}

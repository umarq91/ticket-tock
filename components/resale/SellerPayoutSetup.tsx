"use client"

import { useState } from "react"
import { ArrowUpRight, BadgeCheck, LockKeyhole } from "lucide-react"
import { useTranslations } from "next-intl"

import { ProgressButton } from "@/components/motion"

import { sellerCopy } from "@/components/resale/sellerCopy"
import { ticketActionClass, ActionTicket } from "@/components/ui/ActionTicket"

export type ResaleCountryOption = { code: string; name: string }

// Sellers set up their payouts on Stripe's own pages. Until that is done it is
// the main thing on the page; afterwards it is a single line.
export function SellerPayoutSetup({ locale, countries, connect }: {
  locale: string
  countries: ResaleCountryOption[]
  connect: { countryCode: string; currency: string; ready: boolean } | null
}) {
  const t = sellerCopy(locale)
  const ui = useTranslations("UiSelling.payout")
  // Mexico only for now: country picker hidden.
  // const [country, setCountry] = useState(connect?.countryCode ?? (countries.length === 1 ? countries[0].code : ""))
  const country = connect?.countryCode ?? countries[0]?.code ?? ""
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  // One Stripe account per person, so its country can't change.
  // const options = connect
  //   ? countries.filter(({ code }) => code === connect.countryCode)
  //   : countries

  async function openStripe() {
    if (busy) return
    setBusy(true)
    setError("")
    try {
      const response = await fetch("/api/resale/connect/onboarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ countryCode: country }),
      })
      const result = await response.json().catch(() => null)
      if (response.ok && result?.url) {
        window.location.assign(result.url)
        return
      }
    } catch {
      // Shown below.
    }
    setError(t.stripeError)
    setBusy(false)
  }

  if (connect?.ready) {
    return (
      <p id="payout-setup" className="flex scroll-mt-28 items-center gap-2 border-y border-line py-3 text-sm font-semibold text-lime">
        <BadgeCheck aria-hidden className="size-5 shrink-0" />{t.stripeReady.replace("{currency}", connect.currency)}
      </p>
    )
  }

  return (
    <>
      <ActionTicket
        id="payout-setup"
        eyebrow={<>
          <span>{ui("step")}</span>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-background px-3 py-1 text-xs font-bold text-white">
            <span aria-hidden className="tt-dot text-warning" />
            {ui(connect ? "inProgress" : "notStarted")}
          </span>
        </>}
        title={ui(connect ? "continueTitle" : "startTitle")}
        body={ui("body")}
      >
        {/* Mexico only for now: country picker hidden.
        <label className="block text-sm font-semibold">{t.payoutCountry}
          <select value={country} onChange={event => setCountry(event.target.value)} disabled={busy}
            className="tt-field mt-2 block font-normal">
            {!connect && countries.length > 1 && <option value="" disabled>{t.chooseCountry}</option>}
            {options.map(({ code, name }) => <option key={code} value={code}>{name}</option>)}
          </select>
        </label> */}
        <ProgressButton type="button" variant="secondary" onClick={openStripe} disabled={!country}
          state={busy ? "loading" : "idle"}
          loadingLabel={ui("opening")}
          className={ticketActionClass}>
          {ui(connect ? "continueAction" : "startAction")}
          <ArrowUpRight aria-hidden className="size-5" />
        </ProgressButton>
        <p className="flex items-center justify-center gap-1.5 text-sm font-semibold text-background/85">
          <LockKeyhole aria-hidden className="size-4 shrink-0" />{ui("secure")}
        </p>
        {error && <p role="alert" className="tt-handoff rounded-md bg-background p-3 text-sm text-white">{error}</p>}
      </ActionTicket>

      <div className="mt-3 flex items-center gap-4 rounded-[14px] border border-dashed border-[#636468] px-5 py-4 sm:px-8">
        <LockKeyhole aria-hidden className="size-5 shrink-0 text-muted" />
        <p className="min-w-0 text-sm leading-6 text-muted">
          <span className="mr-2 text-base font-bold text-white">{ui("nextTitle")}</span>{ui("nextHint")}
        </p>
      </div>
    </>
  )
}

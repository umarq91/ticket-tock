"use client"

import { ArrowUpRight, LockKeyhole } from "lucide-react"
import {
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

import { ProgressButton } from "@/components/motion"
import { ActionTicket, ticketActionClass } from "@/components/ui/ActionTicket"

import {
  type CommerceCurrency,
} from "@/types/commerce"

interface ConnectPayoutAccountProps {
  state: "not_connected" | "incomplete" | "action_required"
  initialCountry:
  string
  // Countries this producer can pick, with the currencies each is paid in.
  // Comes from the server because Global Payouts countries are switched
  // on there.
  countryOptions: {
    code: string
    currencies: CommerceCurrency[]
  }[]
  initialCurrency:
  CommerceCurrency
  currencyLocked:
  boolean
}

export function ConnectPayoutAccount({
  state,
  initialCountry,
  countryOptions,
  initialCurrency,
  currencyLocked,
}: ConnectPayoutAccountProps) {
  function currenciesFor(
    country: string,
  ): CommerceCurrency[] {
    return (
      countryOptions.find(
        (option) =>
          option.code === country,
      )?.currencies ?? []
    )
  }

  const t =
    useTranslations(
      "PayoutsPage",
    )

  const ui = useTranslations("UiDashboard.payouts")
  // Same words as the payout ticket on the sell page.
  const ticket = useTranslations("UiSelling.payout")

  const [
    currency,
    setCurrency,
  ] = useState<
    CommerceCurrency
  >(initialCurrency)

  const [
    loading,
    setLoading,
  ] = useState(false)

  const [
    error,
    setError,
  ] = useState<
    string | null
  >(null)

  // Mexico only for now: country picker hidden.
  const countryCode = initialCountry

  const availableCurrencies =
    currenciesFor(
      countryCode,
    )

  // function changeCountry(
  //   nextCountry:
  //     string,
  // ) {
  //   const currencies =
  //     currenciesFor(
  //       nextCountry,
  //     )
  //
  //   setCountryCode(
  //     nextCountry,
  //   )
  //
  //   setCurrency(
  //     currencies[0] ??
  //     "MXN",
  //   )
  // }

  async function beginOnboarding() {
    if (loading) {
      return
    }

    setLoading(true)
    setError(null)

    try {
      const response =
        await fetch(
          "/api/promoter/connect/onboarding",
          {
            method:
              "POST",
            headers: {
              "Content-Type":
                "application/json",
            },
            body:
              JSON.stringify({
                countryCode,
                currency,
              }),
          },
        )

      const result:
        | {
          ok?: boolean
          url?: string
          error?: {
            code?: string
          }
        }
        | null =
        await response
          .json()
          .catch(() => null)

      if (
        !response.ok ||
        !result?.url
      ) {
        setError(
          result?.error?.code ===
            "payout_currency_locked"
            ? t(
              "currencySelection.lockedError",
            )
            : result?.error?.code ===
              "payout_currency_not_supported_for_country"
              ? t(
                "currencySelection.unsupportedError",
              ) : result?.error?.code ===
                "payout_country_locked"
                ? t(
                  "countrySelection.lockedError",
                )
                : t(
                  "onboarding.error",
                ),
        )

        return
      }

      window.location.assign(
        result.url,
      )
    } catch {
      setError(
        t(
          "onboarding.error",
        ),
      )
    } finally {
      setLoading(false)
    }
  }

  const started = state !== "not_connected"

  return (
    <ActionTicket
      id="payout-setup"
      eyebrow={
        <span className="inline-flex items-center gap-1.5 rounded-full bg-background px-3 py-1 text-xs font-bold text-white">
          <span aria-hidden className="tt-dot text-warning" />
          {state === "action_required" ? t("requirements.title") : ticket(started ? "inProgress" : "notStarted")}
        </span>
      }
      title={state === "action_required" ? t("status.action_required.title") : ticket(started ? "continueTitle" : "startTitle")}
      body={state === "action_required" ? t("status.action_required.description") : ui("body")}
    >
      {/* Mexico only for now: country picker hidden. */}
      {!currencyLocked && availableCurrencies.length > 1 ? (
        <label htmlFor="payout-currency" className="block text-sm font-semibold">
          {t("currencySelection.label")}
          <select
            id="payout-currency"
            value={currency}
            disabled={loading}
            onChange={(event) => setCurrency(event.target.value as CommerceCurrency)}
            className="tt-field mt-2 block font-normal"
          >
            {availableCurrencies.map((option) => (
              <option key={option} value={option}>{t(`currencySelection.options.${option}`)}</option>
            ))}
          </select>
        </label>
      ) : (
        <p className="text-sm font-semibold">
          {t("currencySelection.label")}: {t.has(`currencySelection.options.${currency}`) ? t(`currencySelection.options.${currency}`) : currency}
        </p>
      )}

      <ProgressButton
        type="button"
        variant="secondary"
        onClick={beginOnboarding}
        disabled={loading}
        state={loading ? "loading" : "idle"}
        loadingLabel={ticket("opening")}
        className={ticketActionClass}
      >
        {ticket(started ? "continueAction" : "startAction")}
        <ArrowUpRight aria-hidden className="size-5" />
      </ProgressButton>
      <p className="flex items-center justify-center gap-1.5 text-sm font-semibold text-background/85">
        <LockKeyhole aria-hidden className="size-4 shrink-0" />{ticket("secure")}
      </p>
      {error && <p role="alert" className="tt-handoff rounded-md bg-background p-3 text-sm text-white">{error}</p>}
    </ActionTicket>
  )
}

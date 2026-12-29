"use client"

import {
  Save,
} from "lucide-react"
import {
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

import { ProgressButton } from "@/components/motion"

interface PlatformFeeSettingsFormProps {
  customerServiceFeeRateBps:
    number

  platformCommissionRateBps:
    number
}

export function PlatformFeeSettingsForm({
  customerServiceFeeRateBps,
  platformCommissionRateBps,
}: PlatformFeeSettingsFormProps) {
  const t =
    useTranslations(
      "PlatformFeeSettings",
    )

  const ui =
    useTranslations(
      "UiDashboard.platformFees",
    )

  const [
    customerServiceFee,
    setCustomerServiceFee,
  ] = useState(
    String(
      customerServiceFeeRateBps /
      100,
    ),
  )

  const [
    platformCommission,
    setPlatformCommission,
  ] = useState(
    String(
      platformCommissionRateBps /
      100,
    ),
  )

  const [
    saving,
    setSaving,
  ] = useState(false)

  const [
    error,
    setError,
  ] = useState<
    string | null
  >(null)

  const [
    saved,
    setSaved,
  ] = useState(false)

  const exampleFee =
    Number(customerServiceFee)
  const exampleCommission =
    Number(platformCommission)
  const exampleValid =
    Number.isFinite(exampleFee) &&
    Number.isFinite(exampleCommission) &&
    exampleFee >= 0 &&
    exampleFee <= 100 &&
    exampleCommission >= 0 &&
    exampleCommission <= 100
  const two = (value: number) =>
    value.toFixed(2)

  async function handleSave() {
    if (saving) {
      return
    }

    const customerFeePercentage =
      Number(
        customerServiceFee,
      )

    const commissionPercentage =
      Number(
        platformCommission,
      )

    if (
      !Number.isFinite(
        customerFeePercentage,
      ) ||
      !Number.isFinite(
        commissionPercentage,
      ) ||
      customerFeePercentage < 0 ||
      customerFeePercentage > 100 ||
      commissionPercentage < 0 ||
      commissionPercentage > 100
    ) {
      setError(
        t("invalidFees"),
      )

      setSaved(false)

      return
    }

    setSaving(true)
    setError(null)
    setSaved(false)

    try {
      const response =
        await fetch(
          "/api/admin/platform-fees",
          {
            method: "PATCH",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              customerServiceFeeRateBps:
                Math.round(
                  customerFeePercentage *
                  100,
                ),

              platformCommissionRateBps:
                Math.round(
                  commissionPercentage *
                  100,
                ),
            }),
          },
        )

      const result =
        await response.json()

      if (!response.ok) {
        throw new Error(
          result.error?.code ??
          result.error ??
          "fee_settings_update_failed",
        )
      }

      setSaved(true)
    } catch (saveError) {
      console.error(
        "Platform fee update failed:",
        saveError,
      )

      setError(
        t("error"),
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <p className="max-w-2xl">
        {t("description")}
      </p>

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <FeeInput
          id="default-customer-service-fee"
          label={t(
            "customerServiceFee",
          )}
          description={t(
            "customerServiceFeeDescription",
          )}
          value={
            customerServiceFee
          }
          onChange={(value) => {
            setCustomerServiceFee(value)
            setSaved(false)
            setError(null)
          }}
        />

        <FeeInput
          id="default-platform-commission"
          label={t(
            "platformCommission",
          )}
          description={t(
            "platformCommissionDescription",
          )}
          value={
            platformCommission
          }
          onChange={(value) => {
            setPlatformCommission(value)
            setSaved(false)
            setError(null)
          }}
        />
      </div>

      {exampleValid && (
        <div className="mt-5 rounded-md border border-line bg-background/60 p-4" aria-live="polite">
          <p className="font-bold text-white">
            {ui("exampleTitle")}
          </p>
          <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
            <div>
              <dt className="text-muted">{ui("exampleBuyerPays")}</dt>
              <dd className="tt-mono mt-0.5 text-lg font-bold tabular-nums text-white">
                {two(100 + exampleFee)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">{ui("exampleCommission")}</dt>
              <dd className="tt-mono mt-0.5 text-lg font-bold tabular-nums text-warning">
                −{two(exampleCommission)}
              </dd>
            </div>
            <div>
              <dt className="text-muted">{ui("examplePromoterBase")}</dt>
              <dd className="tt-mono mt-0.5 text-lg font-bold tabular-nums text-lime">
                {two(100 - exampleCommission)}
              </dd>
            </div>
          </dl>
          <p className="mt-3">
            {ui("exampleNote")}
          </p>
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-4">
        <ProgressButton
          type="button"
          disabled={saving}
          state={saving ? "loading" : saved ? "success" : error ? "error" : "idle"}
          loadingLabel={t("saving")}
          successLabel={t("saved")}
          onClick={
            handleSave
          }
          className="disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Save aria-hidden className="h-4 w-4" />
          {t("save")}
        </ProgressButton>

        {error && (
          <p role="alert" className="text-sm font-semibold text-danger">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}

function FeeInput({
  id,
  label,
  description,
  value,
  onChange,
}: {
  id: string
  label: string
  description: string
  value: string
  onChange: (
    value: string,
  ) => void
}) {
  return (
    <div>
      <label
        htmlFor={id}
        className="font-semibold text-white"
      >
        {label}
      </label>

      <p className="mt-1">
        {description}
      </p>

      <div className="relative mt-3">
        <input
          id={id}
          type="number"
          min={0}
          max={100}
          step={0.01}
          value={value}
          onChange={(event) =>
            onChange(
              event.target.value,
            )
          }
          className="tt-field tt-mono !pr-10 !text-lg font-bold tabular-nums"
        />

        <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-base font-bold text-lime">
          %
        </span>
      </div>
    </div>
  )
}
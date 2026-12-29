"use client"

import {
  LoaderCircle,
  Repeat,
} from "lucide-react"
import {
  useRouter,
} from "next/navigation"
import {
  useState,
} from "react"
import {
  useTranslations,
} from "next-intl"

interface ResaleSettingPanelProps {
  eventId: string
  resaleEnabled: boolean
}

interface ResaleSettingResponse {
  ok: boolean
  error?: string
}

export function ResaleSettingPanel({
  eventId,
  resaleEnabled,
}: ResaleSettingPanelProps) {
  const t =
    useTranslations(
      "ResaleSetting",
    )

  const router =
    useRouter()

  const [
    enabled,
    setEnabled,
  ] = useState(
    resaleEnabled,
  )

  const [
    saving,
    setSaving,
  ] = useState(false)

  const [
    failed,
    setFailed,
  ] = useState(false)

  async function save(
    body: {
      resaleEnabled?: boolean
    },
  ) {
    setSaving(true)
    setFailed(false)

    try {
      const response =
        await fetch(
          `/api/promoter/events/${eventId}/resale`,
          {
            method:
              "PATCH",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify(
                body,
              ),
          },
        )

      const data =
        (await response.json()) as ResaleSettingResponse

      if (
        !response.ok ||
        !data.ok
      ) {
        setFailed(true)
        return
      }

      if (
        body.resaleEnabled !==
        undefined
      ) {
        setEnabled(
          body.resaleEnabled,
        )
      }


      router.refresh()
    } catch {
      setFailed(true)
    } finally {
      setSaving(false)
    }
  }

  function toggle() {
    if (saving) {
      return
    }

    void save({
      resaleEnabled:
        !enabled,
    })
  }

  return (
    <section className="mt-6 rounded-3xl border border-white/10 bg-[#111316] p-6">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#ff65d8]/10 text-[#ff65d8]">
          <Repeat
            className="h-5 w-5"
            aria-hidden="true"
          />
        </span>

        <div className="min-w-0 flex-1">
          <h2 className="text-base font-extrabold text-white">
            {t("title")}
          </h2>

          <p className="mt-1 max-w-xl text-xs leading-5 text-white/82">
            {t("description")}
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={t("title")}
          disabled={saving}
          onClick={toggle}
          className={`relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${
            enabled
              ? "bg-[#c7ff1a]"
              : "bg-white/15"
          }`}
        >
          <span
            className={`inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#08090b] transition ${
              enabled
                ? "translate-x-7"
                : "translate-x-1"
            }`}
          >
            {saving && (
              <LoaderCircle
                className="h-3.5 w-3.5 animate-spin text-white"
                aria-hidden="true"
              />
            )}
          </span>
        </button>
      </div>

      <p
        className={`mt-4 text-sm font-semibold ${
          failed
            ? "text-red-200"
            : enabled
              ? "text-[#c7ff1a]"
              : "text-white/70"
        }`}
        role="status"
      >
        {failed
          ? t("failed")
          : enabled
            ? t("on")
            : t("off")}
      </p>
    </section>
  )
}

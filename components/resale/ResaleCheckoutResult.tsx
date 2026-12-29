"use client"

import {
  CircleAlert,
  LoaderCircle,
} from "lucide-react"
import Link from "next/link"
import {
  useRouter,
} from "next/navigation"
import {
  useEffect,
} from "react"
import {
  useTranslations,
} from "next-intl"

import { Handoff } from "@/components/motion"

interface ResaleCheckoutResultProps {
  status: string
}

export function ResaleCheckoutResult({
  status,
}: ResaleCheckoutResultProps) {
  const t =
    useTranslations(
      "ResaleCheckoutSuccess",
    )

  const ui =
    useTranslations("UiSelling")

  const discovery =
    useTranslations("UiDiscovery")

  const router =
    useRouter()

  const succeeded =
    status === "paid"

  const failed = [
    "payment_failed",
    "expired",
    "cancelled",
    "refunded",
  ].includes(
    status,
  )

  useEffect(
    () => {
      if (
        succeeded ||
        failed
      ) {
        return
      }

      const interval =
        window.setInterval(
          () => {
            router.refresh()
          },
          2500,
        )

      return () => {
        window.clearInterval(
          interval,
        )
      }
    },
    [
      failed,
      router,
      succeeded,
    ],
  )

  if (failed) {
    return (
      <Handoff className="flex w-full flex-col items-start">
        <span className="grid size-14 place-items-center rounded-full border border-danger/40 bg-danger/10 text-danger">
          <CircleAlert className="size-7" />
        </span>

        <h1 className="tt-display mt-5 text-4xl leading-[1.08] text-white">
          {t("failed.title")}
        </h1>

        <p className="mt-2 max-w-xl text-base leading-6 text-muted">
          {t("failed.description")}
        </p>

        <div className="mt-6 flex w-full flex-wrap gap-3">
          <Link href="/resale" className="tt-primary w-full sm:w-auto">
            {discovery("browse")}
          </Link>
          <Link href="/support/new" className="tt-secondary w-full sm:w-auto">
            {ui("resaleResult.help")}
          </Link>
        </div>
      </Handoff>
    )
  }

  return (
    <Handoff key={succeeded ? "done" : "processing"} className="flex w-full flex-col items-start">
      {succeeded ? (
        <span className="grid size-14 place-items-center rounded-full bg-lime text-black">
          <svg aria-hidden viewBox="0 0 24 24" className="tt-check size-7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
      ) : (
        <span className="grid size-14 place-items-center rounded-full border border-lime/40 text-lime">
          <LoaderCircle className="size-7 motion-safe:animate-spin" />
        </span>
      )}

      <h1 className="tt-display mt-5 text-4xl leading-[1.08] text-white">
        {t(succeeded ? "success.title" : "processing.title")}
      </h1>

      <p className="mt-2 max-w-xl text-base leading-6 text-muted">
        {t(succeeded ? "success.description" : "processing.description")}
      </p>

      {succeeded && (
        <>
          <p className="mt-5 max-w-xl text-sm leading-6 text-muted">{ui("resaleResult.doorTip")}</p>
          <Link href="/tickets" className="tt-primary mt-6 w-full sm:w-auto">
            {t("success.action")}
          </Link>
        </>
      )}
    </Handoff>
  )
}

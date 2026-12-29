// components/home/GetAppButton.tsx

"use client"

import { Download } from "lucide-react"
import { useTranslations } from "next-intl"
import { useSyncExternalStore } from "react"

import {
  APP_STORE_URL,
  GOOGLE_PLAY_URL,
  detectAppPlatform,
} from "@/lib/appStores"

function subscribe() {
  return () => {}
}

// "Get app" in the phone top bar, next to Sign in, so the app is findable
// without scrolling. Only on iPhone and Android, and straight to the
// matching store.
export function GetAppButton() {
  const t = useTranslations("Navigation")

  const platform = useSyncExternalStore(
    subscribe,
    () => detectAppPlatform(navigator.userAgent),
    () => "other" as const,
  )

  if (platform === "other") {
    return null
  }

  return (
    <a
      href={platform === "ios" ? APP_STORE_URL : GOOGLE_PLAY_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t("getAppLabel")}
      className="flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/25 bg-black px-3 text-sm font-bold text-white"
    >
      <Download aria-hidden="true" className="h-4 w-4" strokeWidth={2.6} />
      {/* Icon only on the narrowest phones, so the menu button still fits. */}
      <span className="max-[359px]:hidden">{t("getApp")}</span>
    </a>
  )
}

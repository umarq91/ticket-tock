"use client"

import { Check, ChevronDown, Globe2, LoaderCircle } from "lucide-react"
import { useLocale, useTranslations } from "next-intl"
import { useRouter } from "next/navigation"
import { useState } from "react"

import { MenuButton, MenuLabel, OriginMenu } from "@/components/motion"
import type { SupportedLocale } from "@/i18n/config"

const languages: Record<SupportedLocale, string> = {
  "es-MX": "Español",
  en: "English",
  "pt-BR": "Português",
}

/** Language menu. It grows from its trigger; `side="top"` opens it upward (e.g. in the footer). */
export function LanguageSwitcher({ side = "bottom", align = "end", showName = false }: {
  side?: "bottom" | "top"
  align?: "start" | "end"
  /** Show the full language name next to the globe instead of the two-letter code. */
  showName?: boolean
}) {
  const locale = useLocale()
  const t = useTranslations("MobileHeader")
  const router = useRouter()
  const [changing, setChanging] = useState(false)

  async function changeLanguage(selectedLocale: string) {
    if (selectedLocale === locale) return
    setChanging(true)
    try {
      const response = await fetch("/api/preferences/locale", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale: selectedLocale }),
      })
      if (response.ok) router.refresh()
    } finally {
      setChanging(false)
    }
  }

  const current = languages[locale as SupportedLocale] ?? locale

  return (
    <OriginMenu
      side={side}
      align={align}
      triggerLabel={`${t("changeLanguage")}, ${current}`}
      triggerClassName="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 rounded-md px-1 text-xs font-bold uppercase text-white/75 transition-colors hover:text-white"
      className="shrink-0"
      trigger={open => (
        <>
          {changing
            ? <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
            : <Globe2 aria-hidden="true" className="size-4" />}
          <span aria-hidden="true" className={showName ? "normal-case text-sm font-semibold" : undefined}>
            {showName ? current : locale.slice(0, 2)}
          </span>
          <ChevronDown aria-hidden="true" className={`size-3.5 transition-transform duration-200 motion-reduce:transition-none ${open ? "rotate-180" : ""}`} />
        </>
      )}
    >
      <MenuLabel>{t("languageEyebrow")}</MenuLabel>
      {Object.entries(languages).map(([code, label]) => (
        <MenuButton
          key={code}
          lang={code}
          disabled={changing}
          aria-current={code === locale ? "true" : undefined}
          onClick={() => void changeLanguage(code)}
          className="justify-between aria-[current=true]:!text-lime"
        >
          <span>{label}</span>
          {code === locale && <Check aria-hidden="true" className="!text-lime" />}
        </MenuButton>
      ))}
    </OriginMenu>
  )
}

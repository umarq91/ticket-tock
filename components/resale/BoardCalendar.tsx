"use client"

import { CalendarDays } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState } from "react"

import { Calendar } from "@/components/ui/Calendar"
import { PickerDialog } from "@/components/ui/PickerDialog"

/** Jumps the schedule to one day. */
export function BoardCalendar({ href, day, today, marks }: {
  href: string
  day?: string | null
  /** Today where the shows are; earlier days can't be picked. */
  today: string
  /** Days with tickets on sale. */
  marks?: string[]
}) {
  const t = useTranslations("NightBoard")
  const router = useRouter()
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)}
        className="inline-flex min-h-12 min-w-12 shrink-0 items-center justify-center gap-2 rounded-full border border-line bg-surface text-sm sm:px-4 font-bold text-muted transition-colors hover:border-white/50 hover:text-white">
        <CalendarDays aria-hidden size={18} className="text-lime" /><span className="max-sm:sr-only">{t("calendar")}</span>
      </button>
      {open && (
        <PickerDialog title={t("calendar")} size="date" onClose={() => setOpen(false)}>
          <Calendar value={day ?? null} min={today} today={today} marks={marks} onSelect={selected => {
            setOpen(false)
            const url = new URL(href, window.location.origin)
            url.searchParams.set("day", selected)
            router.push(url.pathname + url.search + url.hash)
          }} />
        </PickerDialog>
      )}
    </>
  )
}

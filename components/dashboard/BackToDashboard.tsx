// components/dashboard/BackToDashboard.tsx
//
// "← Dashboard" at the top of dashboard sub-pages (admin pages, support),
// so there's always a way back without using the top bar.

import Link from "next/link"
import { ChevronLeft } from "lucide-react"
import { getTranslations } from "next-intl/server"

export async function BackToDashboard() {
  const t =
    await getTranslations(
      "DashboardBack",
    )

  return (
    <Link
      href="/dashboard"
      className="mb-6 inline-flex items-center gap-1 text-sm font-black text-lime transition hover:text-white"
    >
      <ChevronLeft
        aria-hidden="true"
        className="h-5 w-5"
      />
      {t("label")}
    </Link>
  )
}

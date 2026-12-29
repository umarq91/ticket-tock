import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowRight, Clock3, Plus, Ticket, TrendingDown, Zap } from "lucide-react"

const createEventHref = "/dashboard/events/new"
const actionClassName = "inline-flex min-h-12 items-center justify-center gap-2 rounded-md bg-lime px-6 py-3 text-sm font-bold text-black transition hover:bg-[#d5ff52] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-lime"

export function PromoterDashboardIntro({ name }: { name: string }) {
  const t = useTranslations("Dashboard.promoter")
  return (
    <header className="relative isolate overflow-hidden border-t border-line p-6 sm:p-9">
      <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.18em] text-lime">
        <Zap aria-hidden="true" className="h-4 w-4" />{t("eyebrow")}
      </p>
      <div className="mt-5 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="break-words text-sm font-medium text-white/80">{t("welcome", { name })}</p>
          <h1 className="tt-display mt-3 text-5xl leading-tight text-white sm:text-6xl">
            {t("refresh.title")}<span className="block text-lime">{t("refresh.highlight")}</span>
          </h1>
          <p className="mt-3 max-w-xl text-sm leading-6 text-muted">{t("description")}</p>
        </div>
        <Link href={createEventHref} className={`${actionClassName} shrink-0 self-start`}>
          <Plus aria-hidden="true" className="h-4 w-4" />{t("createEvent")}
        </Link>
      </div>
    </header>
  )
}

export function PromoterFirstEvent() {
  const t = useTranslations("Dashboard.promoter.refresh")
  const steps = [
    { icon: Ticket, title: t("detailsTitle"), description: t("detailsDescription") },
    { icon: TrendingDown, title: t("pricingTitle"), description: t("pricingDescription") },
    { icon: Clock3, title: t("countdownTitle"), description: t("countdownDescription") },
  ]
  return (
    <section className="mt-7 overflow-hidden rounded-md border border-white/15 bg-surface">
      <div className="relative isolate overflow-hidden p-6 sm:p-9">
        <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[.16em] text-lime">
          <Zap aria-hidden="true" className="h-4 w-4" />{t("firstEventEyebrow")}
        </p>
        <h2 className="mt-4 max-w-xl text-3xl font-black tracking-tight text-white sm:text-4xl">{t("firstEventTitle")}</h2>
        <p className="mt-3 max-w-lg text-sm leading-6 text-white/80">{t("firstEventDescription")}</p>
        <Link href={createEventHref} className={`${actionClassName} mt-6 w-full sm:w-auto`}>
          {t("firstEventAction")}<ArrowRight aria-hidden="true" className="h-4 w-4" />
        </Link>
        <p className="mt-3 text-xs leading-5 text-white/65">{t("draftNote")}</p>
      </div>
      <ol className="grid gap-3 border-t border-white/10 p-4 sm:grid-cols-3 sm:p-6">
        {steps.map(({ icon: Icon, title, description }, index) => (
          <li key={title} className="min-w-0 px-2 py-4 text-lime">
            <div className="flex items-center justify-between">
              <Icon aria-hidden="true" className="h-5 w-5" />
              <span className="text-xs font-bold opacity-75">0{index + 1}</span>
            </div>
            <h3 className="mt-3 text-sm font-bold">{title}</h3>
            <p className="mt-2 text-xs leading-5 text-muted">{description}</p>
          </li>
        ))}
      </ol>
    </section>
  )
}

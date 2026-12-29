import Link from "next/link"
import { getLocale, getTranslations } from "next-intl/server"
import { ShareEventBox } from "@/components/events/ShareEventBox"
import type { IEvent } from "@/models/Event"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"
import { SubmitEventButton } from "@/components/promoter/SubmitEventButton"

interface ReviewTier {
  id: string
  name: string
  currency: string
  originalPrice: number
  minimumPrice: number
  totalQuantity: number
  minimumPurchase: number
  maximumPurchase: number
  strategy: string
  startAt: Date | null
  endAt: Date | null
}

interface EventReviewProps {
  eventId: string
  event: Pick<IEvent, "slug" | "status" | "startsAt" | "endsAt" | "salesStartAt" | "salesEndAt" | "timezone" | "location" | "visibility" | "minimumAge" | "coverImage" | "galleryImages">
  title: string
  summary: string
  description: string
  tiers: ReviewTier[]
}

export async function EventReview({ eventId, event, title, summary, description, tiers }: EventReviewProps) {
  const locale = await getLocale()
  const t = await getTranslations("EventReview")
  const tickets = await getTranslations("TicketTierManager")
  const base = `/dashboard/events/${eventId}/edit`
  const date = (value: Date | null) => value
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: event.timezone }).format(value)
    : t("notSet")
  const money = (value: number, currency: string) => new Intl.NumberFormat(locale, {
    style: "currency",
    currencyDisplay: "code", currency,
  }).format(toMajorUnits(value, currency))
  const card = "setup-panel rounded-3xl border border-white/10 bg-white/[0.03] p-5 sm:p-7"
  const link = "inline-flex min-h-11 items-center rounded-full border border-white/20 px-5 text-sm font-semibold text-white hover:bg-white/10"
  return (
    <div className="mt-6 space-y-6 text-white">
      <div className="rounded-3xl border border-[#c7ff1a]/30 bg-gradient-to-br from-[#c7ff1a]/10 via-transparent to-fuchsia-400/10 p-6 sm:p-8">
        <p className="text-lg font-bold text-[#c7ff1a]">{t("intro")}</p>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/70">{t("notice")}</p>
        <p className="mt-4 text-sm">{t("status")}: <strong>{t(`statuses.${event.status}`)}</strong></p>
      </div>
      <section className={card}>
        <h2 className="text-xl font-bold text-cyan-300">{t("details")}</h2>
        <p className="mt-4 whitespace-pre-line break-words text-white/80">{summary}</p>
        <p className="mt-3 whitespace-pre-line break-words text-sm leading-6 text-white/65">{description}</p>
        <dl className="mt-6 grid gap-5 text-sm sm:grid-cols-2">
          {[
            [t("venue"), Array.from(new Map([event.location.venueName, event.location.addressLine1, event.location.addressLine2, event.location.city, event.location.country].filter((part): part is string => Boolean(part?.trim())).map(part => [part.trim().toLocaleLowerCase(), part.trim()])).values()).join(", ")],
            [t("timezone"), event.timezone],
            [t("starts"), date(event.startsAt)],
            [t("ends"), date(event.endsAt)],
            [t("salesStart"), date(event.salesStartAt)],
            [t("salesEnd"), date(event.salesEndAt)],
            [t("visibility"), t(`visibilities.${event.visibility}`)],
            [t("age"), event.minimumAge === null ? t("notSet") : String(event.minimumAge)],
          ].map(([label, value]) => <div key={label}><dt className="text-white/80">{label}</dt><dd className="mt-1 break-words font-medium">{value}</dd></div>)}
        </dl>
      </section>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-fuchsia-300">{t("tickets")}</h2>
          <Link href={`${base}?section=tickets`} className={link}>{t("editTickets")}</Link>
        </div>
        {tiers.length === 0 && <p className="mt-4 text-white/70">{t("noTickets")}</p>}
        {tiers.map(tier => <article key={tier.id} className="mt-5 rounded-2xl border border-white/10 p-4">
          <h3 className="break-words font-bold">{tier.name}</h3>
          <dl className="mt-4 grid gap-4 text-sm sm:grid-cols-2">
            {[
              [t("quantity"), String(tier.totalQuantity)],
              [t("perOrder"), `${tier.minimumPurchase}–${tier.maximumPurchase}`],
              [t("original"), money(tier.originalPrice, tier.currency)],
              [t("floor"), money(tier.minimumPrice, tier.currency)],
              [t("strategy"), tickets(`strategies.${tier.strategy}.title`)],
              [t("dropsBegin"), date(tier.startAt)],
              [t("dropsEnd"), date(tier.endAt)],
            ].map(([label, value]) => <div key={label}><dt className="text-white/80">{label}</dt><dd className="mt-1 font-medium">{value}</dd></div>)}
          </dl>
        </article>)}
      </section>
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-xl font-bold text-[#c7ff1a]">{t("images")}</h2>
          <Link href={`${base}?section=images`} className={link}>{t("editImages")}</Link>
        </div>
        {event.coverImage ? <img src={event.coverImage.url} alt={event.coverImage.alt ?? t("cover")} className="mt-5 max-h-80 w-full rounded-2xl object-contain" /> : <p className="mt-4 text-white/70">{t("noCover")}</p>}
        <p className="mt-4 text-sm text-white/65">{t("galleryCount", { count: event.galleryImages.length })}</p>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {event.galleryImages.map(image => <img key={image.key} src={image.url} alt={image.alt ?? ""} className="aspect-video w-full rounded-xl object-cover" />)}
        </div>
      </section>
      {/* Once the event is live, celebrate it and point to the next step
          instead of showing the submit box again. */}
      {event.status === "published" ? (
        <section className="relative overflow-hidden rounded-3xl border-2 border-[#c7ff1a] bg-[#111316] p-6 shadow-[0_0_45px_rgba(199,255,26,0.18)] sm:p-8">
          <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-16 h-20 w-[26rem] -rotate-[28deg] bg-[#c7ff1a] opacity-20 blur-[50px]" />
          <p className="relative text-xs font-black uppercase tracking-[0.2em] text-[#45dfff]">{t("liveEyebrow")}</p>
          <h2 className="relative mt-2 text-3xl font-black tracking-[-0.03em] text-white sm:text-4xl">{t("liveTitle")}</h2>
          <p className="relative mt-3 max-w-2xl text-base leading-7 text-white/80">{t("liveDescription")}</p>
          <ShareEventBox slug={event.slug} title={title} />
          <div className="relative mt-6 flex flex-col gap-3 sm:flex-row">
            <Link href={`/events/${event.slug}`} className="inline-flex h-12 items-center justify-center rounded-full bg-[#c7ff1a] px-7 text-sm font-black text-black shadow-[0_0_28px_rgba(199,255,26,0.35)] transition hover:-translate-y-0.5">{t("viewEvent")}</Link>
            <Link href="/dashboard" className="inline-flex h-12 items-center justify-center rounded-full border border-white/25 px-7 text-sm font-black text-white transition hover:border-white/50">{t("keepDraft")}</Link>
          </div>
        </section>
      ) : (
      <section className={card}>
        <h2 className="text-xl font-bold">{t("submitTitle")}</h2>
        <p className="mt-2 mb-5 max-w-2xl text-sm leading-6 text-white/65">{t("submitNotice")}</p>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <Link href="/dashboard" className="inline-flex h-11 items-center justify-center rounded-full border border-white/25 px-6 text-sm font-black text-white transition hover:border-white/50">{t("keepDraft")}</Link>
          <SubmitEventButton eventId={eventId} status={event.status} />
        </div>
      </section>
      )}
    </div>
  )
}

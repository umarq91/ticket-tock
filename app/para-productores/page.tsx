import type { Metadata } from "next"
import Link from "next/link"
import {
  ArrowRight,
  BadgePercent,
  MessageCircle,
  SlidersHorizontal,
  TrendingDown,
  Users,
} from "lucide-react"
import {
  getTranslations,
} from "next-intl/server"

import { PulsingLogo } from "@/components/home/PulsingLogo"
import { ProducerBenefits } from "@/components/promoter/ProducerBenefits"
import { PromoterContactForm } from "@/components/promoter/PromoterContactForm"
import {
  getPromoterContactUrl,
  isWhatsAppUrl,
} from "@/lib/promoterContact"

// The page promoter ads point to. One message (an unsold ticket is worth
// zero), one offer (0% commission for 90 days) and one action (create a
// producer account), with WhatsApp for promoters who want to talk first.
// No event lists and no database calls, so it shows straight away.

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("PromoterLanding")

  return {
    title: t("metadata.title"),
    description: t("metadata.description"),
  }
}

const POINTS = [
  { key: "drops", icon: TrendingDown, ink: "text-fuchsia-300" },
  { key: "data", icon: Users, ink: "text-cyan-300" },
  { key: "control", icon: SlidersHorizontal, ink: "text-violet-300" },
] as const

export default async function PromoterLandingPage() {
  const t = await getTranslations("PromoterLanding")
  const contactUrl = getPromoterContactUrl()
  const contactIsWhatsApp = contactUrl ? isWhatsAppUrl(contactUrl) : false
  const contactIsExternal = contactUrl ? !contactUrl.startsWith("mailto:") : false

  function primaryButton() {
    return (
      <Link
        href="/signup?role=promoter"
        className="group inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-full bg-[#e5ff24] px-7 py-3 text-center text-[17px] font-black text-black shadow-[0_0_35px_rgba(229,255,36,0.3)] transition-all hover:-translate-y-0.5 hover:bg-[#efff6b] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#45dfff] sm:w-auto"
      >
        {t("cta")}
        <ArrowRight aria-hidden="true" className="h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1" />
      </Link>
    )
  }

  function contactButton() {
    if (!contactUrl) {
      return null
    }

    return (
      <a
        href={contactUrl}
        {...(contactIsExternal
          ? { target: "_blank", rel: "noopener noreferrer" }
          : {})}
        className="inline-flex min-h-14 w-full items-center justify-center gap-3 rounded-full border-2 border-[#25d366] px-7 py-3 text-center text-[16px] font-extrabold text-white transition-colors hover:bg-[#25d366]/15 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#45dfff] sm:w-auto"
      >
        <MessageCircle aria-hidden="true" className="h-5 w-5 shrink-0 text-[#25d366]" />
        {contactIsWhatsApp ? t("whatsapp") : t("contact")}
      </a>
    )
  }

  return (
    <main className="min-h-screen tt-stage text-white">
      <section
        aria-labelledby="promoter-landing-heading"
        className="relative isolate overflow-hidden"
      >
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(60%_40%_at_20%_10%,rgba(255,101,216,0.16)_0%,transparent_70%),radial-gradient(55%_45%_at_95%_60%,rgba(229,255,36,0.09)_0%,transparent_70%)]"
        />

        <div className="mx-auto max-w-[1100px] px-5 pb-10 pt-8 sm:px-8 sm:pt-12 lg:px-12">
          <div className="flex items-center gap-4">
            <PulsingLogo
              size={64}
              label={t("logoLabel")}
            />
            <p className="text-[12px] font-black uppercase tracking-[0.18em] text-[#ff65d8]">
              {t("eyebrow")}
            </p>
          </div>

          <h1
            id="promoter-landing-heading"
            className="mt-6 max-w-[860px] text-[clamp(2.4rem,6vw,4.5rem)] font-black leading-[1.02] tracking-[-0.055em]"
          >
            {t("title")}
            <span className="mt-1 block text-[#e5ff24]">
              {t("highlight")}
            </span>
          </h1>

          <p className="mt-5 max-w-[640px] text-base leading-relaxed text-white/85 sm:text-lg">
            {t("description")}
          </p>

          <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-[#e5ff24]/40 bg-[#e5ff24]/10 px-4 py-2 text-sm font-black text-[#e5ff24] sm:text-base">
            <BadgePercent aria-hidden="true" className="h-5 w-5 shrink-0" />
            {t("offerBadge")}
          </p>

          <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {primaryButton()}
            {contactButton()}
          </div>

          <p className="mt-4 max-w-[640px] text-xs leading-relaxed text-white/60">
            {t("offerNote")}
          </p>

          <a
            href="#talk-to-us"
            className="mt-4 inline-block text-sm font-bold text-[#45dfff] underline-offset-4 hover:underline"
          >
            {t("contactForm.jumpLink")}
          </a>

          <ul className="mt-10 grid gap-3 sm:grid-cols-3">
            {POINTS.map(({ key, icon: Icon, ink }) => (
              <li
                key={key}
                className="flex items-start gap-3 rounded-2xl border border-white/10 bg-white/[0.04] p-4"
              >
                <Icon aria-hidden="true" className={`mt-0.5 h-5 w-5 shrink-0 ${ink}`} />
                <span className="text-sm font-semibold leading-snug text-white/90">
                  {t(`points.${key}`)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="bg-transparent px-4 pb-16 pt-6 sm:px-8 sm:pb-20 sm:pt-10 lg:px-12">
        <div className="mx-auto max-w-[1300px]">
          <ProducerBenefits />
        </div>
      </section>

      <section
        id="talk-to-us"
        className="scroll-mt-20 bg-transparent px-4 pb-20 sm:px-8 lg:px-12"
      >
        <div className="mx-auto max-w-[760px]">
          <PromoterContactForm />
        </div>
      </section>
    </main>
  )
}

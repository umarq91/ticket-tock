
import Image from "next/image"
import { ProducerBenefits } from "@/components/promoter/ProducerBenefits"
import { PulsingLogo } from "@/components/home/PulsingLogo"
import {
  ArrowRight,
  RefreshCcw,
  Ticket,
  Zap,
} from "lucide-react"
import { RESALE_ENABLED } from "@/lib/features"
import { detectAppPlatform } from "@/lib/appStores"
import {
  TockMissionAvatar,
  TockMissionPanel,
  TockMissionRow,
} from "@/components/tockmission/TockMissionPromo"
import { auth } from "@/auth"
import {
  headers,
} from "next/headers"
import {
  getTranslations,
} from "next-intl/server"

type Props = {
  googlePlayUrl?: string | null
  appStoreUrl?: string | null
  promoterContactUrl?: string | null
}

// Current app screens: the new home screen (pulsing logo clock, design H) in
// front, and an event page with Tock and the next-price-drop countdown behind.
// English only for now, so every language uses them.
function getPhoneImage() {
  return "/backgrounds/phone-images/current.png"
}

function getStoreBadges(
  googlePlayUrl?: string | null,
  appStoreUrl?: string | null,
) {
  return Boolean(googlePlayUrl || appStoreUrl)
}

export async function TicketTockLandingHero({
  googlePlayUrl,
  appStoreUrl,
}: Props) {
  const [t, headerStore, session] = await Promise.all([
    getTranslations("HomeLanding"),
    headers(),
    auth(),
  ])

  // A signed-in promoter (or admin) already has an account: the promoter
  // choice opens their dashboard and the sign-up pitch below is left out.
  const role = session?.user?.role
  const isPromoter =
    role === "promoter" ||
    role === "admin"

  const phoneImage = getPhoneImage()
  const hasStoreLinks = getStoreBadges(
    googlePlayUrl,
    appStoreUrl,
  )

  const platform = detectAppPlatform(headerStore.get("user-agent"))


  // The official black store badges: people recognise them at once, and
  // black stands out among our neon cards.
  function storeBadge(store: "google" | "apple") {
    const url = store === "google" ? googlePlayUrl : appStoreUrl

    if (!url) {
      return null
    }

    const label = t(store === "google" ? "download.googlePlay" : "download.appStore")

    return (
      <a
        key={store}
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={label}
        className="inline-flex min-w-0 flex-1 rounded-[10px] transition-transform hover:-translate-y-0.5 hover:drop-shadow-[0_0_18px_rgba(255,255,255,0.18)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e5ff24] sm:flex-none"
      >
        <Image
          src={store === "google" ? "/badges/google-play.png" : "/badges/app-store.png"}
          alt={label}
          width={1012}
          height={300}
          className="h-auto w-full object-contain sm:h-[52px] sm:w-auto"
        />
      </a>
    )
  }

  // The store that matches the phone comes first; computers show both.
  const storeOrder: ("google" | "apple")[] =
    platform === "android" ? ["google", "apple"] : ["apple", "google"]

  return (
    <>
      <section
        aria-labelledby="tickettock-hero-heading"
        className="relative isolate overflow-hidden bg-[#08090b] text-white"
      >
        {/* The concert / stadium photo, faint (about 20%) and faded out at the
            top, so the area around the pulsing logo stays pure black and the
            atmosphere only shows from the headline down. */}
        <picture
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-20 block overflow-hidden opacity-[0.22] [-webkit-mask-image:linear-gradient(to_bottom,transparent_0%,transparent_36%,black_68%)] [mask-image:linear-gradient(to_bottom,transparent_0%,transparent_36%,black_68%)]"
        >
          <source
            media="(min-width: 1280px)"
            srcSet="/backgrounds/wide.png"
          />
          <source
            media="(min-width: 768px)"
            srcSet="/backgrounds/variant.png"
          />
          <img
            src="/backgrounds/phone.png"
            alt=""
            className="h-full w-full object-cover object-bottom"
          />
        </picture>

        {/* Soft glow: cyan and purple behind the pulsing logo, a little lime
            lower down. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(70%_32%_at_50%_16%,rgba(69,223,255,0.16)_0%,rgba(181,23,255,0.07)_50%,transparent_100%),radial-gradient(60%_40%_at_100%_75%,rgba(229,255,36,0.09)_0%,transparent_70%)] sm:bg-[radial-gradient(45%_45%_at_18%_18%,rgba(69,223,255,0.15)_0%,rgba(181,23,255,0.06)_50%,transparent_100%),radial-gradient(40%_50%_at_95%_70%,rgba(229,255,36,0.08)_0%,transparent_70%)]"
        />

        <div className="relative mx-auto max-w-[1720px] px-5 pb-6 pt-[72px] sm:px-8 md:pt-8 lg:px-12 xl:pb-16">

          {/* TockMission: Tock in the top-left on phones, in his own row above
              the brand so his pill covers nothing.
              Computers: top right of the left column (below), clear of the
              pulsing logo. */}
          <div className="absolute left-3 top-3 z-30 sm:left-6 md:hidden">
            <TockMissionAvatar />
          </div>
          <TockMissionPanel signedIn={Boolean(session?.user)} />

          {/* Phones: one centered column. Computers: brand, headline, the two
              choices and the app stores on the left, all above the fold, with
              the phone preview on the right. */}
          <div className="grid items-center gap-8 md:grid-cols-[1.1fr_0.9fr] md:items-start md:gap-6">

            <div className="relative z-20">
              <div className="relative max-w-[640px]">
              <div className="absolute right-0 top-0 z-30 hidden md:block">
                <TockMissionAvatar />
              </div>
              {/* Brand: on phones TicketTock, then the pulsing logo clock, then the
                  tagline, centered. On computers the logo sits beside them. */}
              <div className="relative z-20 mb-8 grid justify-items-center gap-3 text-center md:mb-7 md:grid-cols-[auto_1fr] md:justify-items-start md:gap-x-5 md:gap-y-1 md:text-left">
                <div className="text-[46px] font-black leading-none tracking-[-0.06em] md:col-start-2 md:row-start-1 md:self-end md:text-[54px]">
                  Ticket
                  <span className="tt-tock-rock ml-px text-[#e5ff24] drop-shadow-[0_0_14px_rgba(229,255,36,0.45)]">
                    Tock
                  </span>
                </div>

                <PulsingLogo
                  size={150}
                  label={t("brand.logoLabel")}
                  className="md:col-start-1 md:row-span-2 md:row-start-1 md:self-center md:!h-[112px] md:!w-[112px]"
                />

                <div className="text-[15px] font-black tracking-[-0.01em] text-[#45dfff] drop-shadow-[0_0_18px_rgba(69,223,255,0.35)] md:col-start-2 md:row-start-2 md:self-start md:text-[18px]">
                  {t.rich("brand.tagline", {
                    accent: (chunks) => (
                      <span>
                        {chunks}
                      </span>
                    ),
                  })}
                </div>
              </div>

                <h1
                  id="tickettock-hero-heading"
                  className="text-[clamp(2.625rem,4.2vw,4.25rem)] font-black leading-[1.02] tracking-[-0.055em]"
                >
                  {t("hero.title")}

                  <span className="mt-1 block text-[#e5ff24]">
                    {t("hero.highlight")}
                  </span>
                </h1>

                {/* Get the app: right under the headline, so it's on the first
                    screen on phones. */}
                {hasStoreLinks && (
                  <div className="mt-5 flex w-full max-w-[470px] items-center gap-3 md:max-w-[640px]">
                    {storeOrder.map((store) => storeBadge(store))}
                  </div>
                )}

                {/* The choices: find tickets, sell as a producer, or resell on TockTrade. */}
                <div className="mt-6 grid w-full max-w-[470px] gap-3 md:max-w-[640px] md:grid-cols-2">
                  <a
                    href="#explorar-eventos"
                    className="group flex min-h-[84px] items-center gap-4 rounded-[22px] border-2 border-[#e5ff24] md:gap-3 md:px-4 bg-[#141a0b]/95 px-5 py-4 text-white transition-all hover:-translate-y-0.5 hover:shadow-[0_0_35px_rgba(229,255,36,0.25)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#45dfff]"
                  >
                    <Ticket aria-hidden="true" className="h-7 w-7 shrink-0 text-[#e5ff24]" strokeWidth={2.2} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[21px] font-black leading-tight text-[#e5ff24] md:text-[19px]">
                        {t("hero.explore")}
                      </span>
                      <span className="mt-0.5 block text-[14px] leading-snug text-white/90">
                        {t("hero.exploreHint")}
                      </span>
                    </span>
                    <ArrowRight aria-hidden="true" className="h-6 w-6 shrink-0 text-[#e5ff24] transition-transform group-hover:translate-x-1" />
                  </a>

                  <a
                    href={isPromoter ? "/dashboard" : "/para-productores"}
                    className="group flex min-h-[84px] items-center gap-4 rounded-[22px] border-2 border-[#ff65d8] md:gap-3 md:px-4 bg-[#1d0e1c]/95 px-5 py-4 text-white transition-all hover:-translate-y-0.5 hover:shadow-[0_0_35px_rgba(255,101,216,0.3)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#45dfff]"
                  >
                    <Zap aria-hidden="true" className="h-7 w-7 shrink-0 text-[#ff65d8]" strokeWidth={2.2} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-[21px] font-black leading-tight text-[#ff65d8] md:text-[19px]">
                        {isPromoter ? t("hero.producerSignedIn") : t("hero.producer")}
                      </span>
                      <span className="mt-0.5 block text-[14px] leading-snug text-white/90">
                        {isPromoter ? t("hero.producerSignedInHint") : t("hero.producerHint")}
                      </span>
                    </span>
                    <ArrowRight aria-hidden="true" className="h-6 w-6 shrink-0 text-[#ff65d8] transition-transform group-hover:translate-x-1" />
                  </a>

                  {/* TockTrade: safe resale, while it's switched on. Full width
                      under the two choices on computers. */}
                  {RESALE_ENABLED && (
                    <a
                      href="/resale"
                      className="group flex min-h-[76px] items-center gap-4 rounded-[22px] border-2 border-[#45dfff] bg-[#0a242c]/95 px-5 py-3.5 text-white transition-all hover:-translate-y-0.5 hover:shadow-[0_0_35px_rgba(69,223,255,0.3)] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c7ff1a] md:col-span-2 md:gap-3 md:px-4"
                    >
                      <RefreshCcw aria-hidden="true" className="h-7 w-7 shrink-0 text-[#45dfff]" strokeWidth={2.2} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2">
                          <span className="text-[21px] font-black leading-tight text-[#45dfff] md:text-[19px]">
                            TockTrade
                          </span>
                          <span className="rounded-full bg-[#45dfff] px-2 py-0.5 text-[11px] font-black tracking-wider text-black">
                            {t("hero.tradeNew")}
                          </span>
                        </span>
                        <span className="mt-0.5 block text-[14px] leading-snug text-white/90">
                          {t("hero.tradeHint")}
                        </span>
                      </span>
                      <ArrowRight aria-hidden="true" className="h-6 w-6 shrink-0 text-[#45dfff] transition-transform group-hover:translate-x-1" />
                    </a>
                  )}

                  {/* TockMission: the slim amber row (while it's switched on). */}
                  <TockMissionRow className="md:col-span-2" />
                </div>

              </div>
            </div>

            <div className="relative z-10 hidden min-w-0 md:flex md:items-start md:justify-center">
              <div className="relative w-full max-w-[530px] xl:max-w-[620px]">
                <div className="pointer-events-none absolute inset-[18%] rounded-full bg-[#b5ff00]/20 blur-[90px]" />

                <Image
                  src={phoneImage}
                  alt={t("phones.previewAlt")}
                  width={1122}
                  height={1402}
                  priority
                  sizes="(min-width: 1280px) 38vw, (min-width: 768px) 55vw, 1px"
                  className="relative h-auto max-h-[calc(100svh-120px)] w-full object-contain drop-shadow-[0_25px_50px_rgba(0,0,0,0.65)]"
                />
              </div>
            </div>


          </div>
        </div>

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-b from-transparent to-[#08090b]" />
      </section>

      {!isPromoter && (
        <section id="para-promotores" className="scroll-mt-24 bg-[#08090b] px-4 py-6 sm:px-8 sm:py-12 lg:px-12">
          <div className="mx-auto max-w-[1300px]">
            <ProducerBenefits />
          </div>
        </section>
      )}


    </>
  )
}

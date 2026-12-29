"use client"

import Link from "next/link"
import { ArrowUp, CameraIcon, Mail, MapPin } from "lucide-react"
import { useTranslations } from "next-intl"
import type { ReactNode } from "react"

import { EXTERNAL_RESALE_ENABLED, PRIMARY_TICKETING_ENABLED, RESALE_ENABLED } from "@/lib/features"
import { INSTAGRAM_URL } from "@/lib/social"
import { TicketTockWordmark } from "@/components/TicketTockWordmark"
import { LanguageSwitcher } from "@/components/LanguageSwitcher"
import { useUserLocation } from "@/components/location/LocationProvider"

export function Footer() {
  const t = useTranslations("Footer")
  const mvp = useTranslations("ResaleMvp")
  const ui = useTranslations("UiShell.footer")
  const { locationLabel } = useUserLocation()

  return (
    <footer className="mt-16 border-t border-line bg-background">
      <div className="mx-auto max-w-7xl px-4 pt-12 pb-6 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[1.1fr_2fr] lg:gap-16">
          <div>
            <Link href="/" aria-label={t("homeLabel")} className="group inline-flex min-h-11 items-center">
              <TicketTockWordmark />
            </Link>
            <p className="mt-3 max-w-sm text-sm leading-6 text-muted">
              {PRIMARY_TICKETING_ENABLED ? t("description") : ui("tagline")}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1">
              <a
                href="mailto:hello@tickettock.app"
                aria-label={t("follow.email")}
                className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-white transition-colors hover:text-lime"
              >
                <Mail aria-hidden="true" className="size-4 text-lime" />
                hello@tickettock.app
              </a>
              {INSTAGRAM_URL && (
                <a
                  href={INSTAGRAM_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t("follow.instagram")}
                  className="flex size-11 items-center justify-center rounded-md transition-colors hover:bg-white/5 hover:text-lime"
                >
                  <CameraIcon aria-hidden="true" className="size-5" />
                </a>
              )}
            </div>
            <div className="mt-4 flex items-center gap-2 text-sm text-muted">
              <span>{ui("language")}</span>
              <LanguageSwitcher side="top" align="start" showName />
            </div>
          </div>

          <nav aria-label={t("navigationLabel")} className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-4">
            <FooterSection title={ui("columns.buy")}>
              {PRIMARY_TICKETING_ENABLED ? (
                <>
                  <FooterLink href="/events" label={t("links.events")} />
                  {RESALE_ENABLED && <FooterLink href="/resale" label={ui("links.allTickets")} />}
                </>
              ) : (
                <>
                  <FooterLink href="/" label={mvp("market")} />
                  {RESALE_ENABLED && <FooterLink href="/resale" label={ui("links.allTickets")} />}
                  {EXTERNAL_RESALE_ENABLED && <FooterLink href="/resale/other-app-tickets" label={mvp("orders")} />}
                </>
              )}
              <FooterLink href="/refunds" label={t("links.refunds")} />
            </FooterSection>
            <FooterSection title={ui("columns.sell")}>
              {EXTERNAL_RESALE_ENABLED && <FooterLink href="/resale/sell" label={mvp("sell")} />}
              {PRIMARY_TICKETING_ENABLED && <FooterLink href="/dashboard" label={t("links.promoters")} />}
              <FooterLink href="/payouts" label={t("links.payouts")} />
              {PRIMARY_TICKETING_ENABLED && <FooterLink href="/promoter-terms" label={t("links.promoterTerms")} />}
            </FooterSection>
            <FooterSection title={ui("columns.help")}>
              <FooterLink href="/support" label={ui("links.support")} />
              <FooterLink href="/account" label={ui("links.account")} />
              <FooterLink href="/accessibility" label={t("links.accessibility")} />
            </FooterSection>
            <FooterSection title={ui("columns.legal")}>
              <FooterLink href="/terms" label={t("links.terms")} />
              <FooterLink href="/privacy" label={t("links.privacy")} />
              <FooterLink href="/cookies" label={t("links.cookies")} />
              <FooterLink href="/acceptable-use" label={t("links.acceptableUse")} />
              <FooterLink href="/copyright" label={t("links.copyrightPolicy")} />
            </FooterSection>
          </nav>
        </div>

        <div className="mt-10 flex flex-col justify-between gap-3 border-t border-line pt-6 text-xs leading-5 text-muted sm:flex-row sm:items-center">
          <p>{t("copyright", { year: new Date().getFullYear() })}</p>
          <div className="flex items-center gap-4">
            <p className="flex items-center gap-2">
              <MapPin aria-hidden="true" className="size-4 shrink-0 text-lime" />
              {locationLabel}
            </p>
            <a
              href="#top"
              onClick={event => {
                event.preventDefault()
                const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
                window.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" })
              }}
              className="group inline-flex min-h-11 items-center gap-1.5 font-semibold text-white transition-colors hover:text-lime"
            >
              <ArrowUp aria-hidden="true" className="size-4 transition-transform duration-200 group-hover:-translate-y-0.5 motion-reduce:transition-none" />
              {ui("backToTop")}
            </a>
          </div>
        </div>
      </div>
    </footer>
  )
}

function FooterSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h2 className="mb-2 text-xs font-bold tracking-wider text-white uppercase">{title}</h2>
      <div className="flex flex-col text-sm text-muted">{children}</div>
    </div>
  )
}

function FooterLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="group inline-flex min-h-11 w-fit items-center gap-1.5 py-1 transition-colors hover:text-white">
      <span aria-hidden="true" className="h-px w-2.5 origin-left scale-x-0 bg-lime transition-transform duration-200 group-hover:scale-x-100 motion-reduce:transition-none" />
      {label}
    </Link>
  )
}

// components/events/HomeEventDiscovery.tsx

"use client"

import { INSTAGRAM_URL } from "@/lib/social"
import Image from "next/image"
import Link from "next/link"
import { useTranslations } from "next-intl"
import { ArrowRight, Clock3, CameraIcon, TrendingDown } from "lucide-react"

import {
    useMemo,
} from "react"

import {
    useUserLocation,
} from "@/components/location/LocationProvider"
import {
    rankHomeEvents,
} from "@/lib/events/rankHomeEvents"
import type {
    TicketTockEvent,
} from "@/types/event"

import {
    FeaturedEvent,
} from "./FeaturedEvent"
import {
    HomeEvents,
} from "./HomeEvent"

interface HomeEventDiscoveryProps {
    events:
    TicketTockEvent[]
}

const DISPLAY_LIMIT = 12

function formatDistance(
    distanceKm: number | null,
    countryCode:
        | string
        | null
        | undefined,
) {
    if (distanceKm === null) {
        return null
    }

    const useMiles =
        countryCode === "GB" ||
        countryCode === "US"

    const distance =
        useMiles
            ? distanceKm *
            0.621371
            : distanceKm

    const roundedDistance =
        distance < 10
            ? Math.round(
                distance * 10,
            ) / 10
            : Math.round(
                distance,
            )

    return `${roundedDistance.toLocaleString()
        } ${useMiles
            ? "mi"
            : "km"
        }`
}

export function HomeEventDiscovery({
    events,
}: HomeEventDiscoveryProps) {
    const {
        location,
    } = useUserLocation()

    const rankedEvents =
        useMemo(
            () =>
                rankHomeEvents(
                    events,
                    location,
                ),
            [
                events,
                location,
            ],
        )

    const rankedEventsWithDistance =
        useMemo(
            () =>
                rankedEvents.map(
                    ({
                        event,
                        distanceKm,
                    }) => ({
                        ...event,
                        distanceLabel:
                            formatDistance(
                                distanceKm,
                                location
                                    ?.countryCode,
                            ),
                    }),
                ),
            [
                rankedEvents,
                location
                    ?.countryCode,
            ],
        )

    const featuredEvent =
        rankedEventsWithDistance[0]

    const visibleEvents =
        rankedEventsWithDistance
            .filter(
                (event) =>
                    event.id !==
                    featuredEvent?.id,
            )
            .slice(
                0,
                DISPLAY_LIMIT,
            )

    if (events.length === 0) {
        return <EventsLaunch />
    }

    return (
        <>
            {featuredEvent && (
                <FeaturedEvent
                    event={
                        featuredEvent
                    }
                />
            )}

            <div id="events">
                <HomeEvents
                    events={
                        visibleEvents
                    }
                />
            </div>
        </>
    )
}

function EventsLaunch() {
    const t = useTranslations("EventsLaunch")
    const instagramUrl = INSTAGRAM_URL

    return (
        <section id="events" className="mx-auto max-w-7xl scroll-mt-24 px-4 py-6 sm:px-6 sm:py-10 lg:px-8">
            <div className="relative isolate overflow-hidden rounded-3xl border border-[#c7ff1a]/25 bg-[#101b1a]">
                <Image
                    src="/backgrounds/phone.png"
                    alt=""
                    fill
                    sizes="(max-width: 1280px) 100vw, 1280px"
                    className="-z-20 object-cover object-top opacity-45"
                />
                <div className="absolute inset-0 -z-10 bg-gradient-to-r from-[#080d0d] via-[#080d0d]/90 to-[#080d0d]/40" />
                <div className="max-w-2xl px-6 py-8 sm:p-10">
                    <p className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#c7ff1a]">
                        <Clock3 aria-hidden="true" className="h-4 w-4 shrink-0" />
                        {t("eyebrow")}
                    </p>
                    <h2 className="mt-4 text-3xl font-black leading-tight tracking-tight text-white sm:text-5xl">
                        {t("title")}<br />
                        <span className="text-[#c7ff1a]">{t("highlight")}</span>
                    </h2>
                    <p className="mt-4 max-w-lg text-sm leading-6 text-white/80 sm:text-base">{t("description")}</p>
                    <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-[#ed59d5]/30 bg-[#ed59d5]/10 px-3 py-2 text-xs font-semibold text-[#f5a0eb]">
                        <TrendingDown aria-hidden="true" className="h-4 w-4 shrink-0" />
                        {t("promise")}
                    </div>
                    <p className="mt-6 text-base font-bold text-white">{t("announcement")}</p>
                    <p className="mt-1 text-sm leading-6 text-white/70">{t("followDescription")}</p>
                    <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#c7ff1a] px-6 py-3 text-sm font-bold text-black transition hover:bg-[#d5ff52] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#c7ff1a]">
                        <CameraIcon aria-hidden="true" className="h-4 w-4 shrink-0" />
                        {t("follow")}
                        <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                    </a>
                    <div className="mt-5 border-t border-white/15 pt-4">
                        <Link href="/signup?role=promoter" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#62e8f5] underline-offset-4 hover:underline">
                            {t("producer")}
                            <ArrowRight aria-hidden="true" className="h-4 w-4 shrink-0" />
                        </Link>
                    </div>
                </div>
            </div>
        </section>
    )
}

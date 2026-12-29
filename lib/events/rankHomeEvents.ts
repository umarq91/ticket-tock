// lib/events/rankHomeEvents.ts

import type {
    TicketTockEvent,
} from "@/types/event"
import type {
    UserLocation,
} from "@/types/user-location"

const EARTH_RADIUS_KM =
    6371

function toRadians(
    value: number,
) {
    return (
        value *
        Math.PI /
        180
    )
}

function calculateDistanceKm(
    firstLatitude: number,
    firstLongitude: number,
    secondLatitude: number,
    secondLongitude: number,
) {
    const latitudeDifference =
        toRadians(
            secondLatitude -
            firstLatitude,
        )

    const longitudeDifference =
        toRadians(
            secondLongitude -
            firstLongitude,
        )

    const firstLatitudeRadians =
        toRadians(
            firstLatitude,
        )

    const secondLatitudeRadians =
        toRadians(
            secondLatitude,
        )

    const haversine =
        Math.sin(
            latitudeDifference / 2,
        ) ** 2 +
        Math.cos(
            firstLatitudeRadians,
        ) *
        Math.cos(
            secondLatitudeRadians,
        ) *
        Math.sin(
            longitudeDifference / 2,
        ) ** 2

    return (
        2 *
        EARTH_RADIUS_KM *
        Math.asin(
            Math.sqrt(haversine),
        )
    )
}

function calculateTimeScore(
    target: string | null,
    now: number,
    maximumHours: number,
) {
    if (!target) {
        return 0
    }

    const targetTime =
        new Date(
            target,
        ).getTime()

    const remainingHours =
        (
            targetTime -
            now
        ) /
        (
            60 *
            60 *
            1000
        )

    if (
        !Number.isFinite(
            remainingHours,
        ) ||
        remainingHours <= 0
    ) {
        return 0
    }

    return Math.max(
        0,
        1 -
        remainingHours /
        maximumHours,
    )
}

function calculateEventStartScore(
    startsAt: string,
    now: number,
) {
    const startTime =
        new Date(
            startsAt,
        ).getTime()

    const remainingHours =
        (
            startTime -
            now
        ) /
        (
            60 *
            60 *
            1000
        )

    if (
        !Number.isFinite(
            remainingHours,
        ) ||
        remainingHours <= 0
    ) {
        return 0
    }

    const timingScore =
        Math.exp(
            -remainingHours / 72,
        )

    const urgencyBoost =
        remainingHours <= 1
            ? 0.35
            : remainingHours <= 3
                ? 0.25
                : remainingHours <= 6
                    ? 0.15
                    : remainingHours <= 24
                        ? 0.05
                        : 0

    return (
        timingScore +
        urgencyBoost
    )
}

function calculateDistanceScore(
    event: TicketTockEvent,
    location:
        UserLocation | null,
) {
    if (
        location?.latitude ===
        null ||
        location?.latitude ===
        undefined ||
        location.longitude ===
        null ||
        location.longitude ===
        undefined ||
        event.latitude === null ||
        event.longitude === null
    ) {
        return null
    }

    const distanceKm =
        calculateDistanceKm(
            location.latitude,
            location.longitude,
            event.latitude,
            event.longitude,
        )

    return {
        score:
            1 /
            (
                1 +
                distanceKm / 50
            ),
        distanceKm,
    }
}

export function rankHomeEvents(
    events: TicketTockEvent[],
    location:
        UserLocation | null,
) {
    const now =
        Date.now()

    return events
        .map((event, index) => {
            const distance =
                calculateDistanceScore(
                    event,
                    location,
                )

            const priceDropScore =
                event.pricingStatus ===
                    "scheduled"
                    ? calculateTimeScore(
                        event.nextPriceDropAt,
                        now,
                        72,
                    )
                    : 0

            const eventStartScore =
                calculateEventStartScore(
                    event.startsAt,
                    now,
                )

            const hasDistance =
                distance !== null

            const score =
                hasDistance
                    ? eventStartScore *
                    0.55 +
                    distance.score *
                    0.25 +
                    priceDropScore *
                    0.2
                    : eventStartScore *
                    0.72 +
                    priceDropScore *
                    0.28

            return {
                event,
                score,
                distanceKm:
                    distance?.distanceKm ??
                    null,
                originalIndex: index,
            }
        })
        .sort(
            (
                first,
                second,
            ) => {
                const scoreDifference =
                    second.score -
                    first.score

                if (
                    Math.abs(
                        scoreDifference,
                    ) > 0.000001
                ) {
                    return scoreDifference
                }

                return (
                    first.originalIndex -
                    second.originalIndex
                )
            },
        )
}
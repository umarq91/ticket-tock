// lib/commerce/tockTradeFeed.ts
//
// TockTrade in one list: TicketTock tickets resold by fans and tickets from
// other apps (Ticketmaster, Puntoticket, ...), together, soonest event first.
// Used by the TockTrade page, the home page row, the event page's "on
// TockTrade" line and the app's /api/mobile/resale/feed and event details.
//
// Only tickets someone can buy right now are included:
// - TicketTock: listing active (not reserved), ticket still listed, event
//   published, public, not started, sales open and allowed on TockTrade.
// - Other apps: listing active, event more than 2 hours away (listings close
//   then, so the hand-over can finish).

import "server-only"
import { resaleEventPath, resaleEventTime } from "./resaleEvent"
import { marketDate } from "./marketDate"

import {
  Types,
} from "mongoose"

import {
  absoluteEventCoverUrl,
  eventCoverUrl,
} from "@/lib/events/defaultCover"
import { approvedExternalListingFilter } from "@/lib/commerce/externalResaleVerification"
import {
  otherAppOnSaleFilter,
} from "@/lib/commerce/otherAppCutoffs"
import {
  otherAppPlatformName,
} from "@/lib/commerce/otherAppPlatforms"
import { listingTimeZone } from "@/lib/commerce/resaleMarkets"
import {
  RESALE_EVENT_QUERY_FILTER,
} from "@/lib/commerce/resaleRules"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  EXTERNAL_RESALE_ENABLED,
  PRIMARY_TICKETING_ENABLED,
  RESALE_ENABLED,
} from "@/lib/features"
import {
  toMinorUnits,
} from "@/lib/pricing/currencyUnits"
import {
  getResalePricingSummaries,
} from "@/lib/pricing/resalePriceDrops"
import Event from "@/models/Event"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import ResaleListing from "@/models/ResaleListing"
import Ticket from "@/models/Ticket"
import TicketTier from "@/models/TicketTier"

export const TOCKTRADE_FILTERS = [
  "all",
  "week",
  "under500",
] as const

export type TockTradeFilter =
  (typeof TOCKTRADE_FILTERS)[number]

const WEEK_MS =
  7 * 24 * 60 * 60 * 1000

// "Under MXN 500" (major units; compared in minor units).
const CHEAP_LIMIT_CURRENCY = "MXN"
const CHEAP_LIMIT_MAJOR = 500

export const TOCKTRADE_FEED_MAX_LIMIT = 100

// What the app is sent for each ticket (GET /api/mobile/resale/feed).
export interface TockTradeFeedItem {
  kind:
    | "tickettock"
    | "other_app"
  id: string
  eventName: string
  eventSlug: string | null
  eventId: string | null
  imageUrl: string | null
  startsAt: string
  timeZone: string
  venueName: string
  city: string
  ticketLabel: string
  platformName: string | null
  // Minor units: what the buyer pays, fees included.
  buyerTotal: number
  currency: string
  // The seller chose a price-drop strategy and the next drop is to come.
  priceDropping: boolean
}

// The website also needs who sells it (to hide "Buy" on your own listing),
// the price breakdown and a cover path on this site.
export interface TockTradeFeedEntry
  extends TockTradeFeedItem {
  category?: string
  sellerId: string
  ticketPrice: number
  serviceFee: number
  coverPath: string | null
  deliveryMethod:
    | "platform_transfer"
    | "bearer_qr"
    | null
}

interface SearchableEntry {
  entry: TockTradeFeedEntry
  // Normalized event names, venue and city, for the search box.
  searchText: string
}

type SupportedLocale =
  | "en"
  | "es-MX"
  | "pt-BR"

interface LocalizedContent<T> {
  es?: T | null
  en?: T | null
  pt?: T | null
}

function localized<T>(
  content:
    | LocalizedContent<T>
    | null
    | undefined,
  locale: string,
): T | undefined {
  if (!content) {
    return undefined
  }

  if (locale === "pt-BR") {
    return content.pt ?? content.es ?? content.en ?? undefined
  }

  if (locale === "en") {
    return content.en ?? content.es ?? content.pt ?? undefined
  }

  return content.es ?? content.en ?? content.pt ?? undefined
}

// Lowercase, no accents: "Viña" matches "vina".
export function normalizeTockTradeSearch(
  value: string,
) {
  return value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
}

export function parseTockTradeFilter(
  value: string | null | undefined,
): TockTradeFilter {
  return TOCKTRADE_FILTERS.includes(
    value as TockTradeFilter,
  )
    ? (value as TockTradeFilter)
    : "all"
}

// TicketTock listings someone can buy now. With eventId, only that event's.
async function getTicketTockEntries({
  locale,
  now,
  eventId,
  unknownEvent,
  unknownTier,
}: {
  locale: SupportedLocale | string
  now: Date
  eventId: string | null
  unknownEvent: string
  unknownTier: string
}): Promise<
  SearchableEntry[]
> {
  const listings =
    await ResaleListing.find({
      status: "active",
      ...(eventId
        ? {
          eventId:
            new Types.ObjectId(eventId),
        }
        : {}),
    })
      .select(
        "eventId ticketTierId ticketId sellerId currency currentPrice minimumPrice customerServiceFee buyerTotal",
      )
      .sort({
        listedAt: -1,
      })
      .limit(500)
      .lean()

  if (listings.length === 0) {
    return []
  }

  const pricing =
    await getResalePricingSummaries({
      kind: "tickettock",
      listings,
    })

  const eventIds = [
    ...new Set(
      listings.map(
        (listing) =>
          listing.eventId.toString(),
      ),
    ),
  ]

  const tierIds = [
    ...new Set(
      listings.map(
        (listing) =>
          listing.ticketTierId.toString(),
      ),
    ),
  ]

  const [
    events,
    tiers,
    tickets,
  ] = await Promise.all([
    Event.find({
      _id: {
        $in: eventIds,
      },
      status: "published",
      visibility: "public",
      startsAt: {
        $gt: now,
      },
      ...RESALE_EVENT_QUERY_FILTER,
      $and: [
        {
          $or: [
            {
              salesStartAt: null,
            },
            {
              salesStartAt: {
                $lte: now,
              },
            },
          ],
        },
        {
          $or: [
            {
              salesEndAt: null,
            },
            {
              salesEndAt: {
                $gt: now,
              },
            },
          ],
        },
      ],
    })
      .select(
        "slug content startsAt timezone location coverImage",
      )
      .lean(),

    TicketTier.find({
      _id: {
        $in: tierIds,
      },
    })
      .select("content")
      .lean(),

    Ticket.find({
      _id: {
        $in: listings.map(
          (listing) => listing.ticketId,
        ),
      },
      status: "listed_for_resale",
    })
      .select("_id")
      .lean(),
  ])

  const eventMap =
    new Map(
      events.map(
        (event) => [
          event._id.toString(),
          event,
        ],
      ),
    )

  const tierMap =
    new Map(
      tiers.map(
        (tier) => [
          tier._id.toString(),
          tier,
        ],
      ),
    )

  const listedTicketIds =
    new Set(
      tickets.map(
        (ticket) =>
          ticket._id.toString(),
      ),
    )

  return listings.flatMap(
    (listing) => {
      const event =
        eventMap.get(
          listing.eventId.toString(),
        )

      const tier =
        tierMap.get(
          listing.ticketTierId.toString(),
        )

      if (
        !event ||
        !tier ||
        !listedTicketIds.has(
          listing.ticketId.toString(),
        )
      ) {
        return []
      }

      const eventName =
        localized(
          event.content,
          locale,
        )?.title ??
        unknownEvent

      const allTitles = [
        event.content?.es?.title,
        event.content?.en?.title,
        event.content?.pt?.title,
      ]

      return [
        {
          entry: {
            kind: "tickettock" as const,
            id: listing._id.toString(),
            eventName,
            eventSlug: event.slug,
            eventId: event._id.toString(),
            imageUrl:
              absoluteEventCoverUrl(event),
            coverPath:
              eventCoverUrl(event),
            startsAt:
              event.startsAt.toISOString(),
            timeZone: event.timezone,
            venueName:
              event.location.venueName,
            city: event.location.city,
            ticketLabel:
              localized(
                tier.content,
                locale,
              )?.name ??
              unknownTier,
            platformName: null,
            buyerTotal:
              listing.buyerTotal,
            currency: listing.currency,
            priceDropping:
              pricing.get(
                listing._id.toString(),
              )?.nextDropAt != null,
            sellerId:
              listing.sellerId.toString(),
            ticketPrice:
              listing.currentPrice,
            serviceFee:
              listing.customerServiceFee,
            deliveryMethod: null,
          },
          searchText:
            normalizeTockTradeSearch(
              [
                ...allTitles,
                event.location.venueName,
                event.location.city,
              ]
                .filter(Boolean)
                .join(" "),
            ),
        },
      ]
    },
  )
}

export async function publicEventOffers(slug: string) {
  const at = resaleEventTime(slug)
  if (!at || !EXTERNAL_RESALE_ENABLED || PRIMARY_TICKETING_ENABLED) return []
  await dbConnect()
  const items = await getOtherAppEntries(new Date(), at)
  return items.map(item => item.entry)
    .filter(entry => resaleEventPath(entry) === "/resale/events/" + slug)
    .sort((a, b) => a.buyerTotal - b.buyerTotal)
}

async function getOtherAppEntries(
  now: Date,
  at?: Date,
): Promise<
  SearchableEntry[]
> {
  const listings =
    await ExternalResaleListing.find({
      status: "active",
      ...approvedExternalListingFilter(),
      ...(at && { "event.startsAt": at }),
      // QR tickets sell until the start, transfers until 1 hour before.
      ...otherAppOnSaleFilter(now),
    })
      .select(
        "sellerId platform platformName deliveryMethod event ticketLabel currency listingPrice minimumPrice buyerFee",
      )
      .sort({
        "event.startsAt": 1, _id: 1,
      })
      .limit(500)
      .lean()

  const pricing =
    await getResalePricingSummaries({
      kind: "other_app",
      listings:
        listings.map(
          (listing) => ({
            _id: listing._id,
            currentPrice:
              listing.listingPrice,
            minimumPrice:
              listing.minimumPrice ??
              null,
          }),
        ),
    })

  return listings.map(
    (listing) => ({
      entry: {
        kind: "other_app" as const,
        id: listing._id.toString(),
        category: listing.event.category ?? "other",
        eventName: listing.event.name,
        eventSlug: null,
        eventId: null,
        imageUrl: null,
        coverPath: null,
        startsAt:
          listing.event.startsAt.toISOString(),
        timeZone: listingTimeZone(listing.event),
        venueName:
          listing.event.venueName,
        city: listing.event.city,
        ticketLabel: listing.ticketLabel,
        platformName:
          otherAppPlatformName(
            listing.platform,
            listing.platformName,
          ) || null,
        buyerTotal:
          listing.listingPrice +
          listing.buyerFee,
        currency: listing.currency,
        priceDropping:
          pricing.get(
            listing._id.toString(),
          )?.nextDropAt != null,
        sellerId:
          listing.sellerId.toString(),
        ticketPrice:
          listing.listingPrice,
        serviceFee: listing.buyerFee,
        deliveryMethod:
          listing.deliveryMethod,
      },
      searchText:
        normalizeTockTradeSearch(
          [
            listing.event.name,
            listing.event.venueName,
            listing.event.city,
          ].join(" "),
        ),
    }),
  )
}

export interface TockTradeFeedOptions {
  locale?: string
  // Event or venue (or city), any case, accents optional.
  q?: string | null
  day?: string | null
  filter?: TockTradeFilter
  // A TicketTock event id: only that event's TicketTock tickets.
  eventId?: string | null
  // Only events in this city (accents and case ignored).
  city?: string | null
  limit?: number
  // Leave out this person's own listings (the app's feed has no "this is
  // your listing" flag). The website keeps them and says so on the card.
  excludeSellerId?: string | null
  now?: Date
  unknownEvent?: string
  unknownTier?: string
}

export async function getTockTradeFeed(options: TockTradeFeedOptions) {
  const limit = Math.min(Math.max(Math.floor(options.limit ?? 50) || 1, 1), TOCKTRADE_FEED_MAX_LIMIT)
  return (await getMarketInventory(options)).slice(0, limit)
}

// Web filters and pagination operate on the full candidate set before the mobile response cap.
export async function getMarketInventory({
  locale = "es-MX",
  q = null,
  day = null,
  filter = "all",
  eventId = null,
  city = null,
  excludeSellerId = null,
  now = new Date(),
  unknownEvent = "Event",
  unknownTier = "General admission",
}: TockTradeFeedOptions = {}): Promise<
  TockTradeFeedEntry[]
> {
  if (!RESALE_ENABLED) {
    return []
  }

  const validEventId =
    eventId &&
    Types.ObjectId.isValid(eventId)
      ? eventId
      : null

  // An event filter that isn't a valid id matches nothing.
  if (eventId && !validEventId) {
    return []
  }

  await dbConnect()

  const [
    ticketTock,
    otherApp,
  ] = await Promise.all([
    PRIMARY_TICKETING_ENABLED
      ? getTicketTockEntries({
        locale,
        now,
        eventId: validEventId,
        unknownEvent,
        unknownTier,
      })
      : Promise.resolve([]),

    // Other-app tickets aren't tied to a TicketTock event.
    EXTERNAL_RESALE_ENABLED &&
    !validEventId
      ? getOtherAppEntries(now)
      : Promise.resolve([]),
  ])

  const query =
    normalizeTockTradeSearch(q ?? "")

  const queryWords =
    query
      ? query.split(" ")
      : []

  const cityQuery =
    normalizeTockTradeSearch(city ?? "")

  const weekEnd =
    now.getTime() + WEEK_MS

  const cheapLimit =
    toMinorUnits(
      CHEAP_LIMIT_MAJOR,
      CHEAP_LIMIT_CURRENCY,
    )

  return [
    ...ticketTock,
    ...otherApp,
  ]
    .filter(
      ({ searchText }) =>
        queryWords.every(
          (word) =>
            searchText.includes(word),
        ),
    )
    .map(
      ({ entry }) => entry,
    )
    .filter(
      (entry) =>
        !excludeSellerId ||
        entry.sellerId !==
        excludeSellerId,
    )
    .filter(
      (entry) =>
        !cityQuery ||
        // "Guadalajara" also finds "Guadalajara Centro".
        normalizeTockTradeSearch(entry.city)
          .includes(cityQuery),
    )
    .filter(
      (entry) =>
        filter === "week"
          ? new Date(entry.startsAt).getTime() <=
          weekEnd
          : filter === "under500"
            ? entry.currency ===
            CHEAP_LIMIT_CURRENCY &&
            entry.buyerTotal < cheapLimit
            : true,
    )
    .filter(entry => !day || marketDate(new Date(entry.startsAt), entry.timeZone) === day)
    .sort(
      (first, second) =>
        first.startsAt.localeCompare(
          second.startsAt,
        ) ||
        first.buyerTotal -
        second.buyerTotal,
    )

}

// For the app: only the fields in the API contract.
export function toTockTradeFeedItem(
  entry: TockTradeFeedEntry,
): TockTradeFeedItem {
  return {
    kind: entry.kind,
    id: entry.id,
    eventName: entry.eventName,
    eventSlug: entry.eventSlug,
    eventId: entry.eventId,
    imageUrl: entry.imageUrl,
    startsAt: entry.startsAt,
    timeZone: entry.timeZone,
    venueName: entry.venueName,
    city: entry.city,
    ticketLabel: entry.ticketLabel,
    platformName: entry.platformName,
    buyerTotal: entry.buyerTotal,
    currency: entry.currency,
    priceDropping: entry.priceDropping,
  }
}

export interface TockTradeResaleSummary {
  count: number
  // Minor units, what the buyer pays.
  fromPrice: number
  currency: string
}

// "3 tickets on TockTrade from MXN 1,200" for a TicketTock event.
export async function getTockTradeResaleSummary(
  eventId: string,
  now = new Date(),
): Promise<TockTradeResaleSummary | null> {
  if (
    !RESALE_ENABLED ||
    !Types.ObjectId.isValid(eventId)
  ) {
    return null
  }

  await dbConnect()

  const entries =
    await getTicketTockEntries({
      locale: "es-MX",
      now,
      eventId,
      unknownEvent: "",
      unknownTier: "",
    })

  if (entries.length === 0) {
    return null
  }

  const cheapest =
    entries.map(
      ({ entry }) => entry,
    ).reduce(
      (lowest, entry) =>
        entry.buyerTotal < lowest.buyerTotal
          ? entry
          : lowest,
    )

  return {
    count: entries.length,
    fromPrice: cheapest.buyerTotal,
    currency: cheapest.currency,
  }
}

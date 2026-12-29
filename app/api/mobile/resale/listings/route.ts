import { localeSchema } from "@/lib/validation/locale"
import {
  NextResponse,
} from "next/server"

import { absoluteEventCoverUrl } from "@/lib/events/defaultCover"
import {
  z,
} from "zod"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  ensurePriceDropScheduleIndexes,
} from "@/lib/pricing/ensurePriceDropScheduleIndexes"
import {
  planResalePriceDrop,
} from "@/lib/pricing/planResalePriceDrop"
import {
  newResalePriceDropSchedule,
} from "@/lib/pricing/resalePriceDrops"
import {
  TICKET_PRICING_OPTIONS,
} from "@/types/price-drop"
import Event from "@/models/Event"
import {
  RESALE_ENABLED,
} from "@/lib/features"
import ResaleListing from "@/models/ResaleListing"
import Ticket from "@/models/Ticket"
import TicketTier from "@/models/TicketTier"
import mongoose, { Types } from "mongoose"
import {
  RESALE_BUYER_FEE_RATE_BPS,
  RESALE_EVENT_FIELDS,
  RESALE_EVENT_QUERY_FILTER,
  RESALE_SELLER_FEE_RATE_BPS,
  calculateResaleFees,
  isEventOpenForResale,
} from "@/lib/commerce/resaleRules"
import Order from "@/models/Order"
import Payment from "@/models/Payment"
import { requireMobileUser } from "@/lib/mobile-auth/require-mobile-user"

const querySchema =
  z.object({
    locale:
      localeSchema
        .default(
          "es-MX",
        ),

    page:
      z.coerce
        .number()
        .int()
        .min(1)
        .default(1),

    pageSize:
      z.coerce
        .number()
        .int()
        .min(1)
        .max(50)
        .default(20),
  })

  const listingSchema =
  z.object({
    ticketId:
      z.string()
        .trim()
        .min(1),

    listingPrice:
      z.number()
        .int()
        .min(1),

    minimumPrice:
      z.number()
        .int()
        .min(1),

    // The promoters' pricing strategies: Fixed Price, or a schedule of
    // drops from listingPrice down to minimumPrice.
    pricingStrategy:
      z.enum(
        TICKET_PRICING_OPTIONS,
      )
        .optional()
        .default(
          "fixed_price",
        ),

    idempotencyKey:
      z.string()
        .trim()
        .min(16)
        .max(200),
  })

type SupportedLocale =
  | "en"
  | "es-MX"
  | "pt-BR"

interface LocalizedContent {
  es?: unknown
  en?: unknown
  pt?: unknown
}

function resolveContent<
  T extends LocalizedContent,
>(
  content:
    | T
    | null
    | undefined,

  locale:
    SupportedLocale,
) {
  if (!content) {
    return undefined
  }

  if (
    locale === "pt-BR"
  ) {
    return (
      content.pt ??
      content.es ??
      content.en
    )
  }

  if (locale === "en") {
    return (
      content.en ??
      content.es ??
      content.pt
    )
  }

  return (
    content.es ??
    content.en ??
    content.pt
  )
}

function jsonResponse(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(
    body,
    {
      status,
      headers:
        mobileCorsHeaders,
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,
) {
  if (!RESALE_ENABLED) {
    return jsonResponse(
      {
        success: false,
        error:
          "resale_unavailable",
      },
      404,
    )
  }

  const url =
    new URL(
      request.url,
    )

  const validation =
    querySchema.safeParse({
      locale:
        url.searchParams.get(
          "locale",
        ) ?? undefined,

      page:
        url.searchParams.get(
          "page",
        ) ?? undefined,

      pageSize:
        url.searchParams.get(
          "pageSize",
        ) ?? undefined,
    })

  if (!validation.success) {
    return jsonResponse(
      {
        success: false,
        error:
          "validation_failed",
        details:
          validation.error
            .flatten(),
      },
      422,
    )
  }

  const {
    locale,
    page,
    pageSize,
  } = validation.data

  try {
    await dbConnect()

    const now =
      new Date()

    const listings =
      await ResaleListing.find({
        status:
          "active",
      })
        .sort({
          listedAt: -1,
          _id: -1,
        })
        .limit(500)
        .lean()

    if (
      listings.length === 0
    ) {
      return jsonResponse({
        success: true,

        data: {
          listings: [],

          pagination: {
            page,
            pageSize,
            totalResults: 0,
            totalPages: 1,
            hasMore: false,
          },
        },
      })
    }

    const eventIds = [
      ...new Set(
        listings.map(
          (listing) =>
            listing.eventId
              .toString(),
        ),
      ),
    ]

    const tierIds = [
      ...new Set(
        listings.map(
          (listing) =>
            listing.ticketTierId
              .toString(),
        ),
      ),
    ]

    const ticketIds =
      listings.map(
        (listing) =>
          listing.ticketId,
      )

    const [
      events,
      tiers,
      tickets,
    ] = await Promise.all([
      Event.find({
        _id: {
          $in:
            eventIds,
        },

        status:
          "published",

        visibility:
          "public",

        startsAt: {
          $gt:
            now,
        },

        ...RESALE_EVENT_QUERY_FILTER,

        $and: [
          {
            $or: [
              {
                salesStartAt:
                  null,
              },
              {
                salesStartAt: {
                  $lte:
                    now,
                },
              },
            ],
          },

          {
            $or: [
              {
                salesEndAt:
                  null,
              },
              {
                salesEndAt: {
                  $gt:
                    now,
                },
              },
            ],
          },
        ],
      })
        .select(
          [
            "slug",
            "content",
            "startsAt",
            "endsAt",
            "timezone",
            "location",
            "coverImage",
          ].join(" "),
        )
        .lean(),

      TicketTier.find({
        _id: {
          $in:
            tierIds,
        },
      })
        .select(
          "content",
        )
        .lean(),

      Ticket.find({
        _id: {
          $in:
            ticketIds,
        },

        status:
          "listed_for_resale",
      })
        .select(
          "_id",
        )
        .lean(),
    ])

    const eventMap =
      new Map(
        events.map(
          (event) => [
            event._id
              .toString(),

            event,
          ],
        ),
      )

    const tierMap =
      new Map(
        tiers.map(
          (tier) => [
            tier._id
              .toString(),

            tier,
          ],
        ),
      )

    const validTicketIds =
      new Set(
        tickets.map(
          (ticket) =>
            ticket._id
              .toString(),
        ),
      )

    const visibleListings =
      listings.flatMap(
        (listing) => {
          const event =
            eventMap.get(
              listing.eventId
                .toString(),
            )

          const tier =
            tierMap.get(
              listing.ticketTierId
                .toString(),
            )

          if (
            !event ||
            !tier ||
            !validTicketIds.has(
              listing.ticketId
                .toString(),
            )
          ) {
            return []
          }

          const eventContent =
            resolveContent(
              event.content,
              locale,
            ) as
              | {
                title?: string
              }
              | undefined

          const tierContent =
            resolveContent(
              tier.content,
              locale,
            ) as
              | {
                name?: string
              }
              | undefined

          return [
            {
              id:
                listing._id
                  .toString(),

              sellerId:
                listing.sellerId
                  .toString(),

              ticketId:
                listing.ticketId
                  .toString(),

              event: {
                id:
                  event._id
                    .toString(),

                slug:
                  event.slug,

                title:
                  eventContent
                    ?.title ??
                  "Event",

                image:
                  absoluteEventCoverUrl(event),

                startsAt:
                  event.startsAt
                    .toISOString(),

                endsAt:
                  event.endsAt
                    ?.toISOString() ??
                  null,

                timezone:
                  event.timezone,

                venue:
                  event.location
                    .venueName,

                city:
                  event.location
                    .city,

                country:
                  event.location
                    .country,

                latitude:
                  event.location
                    .geo
                    ?.coordinates?.[1] ??
                  null,

                longitude:
                  event.location
                    .geo
                    ?.coordinates?.[0] ??
                  null,
              },

              tier: {
                id:
                  listing.ticketTierId
                    .toString(),

                name:
                  tierContent
                    ?.name ??
                  "Ticket",
              },

              currency:
                listing.currency,

              ticketPrice:
                listing.currentPrice,

              serviceFee:
                listing
                  .customerServiceFee,

              buyerTotal:
                listing.buyerTotal,

              status:
                listing.status,

              listedAt:
                listing.listedAt
                  ?.toISOString() ??
                listing.createdAt
                  .toISOString(),
            },
          ]
        },
      )

    const totalResults =
      visibleListings.length

    const totalPages =
      Math.max(
        1,
        Math.ceil(
          totalResults /
          pageSize,
        ),
      )

    const safePage =
      Math.min(
        page,
        totalPages,
      )

    const startIndex =
      (
        safePage - 1
      ) * pageSize

    const paginatedListings =
      visibleListings.slice(
        startIndex,
        startIndex +
        pageSize,
      )

    return jsonResponse({
      success: true,

      data: {
        listings:
          paginatedListings,

        pagination: {
          page:
            safePage,

          pageSize,

          totalResults,

          totalPages,

          hasMore:
            safePage <
            totalPages,
        },
      },
    })
  } catch (error) {
    console.error(
      "Mobile resale listings failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "resale_listings_failed",
      },
      500,
    )
  }
}

export async function POST(
  request: Request,
) {
  if (!RESALE_ENABLED) {
    return jsonResponse(
      {
        success: false,
        error:
          "resale_unavailable",
      },
      404,
    )
  }

  const user =
    await requireMobileUser(
      request,
    )

  if (!user) {
    return jsonResponse(
      {
        success: false,
        error:
          "authentication_required",
      },
      401,
    )
  }

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_json",
      },
      400,
    )
  }

  const validation =
    listingSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return jsonResponse(
      {
        success: false,
        error:
          "validation_failed",
        details:
          validation.error
            .flatten(),
      },
      422,
    )
  }

  const {
    ticketId,
    listingPrice,
    minimumPrice,
    pricingStrategy,
    idempotencyKey,
  } = validation.data

  if (
    !Types.ObjectId.isValid(
      ticketId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_ticket_id",
      },
      400,
    )
  }

  if (
    minimumPrice >
    listingPrice
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "minimum_price_above_listing_price",
      },
      422,
    )
  }

  try {
    await dbConnect()

    const storedIdempotencyKey =
      `resale-listing:${idempotencyKey}`

    const existingListing =
      await ResaleListing.findOne({
        idempotencyKey:
          storedIdempotencyKey,
        sellerId:
          new Types.ObjectId(
            user.id,
          ),
      })
        .select(
          [
            "_id",
            "status",
            "currentPrice",
            "minimumPrice",
            "maximumPrice",
            "currency",
            "sellerProceeds",
            "customerServiceFee",
            "buyerTotal",
          ].join(" "),
        )
        .lean()

    if (existingListing) {
      return jsonResponse({
        success: true,

        data: {
          listing: {
            id:
              existingListing
                ._id.toString(),

            status:
              existingListing.status,

            currentPrice:
              existingListing
                .currentPrice,

            minimumPrice:
              existingListing
                .minimumPrice,

            maximumPrice:
              existingListing
                .maximumPrice,

            currency:
              existingListing
                .currency,

            sellerProceeds:
              existingListing
                .sellerProceeds,

            customerServiceFee:
              existingListing
                .customerServiceFee,

            buyerTotal:
              existingListing
                .buyerTotal,
          },

          duplicate: true,
        },
      })
    }

    const ticket =
      await Ticket.findOne({
        _id:
          new Types.ObjectId(
            ticketId,
          ),

        customerId:
          new Types.ObjectId(
            user.id,
          ),
      })
        .select(
          [
            "_id",
            "customerId",
            "promoterId",
            "eventId",
            "ticketTierId",
            "status",
            "acquisitionPrice",
            "acquisitionPaymentIntentId",
            "orderId",
            "orderItemIndex",
          ].join(" "),
        )
        .lean()

    if (!ticket) {
      return jsonResponse(
        {
          success: false,
          error:
            "ticket_not_found",
        },
        404,
      )
    }

    if (
      ticket.status !==
      "active"
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "ticket_not_resellable",
        },
        409,
      )
    }

    const [
      event,
      sourceOrder,
      sourcePayment,
    ] = await Promise.all([
      Event.findById(
        ticket.eventId,
      )
        .select(
          RESALE_EVENT_FIELDS,
        )
        .lean(),

      Order.findById(
        ticket.orderId,
      )
        .select(
          "currency items.unitPrice",
        )
        .lean(),

      Payment.findOne({
        orderId:
          ticket.orderId,
      })
        .select(
          "stripePaymentIntentId",
        )
        .lean(),
    ])

    if (!sourceOrder) {
      return jsonResponse(
        {
          success: false,
          error:
            "ticket_order_not_found",
        },
        409,
      )
    }

    const sourceOrderItem =
      sourceOrder.items?.[
        ticket.orderItemIndex
      ]

    const acquisitionPrice =
      typeof ticket
        .acquisitionPrice ===
        "number" &&
      Number.isSafeInteger(
        ticket.acquisitionPrice,
      ) &&
      ticket.acquisitionPrice > 0
        ? ticket.acquisitionPrice
        : typeof sourceOrderItem
          ?.unitPrice ===
          "number" &&
          Number.isSafeInteger(
            sourceOrderItem
              .unitPrice,
          ) &&
          sourceOrderItem
            .unitPrice > 0
          ? sourceOrderItem
            .unitPrice
          : null

    const acquisitionPaymentIntentId =
      ticket
        .acquisitionPaymentIntentId ??
      sourcePayment
        ?.stripePaymentIntentId ??
      null

    if (
      acquisitionPrice ===
        null ||
      !acquisitionPaymentIntentId
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "ticket_acquisition_data_missing",
        },
        409,
      )
    }

    if (
      listingPrice >
      acquisitionPrice
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "listing_price_above_acquisition_price",
        },
        422,
      )
    }

    const now =
      new Date()

    if (
      !isEventOpenForResale(
        event,
        now,
      )
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "event_not_resellable",
        },
        409,
      )
    }

    const pricingPlan =
      planResalePriceDrop({
        kind: "tickettock",
        pricingStrategy,
        originalPrice:
          listingPrice,
        minimumPrice,
        eventStartsAt:
          new Date(
            event!.startsAt,
          ),
        now,
      })

    if (!pricingPlan.ok) {
      return jsonResponse(
        {
          success: false,
          error:
            pricingPlan.error,
        },
        422,
      )
    }

    if (pricingPlan.schedule) {
      await ensurePriceDropScheduleIndexes()
    }

    const customerServiceFeeRateBps =
      RESALE_BUYER_FEE_RATE_BPS

    const resaleCommissionRateBps =
      RESALE_SELLER_FEE_RATE_BPS

    const {
      sellerFee:
        resaleCommission,
      buyerFee:
        customerServiceFee,
      sellerProceeds,
      buyerTotal,
    } = calculateResaleFees(
      listingPrice,
    )

    const estimatedProcessingFee =
      0

    if (
      sellerProceeds <= 0
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            "resale_price_too_low",
        },
        422,
      )
    }

    const databaseSession =
      await mongoose.startSession()

    try {
      await databaseSession
        .withTransaction(
          async () => {
            const lockedTicket =
              await Ticket
                .findOneAndUpdate(
                  {
                    _id:
                      ticket._id,

                    customerId:
                      ticket.customerId,

                    status:
                      "active",
                  },

                  {
                    $set: {
                      status:
                        "listed_for_resale",

                      acquisitionPrice,

                      acquisitionPaymentIntentId,
                    },
                  },

                  {
                    new: true,
                    session:
                      databaseSession,
                  },
                )

            if (!lockedTicket) {
              throw new Error(
                "ticket_listing_conflict",
              )
            }

            const listing =
              new ResaleListing({
                ticketId:
                  ticket._id,

                replacementTicketId:
                  null,

                sellerId:
                  ticket.customerId,

                buyerId:
                  null,

                promoterId:
                  ticket.promoterId,

                eventId:
                  ticket.eventId,

                ticketTierId:
                  ticket.ticketTierId,

                currency:
                  sourceOrder.currency,

                maximumPrice:
                  acquisitionPrice,

                originalListingPrice:
                  listingPrice,

                currentPrice:
                  listingPrice,

                minimumPrice,

                resaleCommissionRateBps,

                resaleCommission,

                processingFee:
                  null,

                estimatedProcessingFee,

                sellerProceeds,

                customerServiceFeeRateBps,

                customerServiceFee,

                buyerTotal,

                sellerPaymentIntentId:
                  acquisitionPaymentIntentId,

                status:
                  "active",

                idempotencyKey:
                  storedIdempotencyKey,

                pricingScheduleId:
                  null,

                reservationId:
                  null,

                reservedBy:
                  null,

                reservationExpiresAt:
                  null,

                resaleOrderId:
                  null,

                listedAt:
                  now,

                soldAt:
                  null,

                cancelledAt:
                  null,

                expiredAt:
                  null,
              })

            // Same price-drop schedule as a promoter's ticket type.
            const schedule =
              newResalePriceDropSchedule({
                kind: "tickettock",
                plan: pricingPlan,
                listingId:
                  listing._id,
                sellerId:
                  ticket.customerId,
              })

            if (schedule) {
              listing.pricingScheduleId =
                schedule._id

              await schedule.save({
                session:
                  databaseSession,
              })
            }

            await listing.save({
              session:
                databaseSession,
            })
          },
        )

      const listing =
        await ResaleListing.findOne({
          idempotencyKey:
            storedIdempotencyKey,

          sellerId:
            new Types.ObjectId(
              user.id,
            ),
        })
          .lean()

      if (!listing) {
        throw new Error(
          "resale_listing_not_created",
        )
      }

      return jsonResponse(
        {
          success: true,

          data: {
            listing: {
              id:
                listing._id
                  .toString(),

              status:
                listing.status,

              currentPrice:
                listing.currentPrice,

              minimumPrice:
                listing.minimumPrice,

              maximumPrice:
                listing.maximumPrice,

              sellerProceeds:
                listing.sellerProceeds,

              customerServiceFee:
                listing
                  .customerServiceFee,

              buyerTotal:
                listing.buyerTotal,

              currency:
                listing.currency,

              pricingStrategy,
            },

            duplicate: false,
          },
        },
        201,
      )
    } catch (error) {
      const code =
        error instanceof Error
          ? error.message
          : "resale_listing_failed"

      if (
        code ===
        "ticket_listing_conflict"
      ) {
        return jsonResponse(
          {
            success: false,
            error: code,
          },
          409,
        )
      }

      console.error(
        "Mobile resale listing creation failed:",
        error,
      )

      return jsonResponse(
        {
          success: false,
          error:
            "resale_listing_failed",
        },
        500,
      )
    } finally {
      await databaseSession
        .endSession()
    }
  } catch (error) {
    console.error(
      "Mobile resale listing preparation failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "resale_listing_failed",
      },
      500,
    )
  }
}
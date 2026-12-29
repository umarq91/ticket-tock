import { serializeListing } from "@/lib/commerce/externalListingSerialize"
// api/mobile/resale/external-listings

// Tickets bought on other platforms, offered on the TicketTock Market.
// GET lists them (or, with ?mine=1, the signed-in seller's own); POST
// creates one. See models/ExternalResaleListing.ts for which tickets are
// accepted and why.

import {
  createHash,
} from "crypto"
import {
  z,
} from "zod"

import {
  calculateResaleFees,
  RESALE_BUYER_FEE_RATE_BPS,
  RESALE_SELLER_FEE_RATE_BPS,
} from "@/lib/commerce/resaleRules"
import {
  dbConnect,
} from "@/lib/dbConnect"
import { syncNotifications } from "@/lib/notifications/sync"
import {
  EXTERNAL_RESALE_ENABLED,
  PRIMARY_TICKETING_ENABLED,
} from "@/lib/features"
import {
  approvedExternalListingFilter,
  MAX_EVIDENCE_DATA_URL_LENGTH,
  parseReviewEvidence,
} from "@/lib/commerce/externalResaleVerification"
import { ensureExternalResaleReviewIndex } from "@/lib/commerce/ensureExternalResaleReviewIndex"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireAppOrWebUser,
} from "@/lib/mobile-auth/requireAppOrWebUser"
import { sellerCanBePaidIn } from "@/lib/commerce/resaleSellerConnect"
import { RESALE_CATEGORIES } from "@/lib/commerce/resaleCategories"
import {
  minimumResalePrice,
  RESALE_FOOTBALL_BAN_COUNTRIES,
  resaleCurrency,
  resaleTimeZones,
} from "@/lib/commerce/resaleMarkets"
import { COMMERCE_CURRENCIES } from "@/types/commerce"
import {
  ensurePriceDropScheduleIndexes,
} from "@/lib/pricing/ensurePriceDropScheduleIndexes"
import {
  checkExternalEventDate,
} from "@/lib/commerce/externalEventSuggestions"
import {
  isOtherAppOnSaleWindow,
  otherAppOnSaleFilter,
} from "@/lib/commerce/otherAppCutoffs"
import {
  planResalePriceDrop,
} from "@/lib/pricing/planResalePriceDrop"
import {
  getResalePricingSummaries,
  newResalePriceDropSchedule,
} from "@/lib/pricing/resalePriceDrops"
import {
  TICKET_PRICING_OPTIONS,
} from "@/types/price-drop"
import ExternalResaleListing, {
  EXTERNAL_DELIVERY_METHODS,
  EXTERNAL_LISTING_CLAIMING_STATUSES,
  EXTERNAL_TICKET_PLATFORMS,
} from "@/models/ExternalResaleListing"

function jsonResponse(
  body: unknown,
  status = 200,
) {
  return Response.json(
    body,
    {
      status,
      headers:
        mobileCorsHeaders,
    },
  )
}

function failure(
  error: string,
  status: number,
) {
  return jsonResponse(
    {
      success: false,
      error,
    },
    status,
  )
}

function fingerprint(
  parts: string[],
) {
  return createHash("sha256")
    .update(
      parts
        .map(part =>
          part
            .trim()
            .toLowerCase()
            .replace(/\s+/g, " "),
        )
        .join("|"),
    )
    .digest("hex")
}

const createSchema =
  z.object({
    platform:
      z.enum(
        EXTERNAL_TICKET_PLATFORMS,
      ),

    platformName:
      z.string()
        .trim()
        .max(80)
        .optional(),

    deliveryMethod:
      z.enum(
        EXTERNAL_DELIVERY_METHODS,
      ),

    // Seller's answers to the safety questions on the form.
    nameLockedToBuyer:
      z.boolean(),

    isFootballMatch:
      z.boolean(),

    event:
      z.object({
        // Older clients omit the category.
        category: z.enum(RESALE_CATEGORIES).default("other"),
        name:
          z.string()
            .trim()
            .min(2)
            .max(160),

        venueName:
          z.string()
            .trim()
            .min(2)
            .max(160),

        city:
          z.string()
            .trim()
            .min(2)
            .max(80),

        countryCode:
          z.string()
            .trim()
            .length(2)
            .transform(value =>
              value.toUpperCase(),
            ),

        startsAt:
          z.coerce.date(),

        // IANA name. Left out by older apps: the country's first zone.
        timeZone:
          z.string()
            .max(60)
            .optional(),
      }),

    ticketLabel:
      z.string()
        .trim()
        .min(1)
        .max(120),

    // The event country's currency. All prices are whole minor units
    // (cents).
    currency:
      z.enum(COMMERCE_CURRENCIES),

    acquisitionPrice:
      z.number()
        .positive(),

    listingPrice:
      z.number()
        .positive(),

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

    minimumPrice:
      z.number()
        .positive()
        .optional(),

    platformOrderReference:
      z.string()
        .trim()
        .min(3)
        .max(80)
        .optional(),

    transferEligible: z.boolean().optional(),
    sellerOwnsTicket: z.boolean().optional(),
    verificationEvidence: z.object({
      ticketScreenshot: z.string().max(MAX_EVIDENCE_DATA_URL_LENGTH),
      purchaseEvidence: z.string().max(MAX_EVIDENCE_DATA_URL_LENGTH),
    }).strict().optional(),

    qrPayload:
      z.string()
        .min(4)
        .max(4096)
        .optional(),
  })

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,
) {
  if (!EXTERNAL_RESALE_ENABLED) {
    return failure(
      "resale_unavailable",
      404,
    )
  }

  const user =
    await requireAppOrWebUser(
      request,
    )

  const mine =
    new URL(
      request.url,
    ).searchParams.get(
      "mine",
    ) === "1"

  if (mine && !user) {
    return failure(
      "authentication_required",
      401,
    )
  }

  await dbConnect()

  const now =
    new Date()

  const listings =
    await ExternalResaleListing.find(
      mine && user
        ? {
          sellerId:
            user.id,
          status: {
            $in: [
              "active",
              "reserved",
              "sold",
              "pending_review",
              "rejected",
            ],
          },
        }
        : {
          status:
            "active",
          ...approvedExternalListingFilter(),
          // QR tickets sell until the start, transfers until 1 hour
          // before (lib/commerce/otherAppCutoffs.ts).
          ...otherAppOnSaleFilter(now),
        },
    )
      .sort({
        "event.startsAt": 1,
      })
      .limit(100)
      .lean()

  const pricing =
    await getResalePricingSummaries({
      kind: "other_app",
      listings:
        listings.map(listing => ({
          _id: listing._id,
          currentPrice:
            listing.listingPrice,
          minimumPrice:
            listing.minimumPrice ??
            null,
        })),
    })

  return jsonResponse({
    success: true,
    data: {
      listings:
        listings.map(listing =>
          serializeListing(
            listing,
            user?.id ?? null,
            pricing.get(
              listing._id.toString(),
            ),
          ),
        ),
    },
  })
}

export async function POST(
  request: Request,
) {
  if (!EXTERNAL_RESALE_ENABLED) {
    return failure(
      "resale_unavailable",
      404,
    )
  }

  const user =
    await requireAppOrWebUser(
      request,
    )

  if (!user) {
    return failure(
      "authentication_required",
      401,
    )
  }

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return failure(
      "invalid_json",
      400,
    )
  }

  const validation =
    createSchema.safeParse(body)

  if (!validation.success) {
    return jsonResponse(
      {
        success: false,
        error:
          "validation_failed",
        details:
          validation.error.flatten(),
      },
      422,
    )
  }

  const input =
    validation.data

  const reviewRequired = !PRIMARY_TICKETING_ENABLED

  if (resaleCurrency(input.event.countryCode) !== input.currency) {
    return failure("country_or_currency_not_supported", 422)
  }
  const timeZones = resaleTimeZones(input.event.countryCode)
  const timeZone = input.event.timeZone ?? timeZones[0]
  if (!timeZones.includes(timeZone)) {
    return failure("time_zone_not_in_country", 422)
  }

  if (reviewRequired) {
    if (!user.emailVerified) {
      return failure("email_verification_required", 403)
    }
    if (input.platform !== "ticketmaster" ||
        input.deliveryMethod !== "platform_transfer" ||
        input.qrPayload ||
        input.transferEligible !== true ||
        input.sellerOwnsTicket !== true) {
      return failure("ticketmaster_transfer_required", 422)
    }
    if (!input.verificationEvidence ||
        !parseReviewEvidence(input.verificationEvidence.ticketScreenshot) ||
        !parseReviewEvidence(input.verificationEvidence.purchaseEvidence)) {
      return failure("verification_evidence_required", 422)
    }
  }

  // Sellers must be able to receive this currency before listing, so the
  // money can be sent once it's released.
  if (!(await sellerCanBePaidIn(user.id, input.currency))) {
    return failure("seller_payout_account_required", 409)
  }

  // Named tickets that can't be changed can't be handed over safely: the
  // buyer could be turned away at the door.
  if (input.nameLockedToBuyer) {
    return failure(
      "named_ticket_not_accepted",
      422,
    )
  }

  if (
    input.isFootballMatch &&
    RESALE_FOOTBALL_BAN_COUNTRIES.includes(
      input.event.countryCode,
    )
  ) {
    return failure(
      "football_resale_not_allowed",
      422,
    )
  }

  if (
    !isOtherAppOnSaleWindow(
      input.deliveryMethod,
      input.event.startsAt,
      new Date(),
    )
  ) {
    return failure(
      "event_too_soon",
      422,
    )
  }

  if (
    (
      !Number.isInteger(
        input.acquisitionPrice,
      ) ||
      !Number.isInteger(
        input.listingPrice,
      )
    )
  ) {
    return failure(
      "invalid_price",
      422,
    )
  }

  if (input.listingPrice < minimumResalePrice(input.currency)) {
    return failure("resale_price_too_low", 422)
  }

  if (
    input.listingPrice >
    input.acquisitionPrice
  ) {
    return failure(
      "price_above_amount_paid",
      422,
    )
  }

  if (
    input.minimumPrice !== undefined &&
    !Number.isInteger(
      input.minimumPrice,
    )
  ) {
    return failure(
      "invalid_price",
      422,
    )
  }

  const pricingPlan =
    planResalePriceDrop({
      kind: "other_app",
      deliveryMethod:
        input.deliveryMethod,
      pricingStrategy:
        input.pricingStrategy,
      originalPrice:
        input.listingPrice,
      minimumPrice:
        input.minimumPrice ??
        input.listingPrice,
      eventStartsAt:
        input.event.startsAt,
      now: new Date(),
    })

  if (!pricingPlan.ok) {
    return failure(
      pricingPlan.error,
      422,
    )
  }

  if (
    pricingPlan.schedule &&
    calculateResaleFees(
      input.minimumPrice ?? 0,
    ).sellerProceeds <= 0
  ) {
    return failure(
      "resale_price_too_low",
      422,
    )
  }

  if (
    input.platform === "other" &&
    !input.platformName
  ) {
    return failure(
      "platform_name_required",
      422,
    )
  }

  let ticketFingerprint: string

  if (
    input.deliveryMethod ===
    "bearer_qr"
  ) {
    if (!input.qrPayload) {
      return failure(
        "qr_required",
        422,
      )
    }

    // The QR content alone identifies the ticket, whoever lists it.
    ticketFingerprint =
      fingerprint([
        "qr",
        input.qrPayload,
      ])
  } else {
    if (!input.platformOrderReference) {
      return failure(
        "order_reference_required",
        422,
      )
    }

    ticketFingerprint =
      fingerprint([
        "transfer",
        input.platform,
        input.platformName ?? "",
        input.platformOrderReference,
        input.ticketLabel,
      ])
  }

  const {
    sellerFee,
    buyerFee,
    sellerProceeds,
  } = calculateResaleFees(
    input.listingPrice,
  )

  if (sellerProceeds <= 0) {
    return failure(
      "resale_price_too_low",
      422,
    )
  }

  await dbConnect()

  if (reviewRequired) {
    await ensureExternalResaleReviewIndex()
  }

  const duplicate =
    await ExternalResaleListing.exists({
      ticketFingerprint,
      status: {
        $in: EXTERNAL_LISTING_CLAIMING_STATUSES,
      },
    })

  if (duplicate) {
    return failure(
      "ticket_already_listed",
      409,
    )
  }

  if (pricingPlan.schedule && !reviewRequired) {
    await ensurePriceDropScheduleIndexes()
  }

  // Compare the seller's start time with what we know about the event. More
  // than 1 hour off: the listing still goes up, flagged for an admin, and
  // its payouts wait until someone checks.
  const dateCheck =
    await checkExternalEventDate({
      event:
        input.event,
      sellerId:
        user.id,
    })

  try {
    const listing =
      new ExternalResaleListing({
        sellerId:
          user.id,
        platform:
          input.platform,
        platformName:
          input.platform === "other"
            ? input.platformName
            : null,
        deliveryMethod:
          input.deliveryMethod,
        event:
          { ...input.event, timeZone },
        dateCheck: {
          status:
            dateCheck.status,
          referenceSource:
            dateCheck.referenceSource,
          referenceStartsAt:
            dateCheck.referenceStartsAt,
          sellerStartsAt: null,
          checkedAt: null,
          checkedBy: null,
        },
        ticketLabel:
          input.ticketLabel,
        currency:
          input.currency,
        acquisitionPrice:
          input.acquisitionPrice,
        listingPrice:
          input.listingPrice,
        originalListingPrice:
          input.listingPrice,
        minimumPrice:
          pricingPlan.schedule
            ? input.minimumPrice
            : null,
        sellerFeeRateBps:
          RESALE_SELLER_FEE_RATE_BPS,
        buyerFeeRateBps:
          RESALE_BUYER_FEE_RATE_BPS,
        sellerFee,
        buyerFee,
        sellerProceeds,
        ticketFingerprint,
        platformOrderReference:
          input.deliveryMethod ===
          "platform_transfer"
            ? input.platformOrderReference
            : null,
        qrPayload:
          input.deliveryMethod ===
          "bearer_qr"
            ? input.qrPayload
            : null,
        verification: reviewRequired ? {
          status: "pending",
          submittedAt: new Date(),
          pricingStrategy: input.pricingStrategy,
          transferEligible: input.transferEligible,
          sellerOwnsTicket: input.sellerOwnsTicket,
        } : null,
        verificationEvidence: reviewRequired ? input.verificationEvidence : null,
        status:
          reviewRequired ? "pending_review" : "active",
      })

    // Same price-drop schedule as a promoter's ticket type. Saved after
    // the listing (which can lose a duplicate race); the worker cancels a
    // schedule whose listing is gone.
    const schedule =
      reviewRequired ? null : newResalePriceDropSchedule({
        kind: "other_app",
        plan: pricingPlan,
        listingId: listing._id,
        sellerId: user.id,
      })

    if (schedule) {
      listing.pricingScheduleId =
        schedule._id
    }

    await listing.save()

    if (schedule) {
      await schedule.save()
    }

    await syncNotifications("resale_listing", listing._id)

    const summaries =
      await getResalePricingSummaries({
        kind: "other_app",
        listings: [
          {
            _id: listing._id,
            currentPrice:
              listing.listingPrice,
            minimumPrice:
              listing.minimumPrice,
          },
        ],
      })

    return jsonResponse(
      {
        success: true,
        data: {
          listing:
            serializeListing(
              listing.toObject(),
              user.id,
              summaries.get(
                listing._id.toString(),
              ),
            ),
        },
      },
      201,
    )
  } catch (error) {
    // Lost a race with another listing of the same ticket.
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      return failure(
        "ticket_already_listed",
        409,
      )
    }

    throw error
  }
}

// api/mobile/resale/external-listings/[listingId]

// DELETE: the seller withdraws a ticket from another platform that has not
// been bought. Its code becomes free to list again.

import {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import { syncNotifications } from "@/lib/notifications/sync"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireAppOrWebUser,
} from "@/lib/mobile-auth/requireAppOrWebUser"
import {
  stopResalePriceDrop,
} from "@/lib/pricing/resalePriceDrops"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import { serializeListing } from "@/lib/commerce/externalListingSerialize"
import { approvedExternalListingFilter } from "@/lib/commerce/externalResaleVerification"
import { otherAppOnSaleFilter } from "@/lib/commerce/otherAppCutoffs"
import { EXTERNAL_RESALE_ENABLED } from "@/lib/features"
import { getResalePricingSummaries } from "@/lib/pricing/resalePriceDrops"
import { apiFailure, apiResponse } from "@/lib/mobile/apiResponse"

export async function GET(request: Request, { params }: RouteProps) {
  if (!EXTERNAL_RESALE_ENABLED) return apiFailure("resale_unavailable", 404)
  const { listingId } = await params
  if (!Types.ObjectId.isValid(listingId)) return apiFailure("invalid_listing_id", 400)
  const user = await requireAppOrWebUser(request)
  await dbConnect()
  const listing = await ExternalResaleListing.findOne({
    _id: listingId,
    $or: [
      { status: "active", ...approvedExternalListingFilter(), ...otherAppOnSaleFilter(new Date()) },
      ...(user ? [{ sellerId: user.id }] : []),
    ],
  }).lean()
  if (!listing) return apiFailure("listing_not_found", 404)
  const pricing = await getResalePricingSummaries({ kind: "other_app", listings: [{
    _id: listing._id, currentPrice: listing.listingPrice, minimumPrice: listing.minimumPrice ?? null,
  }] })
  return apiResponse({ success: true, data: {
    listing: serializeListing(listing, user?.id ?? null, pricing.get(listing._id.toString())),
  } })
}

interface RouteProps {
  params: Promise<{
    listingId: string
  }>
}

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

export function OPTIONS() {
  return mobileOptionsResponse()
}

// Sellers can always withdraw an unsold listing, even with the Market
// switched off.
export async function DELETE(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const user =
    await requireAppOrWebUser(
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

  const {
    listingId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      listingId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_listing_id",
      },
      400,
    )
  }

  await dbConnect()

  const listing =
    await ExternalResaleListing.findOneAndUpdate(
      {
        _id:
          listingId,
        sellerId:
          user.id,
        status: { $in: ["active", "pending_review"] },
      },
      {
        $set: {
          status:
            "cancelled",
          cancelledAt:
            new Date(),
        },
      },
      {
        new: true,
      },
    )
      .select("_id status")
      .lean()

  if (!listing) {
    return jsonResponse(
      {
        success: false,
        error:
          "listing_not_cancellable",
      },
      409,
    )
  }

  await syncNotifications("resale_listing", listing._id)

  return jsonResponse({
    success: true,
    data: {
      id:
        listing._id.toString(),
      status:
        listing.status,
    },
  })
}

// PATCH { pricingStrategy: "fixed_price" }: the seller stops the price
// drops. The listing keeps the price it has reached.
export async function PATCH(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const user =
    await requireAppOrWebUser(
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

  const body =
    await request
      .json()
      .catch(() => null)

  if (
    body?.pricingStrategy !==
    "fixed_price"
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "validation_failed",
      },
      422,
    )
  }

  const {
    listingId,
  } = await params

  const stopped =
    await stopResalePriceDrop({
      kind: "other_app",
      listingId,
      sellerId:
        user.id,
    })

  if (!stopped) {
    return jsonResponse(
      {
        success: false,
        error:
          "resale_listing_not_found",
      },
      404,
    )
  }

  return jsonResponse({
    success: true,
    data: {
      pricingStrategy:
        "fixed_price",
    },
  })
}

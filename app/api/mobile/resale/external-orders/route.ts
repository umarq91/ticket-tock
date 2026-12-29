// api/mobile/resale/external-orders

// GET: the signed-in user's purchases and sales of tickets from other
// platforms (paid ones only).

import {
  serializeExternalOrder,
} from "@/lib/commerce/externalResaleSerialize"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireAppOrWebUser,
} from "@/lib/mobile-auth/requireAppOrWebUser"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,
) {
  const user =
    await requireAppOrWebUser(
      request,
    )

  if (!user) {
    return Response.json(
      {
        success: false,
        error:
          "authentication_required",
      },
      {
        status: 401,
        headers:
          mobileCorsHeaders,
      },
    )
  }

  await dbConnect()

  const orders =
    await ExternalResaleOrder.find({
      $or: [
        {
          buyerId:
            user.id,
        },
        {
          sellerId:
            user.id,
        },
      ],
      paidAt: {
        $ne: null,
      },
    })
      .sort({
        eventStartsAt: 1,
      })
      .limit(100)
      .lean()

  const listings =
    await ExternalResaleListing.find({
      _id: {
        $in:
          orders.map(order =>
            order.listingId,
          ),
      },
    })
      .select("platform platformName event ticketLabel")
      .lean()

  const listingById =
    new Map(
      listings.map(listing => [
        listing._id.toString(),
        listing,
      ]),
    )

  const data =
    await Promise.all(
      orders.map(order =>
        serializeExternalOrder({
          order,
          listing:
            listingById.get(
              order.listingId.toString(),
            ) ?? null,
          viewerId:
            user.id,
          includeQr:
            false,
        }),
      ),
    )

  return Response.json(
    {
      success: true,
      data: {
        orders:
          data,
      },
    },
    {
      headers:
        mobileCorsHeaders,
    },
  )
}

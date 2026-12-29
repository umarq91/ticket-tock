// api/mobile/resale/external-orders/[orderId]

// GET: one purchase or sale of a ticket from another platform. The buyer of
// a paid bearer-QR ticket receives its QR code here.

import {
  Types,
} from "mongoose"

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

interface RouteProps {
  params: Promise<{
    orderId: string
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

export async function GET(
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
    orderId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      orderId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_order_id",
      },
      400,
    )
  }

  await dbConnect()

  const order =
    await ExternalResaleOrder.findOne({
      _id:
        orderId,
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

  if (!order) {
    return jsonResponse(
      {
        success: false,
        error:
          "order_not_found",
      },
      404,
    )
  }

  const isBuyer =
    order.buyerId.toString() ===
    user.id

  const listing =
    await ExternalResaleListing.findById(
      order.listingId,
    )
      .select(
        isBuyer
          ? "+qrPayload platform platformName event ticketLabel"
          : "platform platformName event ticketLabel",
      )
      .lean()

  // Evidence for claims: when the buyer first saw the code.
  if (
    isBuyer &&
    order.deliveryMethod ===
    "bearer_qr" &&
    !order.qrFirstViewedAt
  ) {
    order.qrFirstViewedAt =
      new Date()
    await order.save()
  }

  return jsonResponse({
    success: true,
    data: {
      order:
        await serializeExternalOrder({
          order:
            order.toObject(),
          listing,
          viewerId:
            user.id,
          includeQr:
            isBuyer,
          qrPayload:
            listing?.qrPayload ?? null,
        }),
    },
  })
}

// app/api/orders/[orderId]/status/route.ts

import {
  Types,
} from "mongoose"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  dbConnect,
} from "@/lib/dbConnect"
import Order from "@/models/Order"
import Ticket from "@/models/Ticket"

interface RouteProps {
  params: Promise<{
    orderId: string
  }>
}

export async function GET(
  _request: Request,
  {
    params,
  }: RouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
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
    return apiError(
      "invalid_order_id",
      400,
    )
  }

  await dbConnect()

  const order =
    await Order.findOne({
      _id: orderId,
      customerId:
        session.user.id,
    })
      .select(
        "status orderNumber total currency paidAt",
      )
      .lean()

  if (!order) {
    return apiError(
      "order_not_found",
      404,
    )
  }

  const ticketCount =
    order.status === "paid"
      ? await Ticket.countDocuments({
          orderId:
            order._id,
        })
      : 0

  return apiSuccess({
    order: {
      id:
        order._id.toString(),
      orderNumber:
        order.orderNumber,
      status:
        order.status,
      total:
        order.total,
      currency:
        order.currency,
      paidAt:
        order.paidAt ??
        null,
      ticketCount,
    },
  })
}
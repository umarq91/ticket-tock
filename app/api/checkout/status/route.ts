import {
  NextResponse,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  dbConnect,
} from "@/lib/dbConnect"
import { Types } from "mongoose"

import Order from "@/models/Order"

export async function GET(
  request: Request,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "authentication_required",
      },
      {
        status: 401,
      },
    )
  }

  const requestUrl =
    new URL(
      request.url,
    )

  const checkoutSessionId =
    requestUrl.searchParams.get(
      "session_id",
    )

  // Paid in full with TockCredit: no Stripe session, looked up by order.
  const orderId =
    requestUrl.searchParams.get(
      "order_id",
    )

  const bySession =
    !!checkoutSessionId &&
    checkoutSessionId.startsWith(
      "cs_",
    )

  const byOrder =
    !bySession &&
    !!orderId &&
    Types.ObjectId.isValid(
      orderId,
    )

  if (!bySession && !byOrder) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "invalid_session_id",
      },
      {
        status: 400,
      },
    )
  }

  await dbConnect()

  const order =
    await Order.findOne({
      ...(bySession
        ? {
          stripeCheckoutSessionId:
            checkoutSessionId,
        }
        : {
          _id: orderId,
        }),

      customerId:
        session.user.id,
    })
      .select(
        "orderNumber status",
      )
      .lean()

  if (!order) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "order_not_found",
      },
      {
        status: 404,
      },
    )
  }

  return NextResponse.json({
    ok: true,

    orderId:
      order._id.toString(),

    orderNumber:
      order.orderNumber,

    status:
      order.status,
  })
}
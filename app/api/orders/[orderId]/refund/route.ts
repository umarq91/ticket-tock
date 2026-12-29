// app/api/orders/[orderId]/refund/route.ts

import type {
  NextRequest,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  RefundError,
  requestTicketRefund,
} from "@/lib/commerce/requestTicketRefund"
import {
  requestRefundSchema,
} from "@/lib/validation/refund"

interface RouteProps {
  params: Promise<{
    orderId: string
  }>
}

export async function POST(
  request: NextRequest,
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

  let body: unknown

  try {
    body =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validation =
    requestRefundSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
      validation.error.flatten(),
    )
  }

  try {
    const refund =
      await requestTicketRefund({
        orderId,

        customerId:
          session.user.id,

        ticketIds:
          validation.data
            .ticketIds,

        reason:
          validation.data
            .reason,
      })

    return apiSuccess(
      refund,
      202,
    )
  } catch (error) {
    if (
      error instanceof
      RefundError
    ) {
      return apiError(
        error.code,
        error.status,
      )
    }

    console.error(
      "Refund request error:",
      error,
    )

    return apiError(
      "refund_creation_failed",
      500,
    )
  }
}
// app/api/checkout/reserve/route.ts

import type {
  NextRequest,
} from "next/server"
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
  ReservationError,
  reserveTickets,
} from "@/lib/commerce/reserveTickets"
import {
  reserveTicketsSchema,
} from "@/lib/validation/checkout"

export async function POST(
  request: NextRequest,
) {
  const session =
    await auth()

  if (
    !session?.user?.id ||
    !session.user.email
  ) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  const idempotencyKey =
    request.headers
      .get(
        "Idempotency-Key",
      )
      ?.trim()

  if (
    !idempotencyKey ||
    idempotencyKey.length <
      16 ||
    idempotencyKey.length >
      200
  ) {
    return apiError(
      "invalid_idempotency_key",
      400,
    )
  }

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
    reserveTicketsSchema.safeParse(
      body,
    )

  if (!validation.success) {
    return apiError(
      "validation_failed",
      422,
      validation.error.flatten(),
    )
  }

  if (
    !Types.ObjectId.isValid(
      validation.data
        .ticketTierId,
    )
  ) {
    return apiError(
      "invalid_ticket_tier_id",
      400,
    )
  }

  try {
    const reservation =
      await reserveTickets({
        customerId:
          session.user.id,

        customerEmail:
          session.user.email,

        ticketTierId:
          validation.data
            .ticketTierId,

        quantity:
          validation.data
            .quantity,

        idempotencyKey,
      })

    return apiSuccess(
      reservation,
      reservation.reused
        ? 200
        : 201,
    )
  } catch (error) {
    if (
      error instanceof
      ReservationError
    ) {
      return apiError(
        error.code,
        error.status,
      )
    }

    console.error(
      "Reservation error:",
      error,
    )

    return apiError(
      "reservation_failed",
      500,
    )
  }
}
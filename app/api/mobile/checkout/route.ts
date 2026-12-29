import { localeSchema } from "@/lib/validation/locale"
import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  CheckoutError,
  createCheckoutSession,
} from "@/lib/commerce/createCheckoutSession"

import {
  ReservationError,
  reserveTickets,
} from "@/lib/commerce/reserveTickets"

export const runtime =
  "nodejs"

const checkoutSchema =
  z.object({
    ticketTierId:
      z.string().min(1),

    quantity:
      z.number()
        .int()
        .min(1)
        .max(20),

    idempotencyKey:
      z.string()
        .min(16)
        .max(200),

    // "Use TockCredit" in the price summary.
    useTockCredit:
      z.boolean()
        .optional()
        .default(false),

    locale:
      localeSchema
        .optional()
        .default(
          "es-MX",
        ),
  })

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request: Request,
) {
  const user =
    await requireMobileUser(
      request,
    )

  if (
    !user ||
    !user.email
  ) {
    return NextResponse.json(
      {
        ok: false,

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

  let requestBody:
    unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return NextResponse.json(
      {
        ok: false,

        error:
          "invalid_json",
      },
      {
        status: 400,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  const validationResult =
    checkoutSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return NextResponse.json(
      {
        ok: false,

        error:
          "validation_failed",
      },
      {
        status: 422,

        headers:
          mobileCorsHeaders,
      },
    )
  }

  try {
    const reservation =
      await reserveTickets({
        customerId:
          user.id,

        customerEmail:
          user.email,

        ticketTierId:
          validationResult
            .data
            .ticketTierId,

        quantity:
          validationResult
            .data
            .quantity,

        idempotencyKey:
          validationResult
            .data
            .idempotencyKey,
      })

    const checkout =
      await createCheckoutSession({
        orderId:
          reservation.orderId,

        useTockCredit:
          validationResult
            .data
            .useTockCredit,

        customerId:
          user.id,

        locale:
          validationResult
            .data
            .locale,

        source:
          "mobile",
      })

    return NextResponse.json(
      {
        ok: true,

        orderId:
          reservation.orderId,

        checkoutUrl:
          checkout.checkoutUrl,

        // Paid in full with TockCredit: no card step, tickets are issued.
        paidWithTockCredit:
          checkout.paidWithTockCredit,

        expiresAt:
          reservation.expiresAt,
      },
      {
        headers:
          mobileCorsHeaders,
      },
    )
  } catch (error) {
    if (
      error instanceof
      ReservationError ||
      error instanceof
      CheckoutError
    ) {
      return NextResponse.json(
        {
          ok: false,

          error:
            error.code,
        },
        {
          status:
            error.status,

          headers:
            mobileCorsHeaders,
        },
      )
    }

    console.error(
      "Mobile checkout route error:",
      error,
    )

    return NextResponse.json(
      {
        ok: false,

        error:
          "checkout_failed",
      },
      {
        status: 500,

        headers:
          mobileCorsHeaders,
      },
    )
  }
}
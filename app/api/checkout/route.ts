import {
  NextResponse,
} from "next/server"
import {
  getLocale,
} from "next-intl/server"
import {
  z,
} from "zod"

import {
  auth,
} from "@/auth"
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
  })

export async function POST(
  request: Request,
) {
  const session =
    await auth()

  if (
    !session?.user?.id ||
    !session.user.email
  ) {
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

  let requestBody: unknown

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
      },
    )
  }

  try {
    const locale =
      await getLocale()

    const reservation =
      await reserveTickets({
        customerId:
          session.user.id,

        customerEmail:
          session.user.email,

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
          session.user.id,

        locale,
      })

    return NextResponse.json({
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
    })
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
        },
      )
    }

    console.error(
      "Checkout route error:",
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
      },
    )
  }
}
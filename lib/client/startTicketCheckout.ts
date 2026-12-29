// lib/client/startTicketCheckout.ts

interface StartTicketCheckoutParams {
  ticketTierId: string
  quantity: number
}

interface ApiResult {
  ok: boolean

  data?: {
    orderId?: string
    checkoutUrl?: string
  }

  error?: {
    code?: string
  }
}

export class ClientCheckoutError extends Error {
  code: string

  constructor(
    code: string,
  ) {
    super(code)

    this.name =
      "ClientCheckoutError"

    this.code = code
  }
}

export async function startTicketCheckout({
  ticketTierId,
  quantity,
}: StartTicketCheckoutParams) {
  const idempotencyKey =
    crypto.randomUUID()

  const reservationResponse =
    await fetch(
      "/api/checkout/reserve",
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",

          "Idempotency-Key":
            idempotencyKey,
        },

        body: JSON.stringify({
          ticketTierId,
          quantity,
        }),
      },
    )

  const reservation =
    (await reservationResponse.json()) as
      ApiResult

  const orderId =
    reservation.data?.orderId

  if (
    !reservationResponse.ok ||
    !reservation.ok ||
    !orderId
  ) {
    throw new ClientCheckoutError(
      reservation.error?.code ??
        "reservation_failed",
    )
  }

  const checkoutResponse =
    await fetch(
      "/api/checkout/session",
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          orderId,
        }),
      },
    )

  const checkout =
    (await checkoutResponse.json()) as
      ApiResult

  const checkoutUrl =
    checkout.data
      ?.checkoutUrl

  if (
    !checkoutResponse.ok ||
    !checkout.ok ||
    !checkoutUrl
  ) {
    throw new ClientCheckoutError(
      checkout.error?.code ??
        "checkout_creation_failed",
    )
  }

  window.location.assign(
    checkoutUrl,
  )
}
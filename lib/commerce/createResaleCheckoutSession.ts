import mongoose, {
  Types,
} from "mongoose"

import type Stripe from "stripe"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  stripe,
} from "@/lib/stripe"

import Event from "@/models/Event"
import ResaleListing from "@/models/ResaleListing"
import ResaleOrder from "@/models/ResaleOrder"
import TicketTier from "@/models/TicketTier"
import User from "@/models/User"

const MINIMUM_CHECKOUT_SECONDS =
  30 * 60

interface CreateResaleCheckoutSessionParams {
  resaleOrderId: string
  buyerId: string
  locale: string
  // "mobile" when bought in the app: Stripe then returns to a page that
  // hands the buyer back to the app.
  source?: "web" | "mobile"
}

export class ResaleCheckoutError extends Error {
  code: string
  status: number

  constructor(
    code: string,
    status: number,
  ) {
    super(code)

    this.name =
      "ResaleCheckoutError"

    this.code =
      code

    this.status =
      status
  }
}

function getApplicationUrl() {
  const value =
    process.env.APP_URL ??
    process.env
      .NEXT_PUBLIC_APP_URL

  if (!value) {
    throw new Error(
      "NEXT_PUBLIC_APP_URL is not configured.",
    )
  }

  return value.replace(
    /\/+$/,
    "",
  )
}

export async function createResaleCheckoutSession({
  resaleOrderId,
  buyerId,
  locale,
  source = "web",
}: CreateResaleCheckoutSessionParams) {
  if (
    !Types.ObjectId.isValid(
      resaleOrderId,
    ) ||
    !Types.ObjectId.isValid(
      buyerId,
    )
  ) {
    throw new ResaleCheckoutError(
      "invalid_request",
      400,
    )
  }

  await dbConnect()

  const [
    order,
    buyer,
  ] = await Promise.all([
    ResaleOrder.findOne({
      _id:
        new Types.ObjectId(
          resaleOrderId,
        ),

      buyerId:
        new Types.ObjectId(
          buyerId,
        ),
    }),

    User.findById(
      buyerId,
    )
      .select(
        "email stripeCustomerId",
      )
      .lean(),
  ])

  if (!order) {
    throw new ResaleCheckoutError(
      "resale_order_not_found",
      404,
    )
  }

  if (!buyer?.email) {
    throw new ResaleCheckoutError(
      "buyer_not_found",
      404,
    )
  }

  if (
    order.status ===
    "paid"
  ) {
    throw new ResaleCheckoutError(
      "resale_order_already_paid",
      409,
    )
  }

  if (
    ![
      "pending",
      "checkout_created",
    ].includes(
      order.status,
    )
  ) {
    throw new ResaleCheckoutError(
      "resale_order_not_payable",
      409,
    )
  }

  const now =
    new Date()

  if (
    order.expiresAt <=
    new Date(
      now.getTime() +
      MINIMUM_CHECKOUT_SECONDS *
      1000,
    )
  ) {
    throw new ResaleCheckoutError(
      "resale_reservation_expiring",
      409,
    )
  }

  const listing =
    await ResaleListing.findOne({
      _id:
        order.listingId,

      status:
        "reserved",

      reservedBy:
        order.buyerId,

      resaleOrderId:
        order._id,

      reservationExpiresAt: {
        $gt:
          now,
      },
    }).lean()

  if (!listing) {
    throw new ResaleCheckoutError(
      "resale_listing_reservation_invalid",
      409,
    )
  }

  if (
    order.stripeCheckoutSessionId
  ) {
    const existingSession =
      await stripe.checkout.sessions.retrieve(
        order.stripeCheckoutSessionId,
      )

    if (
      existingSession.status ===
        "open" &&
      existingSession.url
    ) {
      return {
        resaleOrderId:
          order._id.toString(),

        checkoutUrl:
          existingSession.url,

        sessionId:
          existingSession.id,
      }
    }
  }

  const [
    event,
    ticketTier,
  ] = await Promise.all([
    Event.findById(
      order.eventId,
    )
      .select(
        "slug content status startsAt",
      )
      .lean(),

    TicketTier.findById(
      order.ticketTierId,
    )
      .select(
        "content",
      )
      .lean(),
  ])

  if (
    !event ||
    event.status !==
      "published" ||
    event.startsAt <=
      now
  ) {
    throw new ResaleCheckoutError(
      "event_unavailable",
      409,
    )
  }

  const eventTitle =
    locale === "en"
      ? event.content?.en
        ?.title ??
      event.content?.es
        ?.title ??
      "Ticket-Tock event"
      : locale === "pt-BR"
        ? event.content?.pt
          ?.title ??
        event.content?.es
          ?.title ??
        "Evento Ticket-Tock"
        : event.content?.es
          ?.title ??
        event.content?.en
          ?.title ??
        "Evento Ticket-Tock"

  const tierName =
    locale === "en"
      ? ticketTier?.content
        ?.en?.name ??
      ticketTier?.content
        ?.es?.name ??
      "Resale ticket"
      : locale === "pt-BR"
        ? ticketTier?.content
          ?.pt?.name ??
        ticketTier?.content
          ?.es?.name ??
        "Ingresso de revenda"
        : ticketTier?.content
          ?.es?.name ??
        ticketTier?.content
          ?.en?.name ??
        "Entrada de reventa"

  const lineItems:
    Stripe.Checkout.SessionCreateParams.LineItem[] =
    [
      {
        quantity:
          1,

        price_data: {
          currency:
            order.currency.toLowerCase(),

          unit_amount:
            order.ticketPrice,

          product_data: {
            name:
              `${eventTitle} – ${tierName}`,

            description:
              locale === "en"
                ? "Verified Ticket-Tock resale ticket"
                : locale === "pt-BR"
                  ? "Ingresso verificado de revenda Ticket-Tock"
                  : "Entrada de reventa verificada por Ticket-Tock",

            metadata: {
              resaleOrderId:
                order._id.toString(),

              listingId:
                order.listingId.toString(),

              eventId:
                order.eventId.toString(),

              ticketTierId:
                order.ticketTierId.toString(),

              saleType:
                "ticket_resale",
            },
          },
        },
      },
    ]

  if (
    order.customerServiceFee >
    0
  ) {
    const serviceFeeName =
      locale === "en"
        ? "Ticket-Tock service fee"
        : locale === "pt-BR"
          ? "Taxa de serviço Ticket-Tock"
          : "Cargo de servicio Ticket-Tock"

    lineItems.push({
      quantity:
        1,

      price_data: {
        currency:
          order.currency.toLowerCase(),

        unit_amount:
          order.customerServiceFee,

        product_data: {
          name:
            serviceFeeName,

          metadata: {
            resaleOrderId:
              order._id.toString(),

            feeType:
              "customer_service_fee",

            saleType:
              "ticket_resale",
          },
        },
      },
    })
  }

  const metadata = {
    checkoutType:
      "ticket_resale",

    resaleOrderId:
      order._id.toString(),

    resaleOrderNumber:
      order.orderNumber,

    listingId:
      order.listingId.toString(),

    sourceTicketId:
      order.sourceTicketId.toString(),

    sellerId:
      order.sellerId.toString(),

    buyerId:
      order.buyerId.toString(),

    promoterId:
      order.promoterId.toString(),

    eventId:
      order.eventId.toString(),
  }

  const applicationUrl =
    getApplicationUrl()

  let checkoutSession:
    Stripe.Checkout.Session

  try {
    checkoutSession =
      await stripe.checkout.sessions.create(
        {
          mode:
            "payment",

          client_reference_id:
            order._id.toString(),

          line_items:
            lineItems,

          customer_email:
            buyer.stripeCustomerId
              ? undefined
              : buyer.email,

          customer:
            buyer.stripeCustomerId ??
            undefined,

          customer_creation:
            buyer.stripeCustomerId
              ? undefined
              : "always",

          locale:
            locale === "en"
              ? "en"
              : "es-419",

          expires_at:
            Math.floor(
              order.expiresAt.getTime() /
              1000,
            ),

          success_url:
            source === "mobile"
              ? `${applicationUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}&source=mobile`
              : `${applicationUrl}/resale/checkout/success?session_id={CHECKOUT_SESSION_ID}`,

          cancel_url:
            `${applicationUrl}/resale?checkout=cancelled`,

          metadata,

          payment_intent_data: {
            metadata,

            transfer_group:
              `RESALE_${order._id.toString()}`,
          },

          invoice_creation: {
            enabled:
              true,

            invoice_data: {
              metadata,
            },
          },

          billing_address_collection:
            "auto",

          // No phone number: Stripe Checkout can't make it optional, and asking for

          // it interrupts payment. The receipt email is enough to reach the buyer.

          submit_type:
            "pay",
        },

        {
          idempotencyKey:
            `resale-checkout-${order._id.toString()}`,
        },
      )
  } catch (error) {
    console.error(
      "Resale Stripe Checkout failed:",
      error,
    )

    throw new ResaleCheckoutError(
      "stripe_checkout_failed",
      502,
    )
  }

  if (!checkoutSession.url) {
    throw new ResaleCheckoutError(
      "checkout_url_missing",
      500,
    )
  }

  const databaseSession =
    await mongoose.startSession()

  try {
    await databaseSession.withTransaction(
      async () => {
        const updatedOrder =
          await ResaleOrder.findOneAndUpdate(
            {
              _id:
                order._id,

              status: {
                $in: [
                  "pending",
                  "checkout_created",
                ],
              },
            },

            {
              $set: {
                status:
                  "checkout_created",

                stripeCheckoutSessionId:
                  checkoutSession.id,
              },
            },

            {
              new:
                true,

              session:
                databaseSession,
            },
          )

        if (!updatedOrder) {
          throw new ResaleCheckoutError(
            "resale_order_update_failed",
            409,
          )
        }
      },
    )
  } finally {
    await databaseSession.endSession()
  }

  return {
    resaleOrderId:
      order._id.toString(),

    checkoutUrl:
      checkoutSession.url,

    sessionId:
      checkoutSession.id,
  }
}
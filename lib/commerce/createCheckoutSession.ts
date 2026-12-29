// lib/commerce/createCheckoutSession.ts

import mongoose, {
  Types,
} from "mongoose"

import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  stripe,
} from "@/lib/stripe"
import Event from "@/models/Event"
import InventoryReservation from "@/models/InventoryReservation"
import Order from "@/models/Order"
import Payment from "@/models/Payment"
import User from "@/models/User"
import Stripe from "stripe"
import { areEventSalesOpen } from "@/lib/events/salesWindow"
import { fulfillPaidOrder } from "@/lib/commerce/fulfillPaidOrder"
import { refundLatePaymentForCancelledEvent } from "@/lib/events/cancelEvent"
import { runReferralOrderHook } from "@/lib/referrals/referralEarnings"
import {
  holdTockCreditForOrder,
  releaseTockCredit,
} from "@/lib/pricing/tockCreditSpending"
import { releaseOtherCreditCheckouts } from "@/lib/commerce/releaseOtherCreditCheckouts"

const MINIMUM_CHECKOUT_SECONDS =
  30 * 60

interface CreateCheckoutSessionParams {
  orderId: string
  customerId: string
  locale: string

  source?:
  | "web"
  | "mobile"

  // Pay what it can with the customer's ready TockCredit. Left out: keep
  // whatever this order already holds.
  useTockCredit?: boolean
}

export class CheckoutError extends Error {
  code: string
  status: number

  constructor(
    code: string,
    status: number,
  ) {
    super(code)

    this.name =
      "CheckoutError"

    this.code = code
    this.status = status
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

export async function createCheckoutSession({
  orderId,
  customerId,
  locale,
  source = "web",
  useTockCredit,
}: CreateCheckoutSessionParams) {
  if (
    !Types.ObjectId.isValid(
      orderId,
    ) ||
    !Types.ObjectId.isValid(
      customerId,
    )
  ) {
    throw new CheckoutError(
      "invalid_request",
      400,
    )
  }

  await dbConnect()

  const [
    order,
    customer,
  ] = await Promise.all([
    Order.findOne({
      _id: orderId,
      customerId,
    }),

    User.findById(
      customerId,
    ).select(
      "email stripeCustomerId",
    ),
  ])

  if (!order) {
    throw new CheckoutError(
      "order_not_found",
      404,
    )
  }

  if (!customer?.email) {
    throw new CheckoutError(
      "customer_not_found",
      404,
    )
  }

  if (
    order.status === "paid"
  ) {
    throw new CheckoutError(
      "order_already_paid",
      409,
    )
  }

  if (
    ![
      "pending",
      "checkout_created",
    ].includes(order.status)
  ) {
    throw new CheckoutError(
      "order_not_payable",
      409,
    )
  }

  const now =
    new Date()

  if (
    order.expiresAt <= now
  ) {
    throw new CheckoutError(
      "order_expired",
      409,
    )
  }

  const activeReservations =
    await InventoryReservation.find({
      orderId:
        order._id,

      customerId:
        order.customerId,

      status: "active",

      expiresAt: {
        $gt: now,
      },
    }).lean()

  if (
    activeReservations.length !==
    order.items.length
  ) {
    throw new CheckoutError(
      "reservation_expired",
      409,
    )
  }

  const secondsUntilExpiry =
    Math.floor(
      (
        order.expiresAt.getTime() -
        now.getTime()
      ) / 1000,
    )

  if (
    secondsUntilExpiry <
    MINIMUM_CHECKOUT_SECONDS
  ) {
    throw new CheckoutError(
      "checkout_window_too_short",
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
        orderId:
          order._id.toString(),

        sessionId:
          existingSession.id,

        checkoutUrl:
          existingSession.url,

        reused: true,
        paidWithTockCredit: false,
      }
    }

    throw new CheckoutError(
      "checkout_session_expired",
      409,
    )
  }

  const event =
    await Event.findById(
      order.eventId,
    )
      .select(
        "slug content status startsAt endsAt salesEndAt",
      )
      .lean()

  if (
    !event ||
    event.status !==
    "published" ||
    !areEventSalesOpen(
      event,
      now,
    )
  ) {
    throw new CheckoutError(
      "event_unavailable",
      409,
    )
  }

  // TockCredit: held on the order now, released if the checkout runs out
  // (lib/commerce/releaseCheckoutOrder.ts), spent when it is paid.
  let creditApplied =
    order.tockCreditApplied ?? 0

  if (useTockCredit === true) {
    // Credit still held by a checkout they left (Back from Stripe) is
    // freed for this one (lib/commerce/releaseOtherCreditCheckouts.ts).
    await releaseOtherCreditCheckouts({
      customerId,
      exceptOrderId:
        order._id.toString(),
    })

    creditApplied =
      await holdTockCreditForOrder({
        orderId:
          order._id.toString(),
        customerId,
        now,
      })
  } else if (
    useTockCredit === false &&
    creditApplied > 0
  ) {
    await releaseTockCredit(
      order._id,
    )

    await Order.updateOne(
      { _id: order._id },
      { $set: { tockCreditApplied: 0 } },
    )

    creditApplied = 0
  }

  const amountDue =
    Math.max(
      0,
      order.total -
      creditApplied,
    )

  const payment =
    await Payment.findOneAndUpdate(
      {
        orderId:
          order._id,
      },

      {
        $setOnInsert: {
          orderId:
            order._id,

          customerId:
            order.customerId,

          promoterId:
            order.promoterId,

          currency:
            order.currency,

          amountCaptured: 0,
          amountRefunded: 0,
          amountDisputed: 0,

          stripeFee: null,
          stripeNet: null,

          status: "pending",

          stripeCheckoutSessionId:
            null,

          stripePaymentIntentId:
            null,

          stripeChargeId:
            null,

          stripeBalanceTransactionId:
            null,

          stripeReceiptUrl:
            null,

          failureCode:
            null,

          failureMessage:
            null,

          capturedAt: null,

          stripeInvoiceId: null,
        },

        $set: {
          // What the card is asked for, after TockCredit.
          amountRequested:
            amountDue,
        },
      },

      {
        new: true,
        upsert: true,
        setDefaultsOnInsert:
          true,
      },
    )

  const applicationUrl =
    getApplicationUrl()

  // Paid in full with TockCredit: no card, the tickets are issued now.
  if (amountDue === 0) {
    await fulfillPaidOrder({
      creditOnlyOrderId:
        order._id.toString(),
    })

    // As for a card payment (app/api/stripe/webhook/route.ts).
    await runReferralOrderHook(
      "paid",
      order._id.toString(),
    )

    await refundLatePaymentForCancelledEvent({
      orderId:
        order._id.toString(),
    })

    return {
      orderId:
        order._id.toString(),

      sessionId: null,

      checkoutUrl:
        source === "mobile"
          ? `${applicationUrl}/checkout/success?order_id=${order._id.toString()}&source=mobile`
          : `${applicationUrl}/checkout/success?order_id=${order._id.toString()}`,

      reused: false,
      paidWithTockCredit: true,
    }
  }

  const eventTitle =
    locale === "en"
      ? event.content?.en
        ?.title ??
      event.content?.es
        ?.title ??
      "Ticket-Tock event"
      : event.content?.es
        ?.title ??
      event.content?.en
        ?.title ??
      "Evento Ticket-Tock"

  const lineItems:
    Stripe.Checkout.SessionCreateParams.LineItem[] =
    order.items.map(
      (item) => {
        const tierName =
          locale === "en"
            ? item.tierName
              .en ??
            item.tierName.es
            : item.tierName
              .es

        return {
          quantity:
            item.quantity,

          price_data: {
            currency:
              order.currency.toLowerCase(),

            unit_amount:
              item.unitPrice,

            product_data: {
              name:
                `${eventTitle} – ${tierName}`,

              metadata: {
                eventId:
                  order.eventId.toString(),

                ticketTierId:
                  item.ticketTierId.toString(),
              },
            },
          },
        }
      },
    )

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
      quantity: 1,

      price_data: {
        currency:
          order.currency.toLowerCase(),

        unit_amount:
          order.customerServiceFee,

        product_data: {
          name:
            serviceFeeName,

          metadata: {
            orderId:
              order._id.toString(),

            feeType:
              "customer_service_fee",
          },
        },
      },
    })
  }

  const metadata = {
    orderId:
      order._id.toString(),

    orderNumber:
      order.orderNumber,

    customerId:
      order.customerId.toString(),

    promoterId:
      order.promoterId.toString(),

    eventId:
      order.eventId.toString(),

    paymentId:
      payment._id.toString(),
  }

  const successUrl =
    source === "mobile"
      ? `${applicationUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}&source=mobile&order_id=${order._id.toString()}`
      : `${applicationUrl}/checkout/success?session_id={CHECKOUT_SESSION_ID}`

  const cancelUrl =
    source === "mobile"
      ? `${applicationUrl}/events/${event.slug}?checkout=cancelled&source=mobile`
      : `${applicationUrl}/events/${event.slug}?checkout=cancelled`

  let checkoutSession

  try {
    // TockCredit comes off the whole order as a one-time discount. The
    // promoter is still paid on the full price (fulfillPaidOrder).
    const discounts:
      Stripe.Checkout.SessionCreateParams.Discount[] =
      []

    if (creditApplied > 0) {
      const coupon =
        await stripe.coupons.create(
          {
            amount_off:
              creditApplied,

            currency:
              order.currency.toLowerCase(),

            duration: "once",

            max_redemptions: 1,

            name: "TockCredit",

            metadata: {
              orderId:
                order._id.toString(),

              type: "tockcredit",
            },
          },

          {
            idempotencyKey:
              `tockcredit-coupon-${order._id.toString()}-${creditApplied}`,
          },
        )

      discounts.push({
        coupon:
          coupon.id,
      })
    }

    checkoutSession =
      await stripe.checkout.sessions.create(
        {
          mode: "payment",

          client_reference_id:
            order._id.toString(),

          line_items:
            lineItems,

          customer_email:
            customer.stripeCustomerId
              ? undefined
              : customer.email,

          customer:
            customer.stripeCustomerId ??
            undefined,

          customer_creation:
            customer.stripeCustomerId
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
            successUrl,

          cancel_url:
            cancelUrl,

          metadata,

          payment_intent_data: {
            metadata,

            transfer_group:
              `ORDER_${order._id.toString()}`,
          },

          invoice_creation: {
            enabled: true,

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

          // Stripe's own Back arrow (top left) is easy to miss: say where
          // it is, next to the Pay button.
          custom_text: {
            submit: {
              message:
                locale === "en"
                  ? "Changed your mind? Tap ← at the top left to go back to Ticket-Tock. Nothing is charged until you pay."
                  : locale === "pt-BR"
                    ? "Mudou de ideia? Toque em ← no canto superior esquerdo para voltar à Ticket-Tock. Nada é cobrado até você pagar."
                    : "¿Cambiaste de opinión? Toca ← arriba a la izquierda para volver a Ticket-Tock. No se cobra nada hasta que pagues.",
            },
          },

          ...(discounts.length > 0
            ? { discounts }
            : {}),
        },

        {
          idempotencyKey:
            creditApplied > 0
              ? `checkout-order-${order._id.toString()}-tockcredit-${creditApplied}`
              : `checkout-order-${order._id.toString()}`,
        },
      )
  } catch (error) {
    console.error(
      "Stripe Checkout error:",
      error,
    )

    if (
      error &&
      typeof error === "object"
    ) {
      const stripeError =
        error as {
          type?: string
          code?: string
          message?: string
          param?: string
          requestId?: string
          statusCode?: number
          request_log_url?: string
        }

      console.error(
        "Stripe Checkout details:",
        {
          type:
            stripeError.type,
          code:
            stripeError.code,
          message:
            stripeError.message,
          param:
            stripeError.param,
          requestId:
            stripeError.requestId,
          statusCode:
            stripeError.statusCode,
          requestLogUrl:
            stripeError
              .request_log_url,
        },
      )
    }

    throw new CheckoutError(
      "stripe_checkout_failed",
      502,
    )
  }

  if (!checkoutSession.url) {
    throw new CheckoutError(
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
          await Order.findOneAndUpdate(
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
              new: true,
              session:
                databaseSession,
            },
          )

        if (!updatedOrder) {
          throw new CheckoutError(
            "order_update_failed",
            409,
          )
        }

        await Payment.updateOne(
          {
            _id:
              payment._id,
          },

          {
            $set: {
              stripeCheckoutSessionId:
                checkoutSession.id,
            },
          },

          {
            session:
              databaseSession,
          },
        )
      },
    )
  } finally {
    await databaseSession.endSession()
  }

  return {
    orderId:
      order._id.toString(),

    sessionId:
      checkoutSession.id,

    checkoutUrl:
      checkoutSession.url,

    reused: false,
    paidWithTockCredit: false,
  }
}
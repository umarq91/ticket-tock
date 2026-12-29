// lib/commerce/externalResale.ts

// Buying a ticket from another platform on the TicketTock Market, and the
// rules that protect both sides. TicketTock holds the buyer's money until
// 5 days after the event; most outcomes are decided by the rules below and
// only conflicting claims reach a person (the admin claims screen).

import mongoose, { Types } from "mongoose"
import type Stripe from "stripe"

import {
  dbConnect,
} from "@/lib/dbConnect"
import { syncNotifications } from "@/lib/notifications/sync"
import {
  confirmationReviewClaim,
  confirmationReviewFilter,
  overdueTransferProofFilter,
  undeliveredNoticeAfterDecisionFilter,
  unprovenAfterDecisionFilter,
  overdueTransferProofClaim,
  openClaimDecisionFilter,
  payoutDueFilter,
  refundLockFilter,
  refundResumeFilter,
} from "@/lib/commerce/externalOrderRules"
import {
  sendDueBuyerReminders,
} from "@/lib/commerce/externalResaleReminders"
import {
  isOtherAppOnSaleWindow,
  otherAppSalesEndAt,
  transferDeadlineAt,
} from "@/lib/commerce/otherAppCutoffs"
import { sendOrderNotice, sendDueOrderNotices } from "@/lib/commerce/externalOrderNotices"
import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import { payExternalResaleSellers } from "@/lib/commerce/payExternalResaleSellers"
import { externalPayoutEligibleAt } from "@/lib/commerce/resalePayoutPolicy"
import { approvedExternalListingFilter } from "@/lib/commerce/externalResaleVerification"
import {
  stripe,
} from "@/lib/stripe"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"
import PriceDropSchedule from "@/models/PriceDropSchedule"
import User from "@/models/User"

const HOUR =
  60 * 60 * 1000

// How long a buyer has to pay once they reserve.
export const EXTERNAL_RESERVATION_MINUTES =
  30

// When listings stop selling, and when a transfer must be sent by (or the
// buyer is refunded automatically): lib/commerce/otherAppCutoffs.ts.

// Seller has this long to answer a claim before it is decided for the buyer.
const SELLER_RESPONSE_HOURS =
  48

// Which problems a buyer can report, and when: lib/commerce/externalClaimWindows.ts.
export {
  canOpenClaim,
} from "@/lib/commerce/externalClaimWindows"

export class ExternalResaleError extends Error {
  constructor(
    public readonly code: string,
    public readonly status = 422,
  ) {
    super(code)
  }
}

function applicationUrl() {
  const value =
    process.env.APP_URL ??
    process.env.NEXT_PUBLIC_APP_URL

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

// Frees listings whose buyer never paid. Called before reserving and by
// the scheduled job.
export async function releaseStaleExternalReservations(
  now = new Date(),
) {
  const stale =
    await ExternalResaleOrder.find({
      status:
        "pending_payment",
      reservedUntil: {
        $lt: now,
      },
    })
      .select("_id listingId")
      .limit(200)
      .lean()

  for (const order of stale) {
    await expireExternalResaleOrder(
      order._id.toString(),
    )
  }
}

export async function expireExternalResaleOrder(
  orderId: string,
) {
  const dbSession = await mongoose.startSession()
  try {
    await dbSession.withTransaction(async () => {
      const order = await ExternalResaleOrder.findOneAndUpdate(
        { _id: orderId, status: "pending_payment" },
        { $set: { status: "expired" } },
        { new: true, session: dbSession },
      )
      if (!order) return
      await ExternalResaleListing.updateOne(
        { _id: order.listingId, status: "reserved",
          $or: [{ reservedOrderId: order._id }, { reservedOrderId: null }] },
        { $set: { status: "active", reservedOrderId: null } },
        { session: dbSession },
      )
    })
  } finally {
    await dbSession.endSession()
  }
}

// The buyer's confirmed start time must match the listing's within this
// (it's sent back as the ISO time they were shown).
const CONFIRMATION_TOLERANCE_MS =
  60 * 1000

export async function createExternalResaleCheckout({
  listingId,
  buyerId,
  locale,
  confirmedEventStartsAt,
  source = "app",
}: {
  listingId: string
  buyerId: string
  locale: string
  // The start time the buyer confirmed ("This ticket is for Sat 20 Dec,
  // 21:00. Does that match?"). Required: no confirmation, no checkout.
  confirmedEventStartsAt: Date | null
  // Where the buyer started: the app returns through /checkout/success; the
  // website returns to the buyer's ticket page.
  source?: "app" | "web"
}) {
  await dbConnect()

  const now =
    new Date()

  await releaseStaleExternalReservations(
    now,
  )

  const listing =
    await ExternalResaleListing.findOne({
      _id: listingId,
      status: "active",
      ...approvedExternalListingFilter(),
    })

  if (!listing) {
    throw new ExternalResaleError(
      "listing_not_found",
      404,
    )
  }

  if (
    listing.sellerId.toString() ===
    buyerId
  ) {
    throw new ExternalResaleError(
      "own_listing",
    )
  }

  // QR tickets sell until the start, transfers until 1 hour before.
  if (
    !isOtherAppOnSaleWindow(
      listing.deliveryMethod,
      listing.event.startsAt,
      now,
    )
  ) {
    throw new ExternalResaleError(
      "event_too_soon",
    )
  }

  if (!confirmedEventStartsAt) {
    throw new ExternalResaleError(
      "event_date_confirmation_required",
    )
  }

  // The buyer confirmed a different time than the listing has now.
  if (
    Math.abs(
      confirmedEventStartsAt.getTime() -
      listing.event.startsAt.getTime(),
    ) > CONFIRMATION_TOLERANCE_MS
  ) {
    throw new ExternalResaleError(
      "event_date_changed",
      409,
    )
  }

  const buyer =
    await User.findById(buyerId)
      .select("email accountStatus emailVerified")
      .lean()

  if (
    !buyer ||
    buyer.accountStatus !== "active"
  ) {
    throw new ExternalResaleError(
      "access_denied",
      403,
    )
  }

  const verifiedEventEnd = PRIMARY_TICKETING_ENABLED ? null : listing.event.endsAt
  if (!PRIMARY_TICKETING_ENABLED && !buyer.emailVerified) {
    throw new ExternalResaleError("email_verification_required", 403)
  }
  if (!PRIMARY_TICKETING_ENABLED && (!verifiedEventEnd || verifiedEventEnd <= listing.event.startsAt)) {
    throw new ExternalResaleError("event_end_not_verified", 409)
  }

  // Reserve and create the order in one Mongo transaction. The reservation
  // carries the order id: late webhooks can never take a different buyer's ticket.
  const reservedUntil = new Date(now.getTime() + EXTERNAL_RESERVATION_MINUTES * 60_000)
  const orderId = new Types.ObjectId()
  const dbSession = await mongoose.startSession()
  let order
  try {
    order = await dbSession.withTransaction(async () => {
      const claimed = await ExternalResaleListing.findOneAndUpdate(
        {
          _id: listing._id,
          status: "active",
          ...approvedExternalListingFilter(),
          "event.startsAt": listing.event.startsAt,
          "event.endsAt": listing.event.endsAt ?? null,
          listingPrice: listing.listingPrice,
          buyerFee: listing.buyerFee,
          sellerFee: listing.sellerFee,
        },
        { $set: { status: "reserved", reservedOrderId: orderId } },
        { session: dbSession },
      )
      if (!claimed) throw new ExternalResaleError("listing_unavailable", 409)
      const [created] = await ExternalResaleOrder.create([{
        _id: orderId,
        listingId: listing._id,
        sellerId: listing.sellerId,
        buyerId,
        deliveryMethod: listing.deliveryMethod,
        eventStartsAt: listing.event.startsAt,
        eventEndsAt: verifiedEventEnd ?? null,
        transferReviewRequired: Boolean(verifiedEventEnd) && listing.deliveryMethod === "platform_transfer",
        buyerConfirmedEventStartsAt: confirmedEventStartsAt,
        currency: listing.currency,
        listingPrice: listing.listingPrice,
        buyerFee: listing.buyerFee,
        buyerTotal: listing.listingPrice + listing.buyerFee,
        sellerFee: listing.sellerFee,
        sellerProceeds: listing.sellerProceeds,
        status: "pending_payment",
        reservedUntil,
        transferRecipientEmail: listing.deliveryMethod === "platform_transfer" ? buyer.email : null,
        payoutEligibleAt: externalPayoutEligibleAt(listing.event.startsAt, verifiedEventEnd),
      }], { session: dbSession })
      return created
    })
  } finally {
    await dbSession.endSession()
  }

  const metadata = {
    checkoutType:
      "external_resale",
    externalResaleOrderId:
      order._id.toString(),
    listingId:
      listing._id.toString(),
  }

  const baseUrl =
    applicationUrl()

  let session: Stripe.Checkout.Session

  try {
    session =
      await stripe.checkout.sessions.create(
        {
          mode: "payment",
          // Last-minute sales cannot wait for delayed bank payment methods.
          ...(verifiedEventEnd ? { payment_method_types: ["card"] } : {}),
          client_reference_id:
            order._id.toString(),
          customer_email:
            buyer.email,
          locale:
            locale === "en"
              ? "en"
              : locale === "pt-BR"
                ? "pt-BR"
                : "es-419",
          // Stripe needs at least 30 minutes.
          expires_at:
            Math.floor(
              reservedUntil.getTime() /
              1000,
            ) + 60,
          line_items: [
            {
              quantity: 1,
              price_data: {
                currency:
                  listing.currency.toLowerCase(),
                unit_amount:
                  listing.listingPrice,
                product_data: {
                  name:
                    `${listing.event.name} – ${listing.ticketLabel}`,
                  description:
                    locale === "en"
                      ? "Ticket-Tock Guarantee: money held until after the event"
                      : locale === "pt-BR"
                        ? "Garantia Ticket-Tock: dinheiro retido até depois do evento"
                        : "Garantía Ticket-Tock: dinero retenido hasta después del evento",
                },
              },
            },
            {
              quantity: 1,
              price_data: {
                currency:
                  listing.currency.toLowerCase(),
                unit_amount:
                  listing.buyerFee,
                product_data: {
                  name:
                    locale === "en"
                      ? "Ticket-Tock service fee"
                      : locale === "pt-BR"
                        ? "Taxa de serviço Ticket-Tock"
                        : "Cargo por servicio Ticket-Tock",
                },
              },
            },
          ],
          success_url:
            source === "web"
              ? `${baseUrl}/resale/other-app-tickets?order=${order._id.toString()}&checkout=success`
              : `${baseUrl}/mobile/resale/checkout/return?orderId=${order._id.toString()}&result=success`,
          cancel_url:
            source === "app"
              ? `${baseUrl}/mobile/resale/checkout/return?orderId=${order._id.toString()}&result=cancelled`
              : `${baseUrl}/resale?checkout=cancelled`,
          metadata,
          payment_intent_data: {
            metadata,
          },
        },
        {
          idempotencyKey:
            `external-resale-${order._id.toString()}`,
        },
      )
  } catch (error) {
    await expireExternalResaleOrder(
      order._id.toString(),
    )

    throw error
  }

  order.stripeCheckoutSessionId =
    session.id

  await order.save()

  if (!session.url) {
    throw new ExternalResaleError(
      "checkout_unavailable",
      502,
    )
  }

  return {
    orderId:
      order._id.toString(),
    checkoutUrl:
      session.url,
  }
}

// Stripe webhook: payment completed.
export async function fulfillExternalResaleOrder(
  checkoutSession: Stripe.Checkout.Session,
  paymentIntentId: string | null,
) {
  const orderId =
    checkoutSession.metadata
      ?.externalResaleOrderId

  if (!orderId) {
    return
  }

  await dbConnect()

  const order =
    await ExternalResaleOrder.findById(
      orderId,
    )

  if (!order) {
    return
  }

  // Already handled (Stripe can send the same event more than once).
  if (order.paidAt) {
    return
  }

  const now =
    new Date()

  if (order.eventEndsAt) {
    if (!paymentIntentId || checkoutSession.payment_status !== "paid" ||
        checkoutSession.amount_total !== order.buyerTotal ||
        checkoutSession.currency?.toUpperCase() !== order.currency.toUpperCase()) {
      throw new ExternalResaleError("payment_mismatch", 409)
    }
    const dbSession = await mongoose.startSession()
    let late = false
    try {
      await dbSession.withTransaction(async () => {
        late = false
        const current = await ExternalResaleOrder.findById(order._id).session(dbSession)
        if (!current || current.paidAt) return
        const available = current.status === "pending_payment" &&
          isOtherAppOnSaleWindow(current.deliveryMethod, current.eventStartsAt, now)
        const ticket = available ? await ExternalResaleListing.findOneAndUpdate(
          { _id: current.listingId, status: "reserved", reservedOrderId: current._id },
          { $set: { status: "sold", soldAt: now, reservedOrderId: null } },
          { session: dbSession },
        ) : null

        current.paidAt = now
        current.stripePaymentIntentId = paymentIntentId
        if (ticket) {
          current.status = "awaiting_transfer"
          current.transferDeadlineAt = transferDeadlineAt(now, current.eventStartsAt)
        } else {
          // A late/out-of-window payment may be received after reservation
          // expiry. Lock the refund before exposing an order to either party.
          current.status = "claim_open"
          current.refundStartedAt = now
          current.refundReason = "reservation_expired"
          late = true
          await ExternalResaleListing.updateOne(
            { _id: current.listingId, status: "reserved", reservedOrderId: current._id },
            { $set: { status: "active", reservedOrderId: null } },
            { session: dbSession },
          )
        }
        await current.save({ session: dbSession })
      })
    } finally {
      await dbSession.endSession()
    }
    if (!late) await syncNotifications("resale_order", order._id)
    if (late) await refundExternalResaleOrder(order._id, "reservation_expired")
    else await sendOrderNotice("sellerPaid", order._id, now).catch(error => {
      console.error("Seller paid notice deferred to cron:", error)
    })
    return
  }

  order.paidAt = now
  order.stripePaymentIntentId =
    paymentIntentId

  if (
    order.deliveryMethod ===
    "bearer_qr"
  ) {
    order.status =
      "delivered"
    order.qrReleasedAt = now
  } else {
    order.status =
      "awaiting_transfer"
    order.transferDeadlineAt =
      transferDeadlineAt(
        now,
        order.eventStartsAt,
      )
  }

  await order.save()

  await ExternalResaleListing.updateOne(
    {
      _id:
        order.listingId,
    },
    {
      $set: {
        status:
          "sold",
        soldAt:
          now,
      },
    },
  )

  await syncNotifications("resale_order", order._id)

  // Paid after the reservation had already been given up: refund.
  if (
    order.reservedUntil.getTime() +
    10 * 60 * 1000 <
    now.getTime()
  ) {
    // The listing may have been bought by someone else in between.
    const competing =
      await ExternalResaleOrder.exists({
        _id: {
          $ne:
            order._id,
        },
        listingId:
          order.listingId,
        paidAt: {
          $ne: null,
        },
      })

    if (competing) {
      await refundExternalResaleOrder(
        order,
        "listing_sold_to_another_buyer",
      )
    }
  }
}

// Refunds the buyer in full. Safe to call twice and safe against a payout
// at the same moment: the order is first locked (refundStartedAt), which
// "Mark as paid" and the payout rule check, and only then is Stripe asked.
// `expect` is the state the caller decided on (for example "still waiting
// for the transfer"); if the order has moved on, nothing happens.
// Returns true when the order ends up refunded.
export async function refundExternalResaleOrder(
  orderOrId:
    | string
    | Types.ObjectId
    | {
      _id: Types.ObjectId
    },
  reason: string,
  expect: Record<string, unknown> = {},
) {
  const orderId =
    typeof orderOrId === "string" ||
    orderOrId instanceof Types.ObjectId
      ? orderOrId
      : orderOrId._id

  const now =
    new Date()

  await ExternalResaleOrder.updateOne(
    refundLockFilter(
      orderId,
      expect,
    ),
    {
      $set: {
        refundStartedAt:
          now,
        refundReason: reason,
      },
    },
  )

  // Locked now, or by an earlier attempt that didn't finish.
  const order =
    await ExternalResaleOrder.findOne(
      refundResumeFilter(orderId),
    )

  if (!order) {
    // Paid out, already refunded, or no longer in the expected state.
    return Boolean(
      await ExternalResaleOrder.exists({
        _id: orderId,
        refundedAt: {
          $ne: null,
        },
      }),
    )
  }

  // Nobody has to act on this sale now, even if Stripe has to be retried.
  await syncNotifications("resale_order", orderId)

  if (!order.stripePaymentIntentId) {
    throw new Error(
      "Cannot refund an order without a payment.",
    )
  }

  // Retrying a pending Stripe refund must retrieve it, not send a new one.
  const refund = order.stripeRefundId
    ? await stripe.refunds.retrieve(order.stripeRefundId)
    : await stripe.refunds.create(
      {
        payment_intent:
          order.stripePaymentIntentId,
        metadata: {
          checkoutType:
            "external_resale",
          externalResaleOrderId:
            order._id.toString(),
          reason: order.refundReason ?? reason,
        },
      },
      {
        idempotencyKey:
          `external-resale-refund-${order._id.toString()}`,
      },
    )

  await ExternalResaleOrder.updateOne(
    {
      _id:
        order._id,
      refundedAt:
        null,
    },
    {
      $set: {
        stripeRefundId: refund.id,
        stripeRefundStatus: refund.status,
        ...(refund.status === "succeeded"
          ? { status: "refunded", refundedAt: new Date() }
          : {}),
      },
    },
  )

  await syncNotifications("resale_order", orderId)

  return refund.status === "succeeded"
}

// Listings whose start time differs from the event we know by more than an
// hour, not yet checked by an admin: their payouts wait.
export async function flaggedDateListingIds() {
  const listings =
    await ExternalResaleListing.find({
      "dateCheck.status":
        "flagged",
    })
      .select("_id")
      .lean()

  return listings.map(
    (listing) => listing._id,
  )
}

export function payoutEligibleAtFor(
  eventStartsAt: Date,
) {
  return externalPayoutEligibleAt(eventStartsAt)
}

export type DateCheckDecision =
  | "keep_seller_time"
  | "use_reference_time"

// Admin: a listing's start time was flagged (more than 1 hour off the event
// we know). Either the seller's time is right, or it is corrected to the
// known time; then its sales follow the 5-day rule again. Correcting moves
// every unfinished sale's event time, payout date and transfer deadline,
// and the end of its price drops.
export async function resolveExternalListingDateCheck({
  listingId,
  adminId,
  decision,
  now = new Date(),
}: {
  listingId: string
  adminId: string
  decision: DateCheckDecision
  now?: Date
}) {
  await dbConnect()

  const listing =
    await ExternalResaleListing.findOne({
      _id: listingId,
      "dateCheck.status":
        "flagged",
    })

  if (!listing || !listing.dateCheck) {
    throw new ExternalResaleError(
      "date_check_not_open",
      409,
    )
  }

  // Do not mutate a reviewed event's timing through the old start-only
  // correction route. Existing sales keep their verified end snapshot.
  if (listing.verification?.status === "approved" || listing.event.endsAt) {
    throw new ExternalResaleError("manual_reverification_required", 409)
  }

  const reference =
    listing.dateCheck.referenceStartsAt

  if (
    decision ===
    "use_reference_time"
  ) {
    if (!reference) {
      throw new ExternalResaleError(
        "no_reference_time",
        409,
      )
    }

    listing.dateCheck.sellerStartsAt =
      listing.event.startsAt
    listing.event.startsAt =
      reference

    const orders =
      await ExternalResaleOrder.find({
        listingId:
          listing._id,
        status: {
          $nin: [
            "expired",
            "refunded",
            "paid_out",
          ],
        },
      })

    // One conditional update per change, so a payout, refund or report
    // happening at the same moment is never overwritten.
    for (const order of orders) {
      const unfinished: Record<string, unknown> = {
        _id:
          order._id,
        status: {
          $nin: [
            "expired",
            "refunded",
            "paid_out",
          ],
        },
        refundStartedAt:
          null,
      }

      await ExternalResaleOrder.updateOne(
        unfinished,
        {
          $set: {
            eventStartsAt:
              reference,
            payoutEligibleAt:
              payoutEligibleAtFor(reference),
          },
        },
      )

      if (order.paidAt) {
        await ExternalResaleOrder.updateOne(
          {
            ...unfinished,
            status:
              "awaiting_transfer",
          },
          {
            $set: {
              transferDeadlineAt:
                transferDeadlineAt(
                  order.paidAt,
                  reference,
                ),
            },
          },
        )
      }

      // Already due on the wrong date: back to held until the new date.
      // (Not once it has been marked paid.)
      if (
        payoutEligibleAtFor(reference) >
        now
      ) {
        await ExternalResaleOrder.updateOne(
          {
            ...unfinished,
            status:
              "payout_due",
          },
          {
            $set: {
              status:
                "delivered",
            },
          },
        )
      }
    }

    await PriceDropSchedule.updateMany(
      {
        scope:
          "external_resale_listing",
        externalResaleListingId:
          listing._id,
        status: "active",
      },
      {
        $set: {
          endAt:
            otherAppSalesEndAt(
              listing.deliveryMethod,
              reference,
            ),
        },
      },
    )
  }

  listing.dateCheck.status =
    "cleared"
  listing.dateCheck.checkedAt =
    now
  listing.dateCheck.checkedBy =
    new Types.ObjectId(adminId)

  listing.markModified("dateCheck")
  listing.markModified("event")
  await listing.save()
  await syncNotifications("resale_listing", listing._id)

  return {
    id:
      listing._id.toString(),
    startsAt:
      listing.event.startsAt.toISOString(),
  }
}

export function sellerResponseDeadline(
  now = new Date(),
) {
  return new Date(
    now.getTime() +
    SELLER_RESPONSE_HOURS * HOUR,
  )
}

// The scheduled job: applies the automatic rules. Each order is changed
// with a conditional update, so reruns and actions happening at the same
// moment never overwrite each other. One order failing doesn't stop the
// rest; it is tried again on the next run.
export async function runExternalResaleRules(
  now = new Date(),
) {
  await dbConnect()

  const summary = {
    expired: 0,
    refundedMissedTransfer: 0,
    claimsForBuyer: 0,
    claimsForSeller: 0,
    claimsToReview: 0,
    sentToConfirmationReview: 0,
    buyerReminders: 0,
    payoutsDue: 0,
    sellersPaid: 0,
    failed: 0,
  }

  await releaseStaleExternalReservations(
    now,
  )

  // 1. Seller never sent the transfer: refund the buyer (only if it is
  // still waiting for the transfer when the refund starts).
  const missed =
    await ExternalResaleOrder.find({
      status:
        "awaiting_transfer",
      transferDeadlineAt: {
        $lt: now,
      },
    })
      .select("_id")
      .limit(100)
      .lean()

  for (const order of missed) {
    try {
      if (
        await refundExternalResaleOrder(
          order._id,
          "transfer_not_sent",
          {
            status:
              "awaiting_transfer",
            transferDeadlineAt: {
              $lt: now,
            },
          },
        )
      ) {
        summary.refundedMissedTransfer += 1
      }
    } catch (error) {
      summary.failed += 1
      console.error(
        "TockTrade missed-transfer refund failed:",
        order._id.toString(),
        error,
      )
    }
  }

  // 1b. Refunds that were decided or started but didn't finish (for example
  // Stripe was unreachable): finish them. Stripe's idempotency key makes sure
  // the buyer is refunded once.
  const unfinishedRefunds =
    await ExternalResaleOrder.find({
      refundedAt:
        null,
      paidOutAt:
        null,
      stripeDisputeBlocked: { $ne: true },
      stripeRefundStatus: { $nin: ["failed", "canceled"] },
      $or: [
        {
          refundStartedAt: {
            $ne: null,
          },
        },
        {
          status:
            "claim_open",
          "claim.state":
            "resolved_buyer",
        },
      ],
    })
      .select("_id")
      .limit(100)
      .lean()

  for (const order of unfinishedRefunds) {
    try {
      await refundExternalResaleOrder(
        order._id,
        "claim_decided_for_buyer",
        {
          status:
            "claim_open",
          "claim.state":
            "resolved_buyer",
        },
      )
    } catch (error) {
      summary.failed += 1
      console.error(
        "TockTrade unfinished refund failed:",
        order._id.toString(),
        error,
      )
    }
  }

  // 2. Claims whose seller had time to answer.
  const claims =
    await ExternalResaleOrder.find({
      status:
        "claim_open",
      "claim.state":
        "awaiting_seller",
    })
      .limit(100)
      .lean()

  for (const order of claims) {
    const claim =
      order.claim!

    const stillAwaitingSeller =
      openClaimDecisionFilter(
        order._id,
        [
          "awaiting_seller",
        ],
      )

    try {
      // Buyer confirmed receiving the transfer, then said it wasn't received.
      if (
        !order.eventEndsAt &&
        claim.reason ===
        "transfer_not_received" &&
        order.buyerConfirmedAt
      ) {
        const updated =
          await ExternalResaleOrder.updateOne(
            stillAwaitingSeller,
            {
              $set: {
                status:
                  "delivered",
                "claim.state":
                  "resolved_seller",
                "claim.decidedAt":
                  now,
                "claim.decidedBy":
                  "rules",
                "claim.decisionNote":
                  "Buyer had confirmed receiving the transfer.",
              },
            },
          )

        summary.claimsForSeller +=
          updated.modifiedCount
        continue
      }

      if (claim.sellerRespondedAt) {
        // Both sides have spoken: a person decides.
        const updated =
          await ExternalResaleOrder.updateOne(
            stillAwaitingSeller,
            {
              $set: {
                "claim.state":
                  "needs_review",
              },
            },
          )

        summary.claimsToReview +=
          updated.modifiedCount
        continue
      }

      if (
        claim.sellerResponseDeadlineAt < now
      ) {
        const updated =
          await ExternalResaleOrder.updateOne(
            {
              ...stillAwaitingSeller,
              "claim.sellerRespondedAt":
                null,
            },
            {
              $set: {
                "claim.state":
                  "resolved_buyer",
                "claim.decidedAt":
                  now,
                "claim.decidedBy":
                  "rules",
                "claim.decisionNote":
                  "Seller did not respond in time.",
              },
            },
          )

        if (updated.modifiedCount === 0) {
          continue
        }

        await refundExternalResaleOrder(
          order._id,
          "claim_seller_no_response",
          {
            status:
              "claim_open",
            "claim.state":
              "resolved_buyer",
          },
        )
        summary.claimsForBuyer += 1
      }
    } catch (error) {
      summary.failed += 1
      console.error(
        "TockTrade claim rule failed:",
        order._id.toString(),
        error,
      )
    }
  }

  // 3. The seller said "sent" but the buyer hasn't confirmed or reported 24
  // hours after the start: admin review, money held. Only for sales under
  // the confirmation rule (lib/commerce/externalOrderRules.ts).
  const review =
    await ExternalResaleOrder.updateMany(
      confirmationReviewFilter(now),
      {
        $set: {
          status:
            "claim_open",
          claim:
            confirmationReviewClaim(now),
        },
      },
    )

  const overdueProof = await ExternalResaleOrder.updateMany(
    overdueTransferProofFilter(now),
    { $set: { status: "claim_open", claim: overdueTransferProofClaim(now) } },
  )
  const reopened = await ExternalResaleOrder.updateMany(
    { $or: [undeliveredNoticeAfterDecisionFilter(now), unprovenAfterDecisionFilter(now)] },
    { $set: { status: "claim_open", "claim.state": "needs_review", "claim.aiSummary": null, "claim.aiRecommendation": null } },
  )

  summary.sentToConfirmationReview =
    review.modifiedCount + overdueProof.modifiedCount + reopened.modifiedCount

  // 4. Remind buyers to confirm or report (each reminder once).
  try {
    summary.buyerReminders =
      await sendDueBuyerReminders(now)
    await sendDueOrderNotices(now)
  } catch (error) {
    summary.failed += 1
    console.error(
      "TockTrade buyer reminders failed:",
      error,
    )
  }

  // 5. Payouts: held money becomes due once the delay has passed with no
  // claim open and the ticket accepted. (Paying it out to the seller is a
  // separate step.) Listings whose start time was flagged wait until an
  // admin checks the date.
  const heldListingIds =
    await flaggedDateListingIds()

  const due =
    await ExternalResaleOrder.updateMany(
      payoutDueFilter(
        now,
        heldListingIds,
      ),
      {
        $set: {
          status:
            "payout_due",
        },
      },
    )

  summary.payoutsDue =
    due.modifiedCount

  // 6. Sellers paid through Stripe (off unless switched on).
  const payouts = await payExternalResaleSellers(now)
  summary.sellersPaid = payouts.paid
  summary.failed += payouts.failed

  return summary
}

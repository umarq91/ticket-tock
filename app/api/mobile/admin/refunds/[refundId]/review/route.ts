import mongoose, {
  Types,
} from "mongoose"

import {
  NextResponse,
} from "next/server"

import {
  z,
} from "zod"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  isRefundReplaced,
  sendApprovedRefund,
} from "@/lib/commerce/approvedRefund"

import Order from "@/models/Order"
import Payment from "@/models/Payment"
import Ticket from "@/models/Ticket"
import TicketRefund from "@/models/TicketRefund"
import { reconcileStripeRefund } from "@/lib/commerce/reconcileStripeRefund"
import {
  creditOnlyRefund,
  splitRefund,
} from "@/lib/pricing/tockCreditSpending"
import { syncNotifications } from "@/lib/notifications/sync"

export const runtime =
  "nodejs"

interface RouteProps {
  params: Promise<{
    refundId: string
  }>
}

const refundReviewSchema =
  z.object({
    decision:
      z.enum([
        "approved",
        "rejected",
      ]),

    includeServiceFee:
      z.boolean()
        .default(true),

    reviewNote:
      z.string()
        .trim()
        .max(2000)
        .default(""),
  })

interface ApprovedRefundData {
  id: string
  stripePaymentIntentId: string
  amount: number
  cardAmount: number
  failedAt: Date | null
  ticketIds: string[]
}

interface RejectedRefundData {
  id: string
  amount: number
}

function jsonResponse(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(
    body,
    {
      status,
      headers:
        mobileCorsHeaders,
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function PATCH(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const mobileUser =
    await requireMobileUser(
      request,
    )

  if (!mobileUser) {
    return jsonResponse(
      {
        success: false,
        error:
          "authentication_required",
      },
      401,
    )
  }

  if (
    mobileUser.role !==
    "admin"
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "access_denied",
      },
      403,
    )
  }

  const {
    refundId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      refundId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_refund_id",
      },
      400,
    )
  }

  let requestBody: unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_json",
      },
      400,
    )
  }

  const validation =
    refundReviewSchema.safeParse(
      requestBody,
    )

  if (!validation.success) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_refund_review",

        details:
          validation.error
            .flatten(),
      },
      422,
    )
  }

  const {
    decision,
    includeServiceFee,
    reviewNote,
  } = validation.data

  if (
    decision === "rejected" &&
    !reviewNote
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "rejection_reason_required",
      },
      422,
    )
  }

  try {
    await dbConnect()

    if (
      decision ===
      "rejected"
    ) {
      return rejectRefund({
        refundId,
        reviewedBy:
          mobileUser.id,
        reviewNote,
      })
    }

    return approveRefund({
      refundId,
      reviewedBy:
        mobileUser.id,
      includeServiceFee,
      reviewNote,
    })
  } catch (error) {
    console.error(
      "Mobile refund review failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "refund_review_failed",
      },
      500,
    )
  }
}

async function rejectRefund({
  refundId,
  reviewedBy,
  reviewNote,
}: {
  refundId: string
  reviewedBy: string
  reviewNote: string
}) {
  const databaseSession =
    await mongoose
      .startSession()

  try {
    let rejectedRefund:
      RejectedRefundData | null =
      null

    await databaseSession
      .withTransaction(
        async () => {
          const refund =
            await TicketRefund.findOne({
              _id:
                refundId,

              status:
                "requested",
            }).session(
              databaseSession,
            )

          if (!refund) {
            throw new Error(
              "refund_not_reviewable",
            )
          }

          const reviewedAt =
            new Date()

          refund.status =
            "rejected"

          refund.reviewedBy =
            new Types.ObjectId(
              reviewedBy,
            )

          refund.reviewedAt =
            reviewedAt

          refund.rejectedAt =
            reviewedAt

          refund.approvedAt =
            null

          refund.reviewNote =
            reviewNote

          refund.includeServiceFee =
            false

          refund.serviceFeeAmount =
            0

          refund.failureReason =
            null

          refund.failedAt =
            null

          refund.requiresRecovery =
            false

          await refund.save({
            session:
              databaseSession,
          })

          await Ticket.updateMany(
            {
              _id: {
                $in:
                  refund.ticketIds,
              },

              status:
                "refund_requested",
            },
            {
              $set: {
                status:
                  "active",
              },
            },
            {
              session:
                databaseSession,
            },
          )

          rejectedRefund = {
            id:
              refund._id
                .toString(),

            amount:
              refund.amount,
          }
        },
      )

    if (!rejectedRefund) {
      return jsonResponse(
        {
          success: false,
          error:
            "refund_rejection_failed",
        },
        500,
      )
    }

    await syncNotifications("ticket_refund", refundId)

    const result =
      rejectedRefund as
        RejectedRefundData

    return jsonResponse({
      success: true,

      refund: {
        id:
          result.id,

        status:
          "rejected",

        amount:
          result.amount,

        stripeRefundId:
          null,
      },
    })
  } catch (error) {
    const errorCode =
      error instanceof Error
        ? error.message
        : "refund_rejection_failed"

    if (
      errorCode ===
      "refund_not_reviewable"
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            errorCode,
        },
        409,
      )
    }

    console.error(
      "Mobile refund rejection failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "refund_rejection_failed",
      },
      500,
    )
  } finally {
    await databaseSession
      .endSession()
  }
}

async function approveRefund({
  refundId,
  reviewedBy,
  includeServiceFee,
  reviewNote,
}: {
  refundId: string
  reviewedBy: string
  includeServiceFee: boolean
  reviewNote: string
}) {
  const databaseSession =
    await mongoose
      .startSession()

  let approvedRefund:
    ApprovedRefundData | null =
    null

  try {
    await databaseSession
      .withTransaction(
        async () => {
          const refund =
            await TicketRefund.findOne({
              _id:
                refundId,

              status: {
                $in: [
                  "requested",
                  "failed",
                ],
              },
            }).session(
              databaseSession,
            )

          if (
            !refund ||
            (refund.status === "failed" && await isRefundReplaced(refund))
          ) {
            throw new Error(
              "refund_not_reviewable",
            )
          }

          const [
            order,
            payment,
          ] = await Promise.all([
            Order.findById(
              refund.orderId,
            ).session(
              databaseSession,
            ),

            Payment.findById(
              refund.paymentId,
            ).session(
              databaseSession,
            ),
          ])

          if (
            !order ||
            !payment
          ) {
            throw new Error(
              "refund_records_incomplete",
            )
          }

          const serviceFeeAmount =
            includeServiceFee &&
            order.subtotal > 0
              ? Math.round(
                  order.customerServiceFee *
                  (
                    refund.ticketSubtotal /
                    order.subtotal
                  ),
                )
              : 0

          const amount =
            refund.ticketSubtotal +
            refund.taxAmount +
            serviceFeeAmount

          const remainingCaptured =
            payment.amountCaptured -
            payment.amountRefunded

          // Paid partly or fully with TockCredit: that part goes back as
          // credit, the rest to the card.
          const split =
            await splitRefund({
              order,
              refundId:
                refund._id,
              amount,
              session:
                databaseSession,
            })

          if (
            amount <= 0 ||
            split.cardAmount >
              remainingCaptured ||
            split.creditAmount >
              split.creditLeft
          ) {
            throw new Error(
              "refund_amount_exceeded",
            )
          }

          refund.creditAmount =
            split.creditAmount

          const reviewedAt =
            new Date()

          // Set when this is another try after a failure.
          const failedAt =
            refund.status === "failed"
              ? refund.failedAt ?? refund.reviewedAt ?? reviewedAt
              : null

          refund.status =
            "approved"

          // The failed attempt's id: late news about it must not
          // touch the new one (see reconcileStripeRefund).
          refund.stripeRefundId =
            null

          refund.includeServiceFee =
            includeServiceFee

          refund.serviceFeeAmount =
            serviceFeeAmount

          refund.amount =
            amount

          refund.reviewedBy =
            new Types.ObjectId(
              reviewedBy,
            )

          refund.reviewedAt =
            reviewedAt

          refund.approvedAt =
            reviewedAt

          refund.rejectedAt =
            null

          refund.reviewNote =
            reviewNote ||
            null

          refund.failureReason =
            null

          refund.failedAt =
            null

          refund.requiresRecovery =
            false

          await refund.save({
            session:
              databaseSession,
          })

          const ticketUpdate =
            await Ticket.updateMany(
              {
                _id: {
                  $in:
                    refund.ticketIds,
                },

                status: {
                  $in: [
                    "refund_requested",
                    "active",
                  ],
                },
              },
              {
                $set: {
                  status:
                    "refund_pending",
                },
              },
              {
                session:
                  databaseSession,
              },
            )

          if (
            ticketUpdate.modifiedCount !==
            refund.ticketIds.length
          ) {
            throw new Error(
              "ticket_refund_conflict",
            )
          }

          approvedRefund = {
            id:
              refund._id
                .toString(),

            stripePaymentIntentId:
              refund
                .stripePaymentIntentId,

            amount,

            cardAmount:
              split.cardAmount,

            failedAt,

            ticketIds:
              refund.ticketIds.map(
                ticketId =>
                  ticketId
                    .toString(),
              ),
          }
        },
      )
  } catch (error) {
    const errorCode =
      error instanceof Error
        ? error.message
        : "refund_approval_failed"

    if (
      [
        "refund_not_reviewable",
        "refund_records_incomplete",
        "refund_amount_exceeded",
        "ticket_refund_conflict",
      ].includes(
        errorCode,
      )
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            errorCode,
        },
        409,
      )
    }

    console.error(
      "Mobile refund approval preparation failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "refund_approval_failed",
      },
      500,
    )
  } finally {
    await databaseSession
      .endSession()
  }

  if (!approvedRefund) {
    return jsonResponse(
      {
        success: false,
        error:
          "refund_approval_failed",
      },
      500,
    )
  }

  const refundData =
    approvedRefund as
      ApprovedRefundData

  // Closes the review for the other admins before the slow part.
  await syncNotifications("ticket_refund", refundId)

  if (
    refundData.cardAmount === 0
  ) {
    // All TockCredit: nothing for the card, settled now.
    try {
      await reconcileStripeRefund(
        creditOnlyRefund(
          refundData.id,
        ),
      )
    } catch (error) {
      console.error(
        "Mobile TockCredit refund failed:",
        error,
      )

      return jsonResponse(
        {
          success: false,
          error:
            "refund_approval_failed",
        },
        500,
      )
    }

    return jsonResponse({
      success: true,

      refund: {
        id:
          refundData.id,

        status:
          "succeeded",

        amount:
          refundData.amount,

        stripeRefundId:
          null,
      },
    })
  }

  try {
    const stripeRefund =
      await sendApprovedRefund({
        refundId:
          refundData.id,
        paymentIntentId:
          refundData.stripePaymentIntentId,
        amount:
          refundData.cardAmount,
        reviewedBy:
          reviewedBy,
        failedAt:
          refundData.failedAt,
      })

    const storedStatus =
      stripeRefund.status ===
        "succeeded"
        ? "processing"
        : stripeRefund.status

    await TicketRefund.updateOne(
      {
        _id:
          refundData.id,

        status: {
          $in: [
            "approved",
            "processing",
            "pending",
          ],
        },
      },
      {
        $set: {
          stripeRefundId:
            stripeRefund.id,

          status:
            storedStatus,
        },
      },
    )

    return jsonResponse({
      success: true,

      refund: {
        id:
          refundData.id,

        status:
          storedStatus,

        amount:
          refundData.amount,

        stripeRefundId:
          stripeRefund.id,
      },
    })
  } catch (error) {
    console.error(
      "Mobile approved Stripe refund failed:",
      error,
    )

    await Promise.all([
      TicketRefund.updateOne(
        {
          _id:
            refundData.id,

          status:
            "approved",
        },
        {
          $set: {
            status:
              "failed",

            failureReason:
              error instanceof Error
                ? error.message
                : "Stripe refund failed",

            failedAt:
              new Date(),
          },
        },
      ),

      Ticket.updateMany(
        {
          _id: {
            $in:
              refundData.ticketIds,
          },

          status:
            "refund_pending",
        },
        {
          $set: {
            status:
              "active",
          },
        },
      ),
    ])

    await syncNotifications("ticket_refund", refundData.id)

    return jsonResponse(
      {
        success: false,
        error:
          "stripe_refund_failed",
      },
      502,
    )
  }
}
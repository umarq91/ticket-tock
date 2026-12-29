import mongoose, {
  Types,
} from "mongoose"
import {
  z,
} from "zod"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  dbConnect,
} from "@/lib/dbConnect"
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

interface RefundReviewRouteProps {
  params: Promise<{
    refundId: string
  }>
}

const refundReviewSchema =
  z.object({
    decision: z.enum([
      "approved",
      "rejected",
    ]),

    includeServiceFee:
      z.boolean()
        .default(true),

    reviewNote: z
      .string()
      .trim()
      .max(2000)
      .optional()
      .default(""),
  })

export async function PATCH(
  request: Request,
  {
    params,
  }: RefundReviewRouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  if (
    session.user.role !==
    "admin"
  ) {
    return apiError(
      "access_denied",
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
    return apiError(
      "invalid_refund_id",
      400,
    )
  }

  let requestBody: unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validationResult =
    refundReviewSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return apiError(
      "invalid_refund_review",
      422,
      validationResult.error.flatten(),
    )
  }

  const {
    decision,
    includeServiceFee,
    reviewNote,
  } = validationResult.data

  await dbConnect()

  if (
    decision === "rejected"
  ) {
    const databaseSession =
      await mongoose.startSession()

    try {
      let rejectedRefund:
        | {
          id: string
          status: string
        }
        | undefined

      await databaseSession.withTransaction(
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
              session.user.id,
            )

          refund.reviewedAt =
            reviewedAt

          refund.rejectedAt =
            reviewedAt

          refund.approvedAt =
            null

          refund.reviewNote =
            reviewNote || null

          refund.includeServiceFee =
            false

          refund.serviceFeeAmount =
            0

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
              refund._id.toString(),

            status:
              refund.status,
          }
        },
      )

      if (!rejectedRefund) {
        return apiError(
          "refund_rejection_failed",
          500,
        )
      }

      await syncNotifications("ticket_refund", refundId)

      return apiSuccess({
        refund:
          rejectedRefund,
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
        return apiError(
          errorCode,
          409,
        )
      }

      console.error(
        "Refund rejection failed:",
        error,
      )

      return apiError(
        "refund_rejection_failed",
        500,
      )
    } finally {
      await databaseSession.endSession()
    }
  }

  const databaseSession =
    await mongoose.startSession()

  let approvedRefund:
    | {
      id: string
      stripePaymentIntentId:
      string
      amount: number
      cardAmount: number
      failedAt: Date | null
      ticketIds: string[]
    }
    | undefined

  try {
    await databaseSession.withTransaction(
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
            session.user.id,
          )

        refund.reviewedAt =
          reviewedAt

        refund.approvedAt =
          reviewedAt

        refund.rejectedAt =
          null

        refund.reviewNote =
          reviewNote || null

        refund.failureReason =
          null

        refund.failedAt =
          null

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
            refund._id.toString(),

          stripePaymentIntentId:
            refund.stripePaymentIntentId,

          amount,

          cardAmount:
            split.cardAmount,

          failedAt,

          ticketIds:
            refund.ticketIds.map(
              (ticketId) =>
                ticketId.toString(),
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
      return apiError(
        errorCode,
        409,
      )
    }

    console.error(
      "Refund approval failed:",
      error,
    )

    return apiError(
      "refund_approval_failed",
      500,
    )
  } finally {
    await databaseSession.endSession()
  }

  if (!approvedRefund) {
    return apiError(
      "refund_approval_failed",
      500,
    )
  }

  // Closes the review for the other admins before the slow part.
  await syncNotifications("ticket_refund", refundId)

  if (
    approvedRefund.cardAmount === 0
  ) {
    // All TockCredit: nothing for the card, settled now.
    try {
      await reconcileStripeRefund(
        creditOnlyRefund(
          approvedRefund.id,
        ),
      )
    } catch (error) {
      console.error(
        "TockCredit refund failed:",
        error,
      )

      return apiError(
        "refund_approval_failed",
        500,
      )
    }

    return apiSuccess({
      refund: {
        id:
          approvedRefund.id,

        status:
          "succeeded",

        amount:
          approvedRefund.amount,

        stripeRefundId:
          null,
      },
    })
  }

  try {
    const stripeRefund =
      await sendApprovedRefund({
        refundId:
          approvedRefund.id,
        paymentIntentId:
          approvedRefund.stripePaymentIntentId,
        amount:
          approvedRefund.cardAmount,
        reviewedBy:
          session.user.id,
        failedAt:
          approvedRefund.failedAt,
      })

    await TicketRefund.updateOne(
      {
        _id:
          approvedRefund.id,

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
            stripeRefund.status ===
              "succeeded"
              ? "processing"
              : stripeRefund.status,
        },
      },
    )

    return apiSuccess({
      refund: {
        id:
          approvedRefund.id,

        status:
          stripeRefund.status,

        amount:
          approvedRefund.amount,

        stripeRefundId:
          stripeRefund.id,
      },
    })
  } catch (error) {
    console.error(
      "Approved Stripe refund failed:",
      error,
    )

    await Promise.all([
      TicketRefund.updateOne(
        {
          _id:
            approvedRefund.id,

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
              approvedRefund.ticketIds,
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

    await syncNotifications("ticket_refund", approvedRefund.id)

    return apiError(
      "stripe_refund_failed",
      502,
    )
  }
}
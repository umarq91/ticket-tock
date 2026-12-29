// api/mobile/resale/external-orders/[orderId]/actions

// POST { action }:
//   mark_sent          seller: "I've sent the transfer"
//   confirm_received   buyer: "I accepted the transfer" (also while an
//                      automatic review is open: it then closes for the seller)
//   open_claim         buyer: reason + description (while an automatic
//                      review is open, the report is added to it)
//   respond_claim      seller: their side of a claim

import { MAX_EVIDENCE_DATA_URL_LENGTH, parseReviewEvidence } from "@/lib/commerce/externalResaleVerification"
import {
  Types,
} from "mongoose"
import {
  z,
} from "zod"

import {
  canConfirmReceived,
  canReportDuringReview,
} from "@/lib/commerce/externalClaimWindows"
import {
  confirmDuringReviewFilter,
  confirmReceivedFilter,
  markSentFilter,
  resubmitTransferProofFilter,
  openClaimFilter,
  reportDuringReviewFilter,
  respondClaimFilter,
} from "@/lib/commerce/externalOrderRules"
import {
  canOpenClaim,
  sellerResponseDeadline,
} from "@/lib/commerce/externalResale"
import {
  sendBuyerReminder,
} from "@/lib/commerce/externalResaleReminders"
import {
  dbConnect,
} from "@/lib/dbConnect"
import { syncNotifications } from "@/lib/notifications/sync"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireAppOrWebUser,
} from "@/lib/mobile-auth/requireAppOrWebUser"
import ExternalResaleOrder, {
  EXTERNAL_CLAIM_REASONS,
} from "@/models/ExternalResaleOrder"

interface RouteProps {
  params: Promise<{
    orderId: string
  }>
}

function jsonResponse(
  body: unknown,
  status = 200,
) {
  return Response.json(
    body,
    {
      status,
      headers:
        mobileCorsHeaders,
    },
  )
}

const actionSchema =
  z.discriminatedUnion(
    "action",
    [
      z.object({
        action:
          z.literal("mark_sent"),
        evidence: z.string().max(MAX_EVIDENCE_DATA_URL_LENGTH).optional(),
      }),
      z.object({
        action:
          z.literal("confirm_received"),
        evidence: z.string().max(MAX_EVIDENCE_DATA_URL_LENGTH).optional(),
      }),
      z.object({
        action:
          z.literal("open_claim"),
        reason:
          z.enum(
            EXTERNAL_CLAIM_REASONS,
          ),
        description:
          z.string()
            .trim()
            .min(10)
            .max(2000),
      }),
      z.object({
        action:
          z.literal("respond_claim"),
        response:
          z.string()
            .trim()
            .min(10)
            .max(2000),
      }),
    ],
  )

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const user =
    await requireAppOrWebUser(
      request,
    )

  if (!user) {
    return jsonResponse(
      {
        success: false,
        error:
          "authentication_required",
      },
      401,
    )
  }

  const {
    orderId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      orderId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_order_id",
      },
      400,
    )
  }

  const parsed =
    actionSchema.safeParse(
      await request
        .json()
        .catch(() => null),
    )

  if (!parsed.success) {
    return jsonResponse(
      {
        success: false,
        error:
          "validation_failed",
      },
      422,
    )
  }

  await dbConnect()

  const order =
    await ExternalResaleOrder.findById(
      orderId,
    )

  if (!order) {
    return jsonResponse(
      {
        success: false,
        error:
          "order_not_found",
      },
      404,
    )
  }

  const isBuyer =
    order.buyerId.toString() ===
    user.id

  const isSeller =
    order.sellerId.toString() ===
    user.id

  const now =
    new Date()

  const input =
    parsed.data

  function refuse(
    error: string,
  ) {
    return jsonResponse(
      {
        success: false,
        error,
      },
      409,
    )
  }

  const needsEvidence = Boolean(order.eventEndsAt)
  if ((input.action === "mark_sent" || input.action === "confirm_received") &&
      needsEvidence && (!input.evidence || !parseReviewEvidence(input.evidence))) {
    return refuse("transfer_evidence_required")
  }

  // Each change is applied only if the order is still in the state it was
  // checked in (lib/commerce/externalOrderRules.ts): a refund, a payout or
  // the other side acting at the same moment wins, and this request is
  // refused instead of overwriting it.
  let updated:
    | {
      _id: Types.ObjectId
      status: string
    }
    | null = null

  switch (input.action) {
    case "mark_sent": {
      if (!isSeller) {
        return refuse(
          "action_not_allowed",
        )
      }

      updated =
        await ExternalResaleOrder.findOneAndUpdate(
          order.transferReviewRequired && ["transfer_sent", "delivered"].includes(order.status)
            ? resubmitTransferProofFilter(order._id, order.sellerId)
            : markSentFilter(order._id, order.sellerId, now),
          {
            $set: {
              status:
                "transfer_sent",
              transferSentAt:
                now,
              ...(needsEvidence ? { sellerTransferEvidence: input.evidence, sellerEvidenceAt: now } : {}),
              ...(order.transferReviewRequired ? {
                transferReviewStatus: "pending", transferReviewNote: null,
                transferReviewedAt: null, transferReviewedBy: null,
              } : {}),
              // From now on the buyer must confirm (or an admin decides)
              // before the seller can be paid.
              confirmationRequiredAt:
                now,
            },
          },
          {
            new: true,
          },
        )
          .select("_id status")
          .lean()

      if (updated && !order.transferReviewRequired) {
        // Ask the buyer to confirm or report a problem. Recorded on the
        // order first, so the scheduled job never sends it again.
        try {
          await sendBuyerReminder(
            "sent",
            order._id,
            now,
          )
        } catch (error) {
          console.error(
            "TockTrade confirmation reminder failed:",
            error,
          )
        }
      }
      break
    }

    case "confirm_received": {
      if (
        !isBuyer ||
        !canConfirmReceived(order)
      ) {
        return refuse(
          "action_not_allowed",
        )
      }

      updated =
        await ExternalResaleOrder.findOneAndUpdate(
          confirmReceivedFilter(
            order._id,
            order.buyerId,
          ),
          {
            $set: {
              status:
                order.transferReviewRequired && order.transferReviewStatus !== "approved" ? "transfer_sent" : "delivered",
              buyerConfirmedAt:
                now,
              ...(needsEvidence ? { buyerTransferEvidence: input.evidence, buyerEvidenceAt: now } : {}),
            },
          },
          {
            new: true,
          },
        )
          .select("_id status")
          .lean()

      // During an automatic review: the buyer's confirmation closes it for
      // the seller.
      if (!updated) {
        updated =
          await ExternalResaleOrder.findOneAndUpdate(
            confirmDuringReviewFilter(
              order._id,
              order.buyerId,
            ),
            {
              $set: {
                status:
                  "delivered",
                buyerConfirmedAt:
                  now,
                ...(needsEvidence
                  ? { buyerTransferEvidence: input.evidence, buyerEvidenceAt: now, claim: null }
                  : {
                    "claim.state": "resolved_seller",
                    "claim.decidedAt": now,
                    "claim.decidedBy": "rules",
                    "claim.decisionNote": "Buyer confirmed receiving the transfer during the review.",
                  }),
              },
            },
            {
              new: true,
            },
          )
            .select("_id status")
            .lean()
      }
      break
    }

    case "open_claim": {
      if (!isBuyer) {
        return refuse(
          "claim_not_allowed",
        )
      }

      if (
        canReportDuringReview(
          order,
          input.reason,
        )
      ) {
        // The buyer's report replaces the automatic note; an admin decides.
        updated =
          await ExternalResaleOrder.findOneAndUpdate(
            reportDuringReviewFilter(
              order._id,
              order.buyerId,
            ),
            {
              $set: {
                "claim.reason":
                  input.reason,
                "claim.description":
                  input.description,
                "claim.openedBy":
                  "buyer",
                "claim.aiSummary":
                  null,
                "claim.aiRecommendation":
                  null,
              },
            },
            {
              new: true,
            },
          )
            .select("_id status")
            .lean()
        break
      }

      if (
        !canOpenClaim(
          order,
          input.reason,
          now,
        )
      ) {
        return refuse(
          "claim_not_allowed",
        )
      }

      updated =
        await ExternalResaleOrder.findOneAndUpdate(
          openClaimFilter(
            order._id,
            order.buyerId,
            order.status,
            order.claim?.decidedAt,
          ),
          {
            // The report from before the transfer stays on record.
            ...(order.claim ? { $push: { earlierClaims: order.claim } } : {}),
            $set: {
              status:
                "claim_open",
              claim: {
                state:
                  "awaiting_seller",
                reason:
                  input.reason,
                description:
                  input.description,
                openedAt: now,
                sellerResponse: null,
                sellerRespondedAt: null,
                sellerResponseDeadlineAt:
                  sellerResponseDeadline(now),
                aiSummary: null,
                aiRecommendation: null,
                decidedAt: null,
                decidedBy: null,
                decisionNote: null,
                openedBy: "buyer",
              },
            },
          },
          {
            new: true,
          },
        )
          .select("_id status")
          .lean()

      if (!updated) {
        return refuse(
          "claim_not_allowed",
        )
      }
      break
    }

    case "respond_claim": {
      if (!isSeller) {
        return refuse(
          "action_not_allowed",
        )
      }

      updated =
        await ExternalResaleOrder.findOneAndUpdate(
          respondClaimFilter(
            order._id,
            order.sellerId,
          ),
          {
            $set: {
              "claim.sellerResponse":
                input.response,
              "claim.sellerRespondedAt":
                now,
              "claim.state":
                "needs_review",
            },
          },
          {
            new: true,
          },
        )
          .select("_id status")
          .lean()
      break
    }
  }

  if (!updated) {
    return refuse(
      "action_not_allowed",
    )
  }

  await syncNotifications("resale_order", order._id)

  return jsonResponse({
    success: true,
    data: {
      id:
        updated._id.toString(),
      status:
        updated.status,
    },
  })
}

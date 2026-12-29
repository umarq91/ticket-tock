// api/admin/external-resale-claims/[orderId]

// POST { decision: "refund_buyer" | "pay_seller", note? } — an admin decides
// a claim on a ticket from another platform. Refunds go back to the buyer's
// card through Stripe; "pay_seller" releases the held money to the normal
// payout after the event, or, if the seller never sent the ticket, lets the
// sale go on from there.

import {
  Types,
} from "mongoose"
import {
  NextResponse,
} from "next/server"
import {
  z,
} from "zod"

import { getExternalResaleReviewAdmin } from "@/lib/commerce/externalResaleReviewAdmin"
import {
  refundExternalResaleOrder,
} from "@/lib/commerce/externalResale"
import {
  NO_TRANSFER_PROOF,
  openClaimDecisionFilter,
} from "@/lib/commerce/externalOrderRules"
import {
  resumedTransferDeadlineAt,
} from "@/lib/commerce/otherAppCutoffs"
import { syncNotifications } from "@/lib/notifications/sync"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"

interface RouteProps {
  params: Promise<{
    orderId: string
  }>
}

const bodySchema =
  z.object({
    decision:
      z.enum([
        "refund_buyer",
        "pay_seller",
      ]),
    note:
      z.string()
        .trim()
        .max(1000)
        .optional(),
  })

function failure(
  error: string,
  status: number,
) {
  return NextResponse.json(
    {
      ok: false,
      error,
    },
    {
      status,
    },
  )
}

export async function POST(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const adminId = await getExternalResaleReviewAdmin(request)
  if (!adminId) return Response.json({ ok: false, error: "access_denied" }, { status: 403 })

  const {
    orderId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      orderId,
    )
  ) {
    return failure(
      "invalid_order_id",
      400,
    )
  }

  const parsed =
    bodySchema.safeParse(
      await request
        .json()
        .catch(() => null),
    )

  if (!parsed.success) {
    return failure(
      "validation_failed",
      422,
    )
  }

  const now =
    new Date()

  const decision =
    parsed.data.decision

  // The transfer proof was approved but the buyer's email never arrived: a
  // decision for the seller replaces that email, or the sale would stay held
  // forever. Never when the proof itself isn't approved.
  const waivesNotice =
    decision === "pay_seller" &&
    Boolean(
      await ExternalResaleOrder.exists({
        ...openClaimDecisionFilter(orderId),
        transferReviewRequired: true,
        transferReviewStatus: "approved",
        buyerApprovedNoticeDeliveredAt: null,
      }),
    )

  // Reported before the seller sent the ticket: they still have to.
  const unsent =
    decision === "pay_seller"
      ? await ExternalResaleOrder.findOne({
        ...openClaimDecisionFilter(orderId),
        ...NO_TRANSFER_PROOF,
      })
        .select("eventStartsAt")
        .lean()
      : null

  // Decided only if the claim is still open (and no refund has started):
  // a second click, or the rules deciding at the same moment, finds it
  // closed and changes nothing.
  const decided =
    await ExternalResaleOrder.findOneAndUpdate(
      {
        ...openClaimDecisionFilter(
          orderId,
        ),
        ...(waivesNotice ? { transferReviewStatus: "approved" } : {}),
        ...(unsent ? NO_TRANSFER_PROOF : {}),
      },
      {
        $set: {
          ...(waivesNotice ? { buyerNoticeWaivedAt: now } : {}),
          "claim.decidedAt":
            now,
          "claim.decidedBy":
            "admin",
          "claim.decisionNote":
            parsed.data.note ?? null,
          "claim.state":
            decision ===
            "refund_buyer"
              ? "resolved_buyer"
              : "resolved_seller",
          // For the seller: back to delivered, then paid on the usual date.
          ...(decision ===
          "refund_buyer"
            ? {}
            : unsent
              ? {
                status:
                  "awaiting_transfer",
                transferDeadlineAt:
                  resumedTransferDeadlineAt(
                    now,
                    unsent.eventStartsAt,
                  ),
                // Remind the seller again before the new deadline.
                sellerDeadlineNoticeAt:
                  null,
                sellerDeadlineNoticeAttemptAt:
                  null,
              }
              : {
                status:
                  "delivered",
              }),
        },
      },
      {
        new: true,
      },
    )
      .select("_id status")
      .lean()

  if (!decided) {
    return failure(
      "claim_not_open",
      409,
    )
  }

  await syncNotifications("resale_order", decided._id)

  let status =
    decided.status

  if (
    decision ===
    "refund_buyer"
  ) {
    // If Stripe fails here, the scheduled job finishes the refund.
    if (
      await refundExternalResaleOrder(
        decided._id,
        "claim_decided_for_buyer",
        {
          status:
            "claim_open",
          "claim.state":
            "resolved_buyer",
        },
      )
    ) {
      status =
        "refunded"
    }
  }

  return NextResponse.json({
    ok: true,
    status,
  })
}

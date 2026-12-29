import { Types } from "mongoose"
import { z } from "zod"
import { getExternalResaleReviewAdmin } from "@/lib/commerce/externalResaleReviewAdmin"
import { parseReviewEvidence } from "@/lib/commerce/externalResaleVerification"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import { syncNotifications } from "@/lib/notifications/sync"
import { reviewTransferProofFilter } from "@/lib/commerce/externalOrderRules"
import { sendOrderNotice } from "@/lib/commerce/externalOrderNotices"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"

const schema = z.object({
  decision: z.enum(["approved", "sent_only", "rejected"]),
  evidenceAt: z.iso.datetime(),
  note: z.string().trim().min(5).max(1000),
  matched: z.boolean(),
})

export async function POST(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const adminId = await getExternalResaleReviewAdmin(request)
  if (!adminId) return Response.json({ ok: false, error: "access_denied" }, { status: 403 })

  const { orderId } = await params
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!Types.ObjectId.isValid(orderId) || !parsed.success) {
    return Response.json({ error: "validation_failed" }, { status: 422 })
  }
  const { decision, evidenceAt, note, matched } = parsed.data
  if (decision === "approved" && !matched) return Response.json({ error: "match_required" }, { status: 422 })
  const filter = reviewTransferProofFilter(orderId, new Date(evidenceAt))
  if (decision === "approved") {
    const candidate = await ExternalResaleOrder.findOne(filter).select("+sellerTransferEvidence").lean()
    if (!candidate?.transferRecipientEmail || !candidate.sellerTransferEvidence ||
        !parseReviewEvidence(candidate.sellerTransferEvidence) ||
        !await ExternalResaleListing.exists({ _id: candidate.listingId })) {
      return Response.json({ error: "review_not_available" }, { status: 409 })
    }
  }
  const now = new Date()
  const reviewedBy = new Types.ObjectId(adminId.toString())
  const order = await ExternalResaleOrder.findOneAndUpdate(
    filter,
    {
      $set: {
        transferReviewStatus: decision, transferReviewNote: note,
        transferReviewedAt: now, transferReviewedBy: reviewedBy,
      },
      $push: { transferReviewHistory: { status: decision, note, reviewedAt: now, reviewedBy, evidenceAt: new Date(evidenceAt) } },
    },
    { new: true },
  ).select("_id").lean()
  if (!order) return Response.json({ error: "review_not_available" }, { status: 409 })
  if (decision === "approved") {
    await sendOrderNotice("buyerApproved", order._id, now).catch(error => {
      console.error("Buyer approval notice deferred to cron:", error)
    })
  }
  await syncNotifications("resale_order", orderId)
  return Response.json({ success: true })
}

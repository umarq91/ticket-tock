import { z } from "zod"
import { getExternalResaleReviewAdmin } from "@/lib/commerce/externalResaleReviewAdmin"
import { mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { apiFailure, apiResponse } from "@/lib/mobile/apiResponse"
import ExternalResaleOrder, { EXTERNAL_ORDER_STATUSES } from "@/models/ExternalResaleOrder"

export const OPTIONS = mobileOptionsResponse
const schema = z.object({
  orderId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  status: z.enum(EXTERNAL_ORDER_STATUSES).optional(),
  review: z.enum(["pending", "sent_only", "rejected", "approved"]).optional(),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export async function GET(request: Request) {
  if (!await getExternalResaleReviewAdmin(request)) return apiFailure("access_denied", 403)
  const parsed = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!parsed.success) return apiFailure("validation_failed", 422)
  const { status, review, page, limit, orderId } = parsed.data
  const filter = { paidAt: { $ne: null }, ...(orderId && { _id: orderId }), ...(status && { status }), ...(review && { transferReviewStatus: review }) }
  const [orders, total] = await Promise.all([
    ExternalResaleOrder.find(filter)
      .select("listingId buyerId sellerId status currency buyerTotal sellerProceeds eventStartsAt eventEndsAt transferRecipientEmail transferDeadlineAt transferSentAt buyerConfirmedAt transferReviewRequired transferReviewStatus transferReviewNote sellerEvidenceAt buyerEvidenceAt buyerApprovedNoticeDeliveredAt claim payoutEligibleAt paidAt paidOutAt payoutError payoutRetryAt payoutAttempts stripeDisputeBlocked refundStartedAt refundedAt")
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ExternalResaleOrder.countDocuments(filter),
  ])
  return apiResponse({ success: true, data: { page, limit, total, orders: orders.map(({ _id, ...order }) => ({ id: _id.toString(), ...order })) } })
}

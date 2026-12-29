import { z } from "zod"
import { getExternalResaleReviewAdmin } from "@/lib/commerce/externalResaleReviewAdmin"
import { mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { apiFailure, apiResponse } from "@/lib/mobile/apiResponse"
import ExternalResaleListing, { EXTERNAL_LISTING_STATUSES } from "@/models/ExternalResaleListing"

export const OPTIONS = mobileOptionsResponse
const schema = z.object({
  listingId: z.string().regex(/^[a-f0-9]{24}$/i).optional(),
  status: z.enum(EXTERNAL_LISTING_STATUSES).default("pending_review"),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
})

export async function GET(request: Request) {
  if (!await getExternalResaleReviewAdmin(request)) return apiFailure("access_denied", 403)
  const parsed = schema.safeParse(Object.fromEntries(new URL(request.url).searchParams))
  if (!parsed.success) return apiFailure("validation_failed", 422)
  const { status, page, limit, listingId } = parsed.data
  const filter = listingId ? { _id: listingId } : { status }
  const [rows, total] = await Promise.all([
    ExternalResaleListing.find(filter).select("sellerId status platform deliveryMethod event ticketLabel currency listingPrice acquisitionPrice verification dateCheck platformOrderReference")
      .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ExternalResaleListing.countDocuments(filter),
  ])
  return apiResponse({ success: true, data: { page, limit, total, listings: rows.map(row => ({
    id: row._id.toString(), sellerId: row.sellerId.toString(), status: row.status,
    platform: row.platform, deliveryMethod: row.deliveryMethod, event: row.event,
    ticketLabel: row.ticketLabel, currency: row.currency, listingPrice: row.listingPrice,
    acquisitionPrice: row.acquisitionPrice, platformOrderReference: row.platformOrderReference,
    verification: row.verification, dateCheck: row.dateCheck,
  })) } })
}

import { Types } from "mongoose"

import { getExternalResaleReviewAdmin } from "@/lib/commerce/externalResaleReviewAdmin"
import { parseReviewEvidence } from "@/lib/commerce/externalResaleVerification"
import ExternalResaleListing from "@/models/ExternalResaleListing"

export async function GET(
  request: Request,
  { params }: { params: Promise<{ listingId: string; kind: string }> },
) {
  if (!(await getExternalResaleReviewAdmin(request))) {
    return new Response(null, { status: 403 })
  }
  const { kind, listingId } = await params
  if (!Types.ObjectId.isValid(listingId) ||
      (kind !== "ticketScreenshot" && kind !== "purchaseEvidence")) {
    return new Response(null, { status: 404 })
  }
  const listing = await ExternalResaleListing.findById(listingId)
    .select("+verificationEvidence").lean()
  const value = listing?.verificationEvidence?.[kind]
  const parsed = value ? parseReviewEvidence(value) : null
  if (!parsed) return new Response(null, { status: 404 })

  return new Response(new Uint8Array(parsed.bytes), {
    headers: {
      "Content-Type": parsed.mime,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Referrer-Policy": "no-referrer",
    },
  })
}

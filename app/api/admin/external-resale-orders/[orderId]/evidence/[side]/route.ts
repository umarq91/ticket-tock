import { Types } from "mongoose"
import { getExternalResaleReviewAdmin } from "@/lib/commerce/externalResaleReviewAdmin"
import { parseReviewEvidence } from "@/lib/commerce/externalResaleVerification"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"

export const dynamic = "force-dynamic"

export async function GET(request: Request, { params }: {
  params: Promise<{ orderId: string; side: string }>
}) {
  const adminId = await getExternalResaleReviewAdmin(request)
  if (!adminId) return Response.json({ ok: false, error: "access_denied" }, { status: 403 })

  const { orderId, side } = await params
  if (!Types.ObjectId.isValid(orderId) || (side !== "seller" && side !== "buyer")) {
    return new Response(null, { status: 404 })
  }

  const order = await ExternalResaleOrder.findById(orderId)
    .select("+sellerTransferEvidence +buyerTransferEvidence").lean()
  const value = side === "seller" ? order?.sellerTransferEvidence : order?.buyerTransferEvidence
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

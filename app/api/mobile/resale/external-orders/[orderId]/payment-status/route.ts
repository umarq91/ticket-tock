import { Types } from "mongoose"
import { dbConnect } from "@/lib/dbConnect"
import { requireMobileUser } from "@/lib/mobile-auth/require-mobile-user"
import { mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { apiFailure, apiResponse } from "@/lib/mobile/apiResponse"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"

export const OPTIONS = mobileOptionsResponse

export async function GET(request: Request, { params }: { params: Promise<{ orderId: string }> }) {
  const user = await requireMobileUser(request)
  if (!user) return apiFailure("authentication_required", 401)
  const { orderId } = await params
  if (!Types.ObjectId.isValid(orderId)) return apiFailure("invalid_order_id", 400)
  await dbConnect()
  // Pending payment is visible only to its buyer. Never trust a browser return.
  const order = await ExternalResaleOrder.findOne({ _id: orderId, buyerId: user.id })
    .select("status paidAt reservedUntil currency buyerTotal").lean()
  if (!order) return apiFailure("order_not_found", 404)
  return apiResponse({ success: true, data: {
    orderId: order._id.toString(), status: order.status, paid: Boolean(order.paidAt),
    paidAt: order.paidAt?.toISOString() ?? null, reservedUntil: order.reservedUntil.toISOString(),
    reservationElapsed: !order.paidAt && order.reservedUntil.getTime() <= Date.now(),
    currency: order.currency, amount: order.buyerTotal,
  } })
}

import { getSellerConnectState } from "@/lib/commerce/resaleSellerConnect"
import { requireMobileUser } from "@/lib/mobile-auth/require-mobile-user"
import { mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { apiFailure, apiResponse } from "@/lib/mobile/apiResponse"

export const OPTIONS = mobileOptionsResponse

export async function GET(request: Request) {
  const user = await requireMobileUser(request)
  if (!user) return apiFailure("authentication_required", 401)
  try {
    const account = await getSellerConnectState(user.id, { refresh: true })
    return apiResponse({ success: true, data: { connected: account !== null, ready: account?.ready ?? false, account } })
  } catch (error) {
    console.error("Mobile seller account lookup failed:", error)
    return apiFailure("payout_account_load_failed", 502)
  }
}

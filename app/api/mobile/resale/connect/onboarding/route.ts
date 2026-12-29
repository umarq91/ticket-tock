import { z } from "zod"
import { EXTERNAL_RESALE_ENABLED } from "@/lib/features"
import { createSellerConnectLink, SellerConnectError } from "@/lib/commerce/resaleSellerConnect"
import { requireMobileUser } from "@/lib/mobile-auth/require-mobile-user"
import { mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { apiFailure, apiResponse } from "@/lib/mobile/apiResponse"

export const OPTIONS = mobileOptionsResponse
const schema = z.object({ countryCode: z.literal("MX") })

export async function POST(request: Request) {
  if (!EXTERNAL_RESALE_ENABLED) return apiFailure("resale_unavailable", 404)
  const user = await requireMobileUser(request)
  if (!user) return apiFailure("authentication_required", 401)
  const body = schema.safeParse(await request.json().catch(() => null))
  if (!body.success) return apiFailure("validation_failed", 422)
  try {
    const url = await createSellerConnectLink(user.id, body.data.countryCode, "app")
    return apiResponse({ success: true, data: { url } })
  } catch (error) {
    if (error instanceof SellerConnectError) return apiFailure(error.code, error.status)
    console.error("Mobile seller onboarding failed:", error)
    return apiFailure("connect_onboarding_failed", 502)
  }
}

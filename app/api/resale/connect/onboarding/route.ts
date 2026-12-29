// POST { countryCode }: a resale seller starts or continues Stripe's payout
// set-up. See lib/commerce/resaleSellerConnect.ts.

import { z } from "zod"

import { auth } from "@/auth"
import { SellerConnectError, createSellerConnectLink } from "@/lib/commerce/resaleSellerConnect"
import { EXTERNAL_RESALE_ENABLED } from "@/lib/features"

const schema = z.object({ countryCode: z.string().trim().length(2) })

function fail(error: string, status: number) {
  return Response.json({ ok: false, error }, { status })
}

export async function POST(request: Request) {
  if (!EXTERNAL_RESALE_ENABLED) return fail("resale_unavailable", 404)
  const session = await auth()
  if (!session?.user?.id) return fail("authentication_required", 401)
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return fail("validation_failed", 422)
  try {
    return Response.json({
      ok: true,
      url: await createSellerConnectLink(session.user.id, parsed.data.countryCode),
    })
  } catch (error) {
    if (error instanceof SellerConnectError) return fail(error.code, error.status)
    console.error("Resale seller Stripe onboarding failed:", error)
    return fail("connect_onboarding_failed", 502)
  }
}

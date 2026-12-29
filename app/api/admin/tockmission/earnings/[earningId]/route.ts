// app/api/admin/tockmission/earnings/[earningId]/route.ts
//
// Admin: hold / release hold / reverse / restore one TockMission earning.

import { z } from "zod"

import { auth } from "@/auth"
import { apiError, apiSuccess } from "@/lib/api/apiResponse"
import { TOCKMISSION_ENABLED } from "@/lib/features"
import { applyAdminEarningAction } from "@/lib/referrals/referralEarnings"

export const runtime = "nodejs"

interface RouteProps {
  params: Promise<{
    earningId: string
  }>
}

const actionSchema = z.object({
  action: z.enum(["hold", "release_hold", "reverse", "restore"]),
  note: z.string().trim().max(500).nullish(),
})

export async function POST(request: Request, { params }: RouteProps) {
  if (!TOCKMISSION_ENABLED) {
    return apiError("not_found", 404)
  }

  const session = await auth()

  if (!session?.user?.id) {
    return apiError("authentication_required", 401)
  }

  if (session.user.role !== "admin") {
    return apiError("access_denied", 403)
  }

  let body: unknown

  try {
    body = await request.json()
  } catch {
    return apiError("invalid_json", 400)
  }

  const parsed = actionSchema.safeParse(body)

  if (!parsed.success) {
    return apiError("validation_failed", 422)
  }

  const { earningId } = await params

  const earning = await applyAdminEarningAction({
    earningId,
    action: parsed.data.action,
    note: parsed.data.note ?? null,
  })

  if (!earning) {
    return apiError("not_found", 404)
  }

  return apiSuccess({
    earning: {
      id: earning._id.toString(),
      status: earning.status,
      heldByAdmin: earning.heldByAdmin,
      manuallyReversed: earning.manuallyReversed,
      reversedAmount: earning.reversedAmount,
    },
  })
}

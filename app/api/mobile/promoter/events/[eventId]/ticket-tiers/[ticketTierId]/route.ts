// api/mobile/promoter/events/[eventId]/ticket-tiers/[ticketTierId]

import {
  NextResponse,
} from "next/server"

import {
  updateTicketTierForActor,
} from "@/lib/events/updateTicketTier"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

export const dynamic =
  "force-dynamic"

export const runtime =
  "nodejs"

interface RouteProps {
  params: Promise<{
    eventId: string
    ticketTierId: string
  }>
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

/** Edit a ticket type from the app, with exactly the website's rules. */
export async function PATCH(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const user =
    await requireMobileUser(request)

  if (!user) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "authentication_required",
        },
      },
      {
        status: 401,
        headers: mobileCorsHeaders,
      },
    )
  }

  const {
    eventId,
    ticketTierId,
  } = await params

  const response =
    await updateTicketTierForActor({
      request,
      eventId,
      ticketTierId,
      actor: {
        id: user.id,
        role: user.role,
        promoterStatus:
          user.promoterStatus,
      },
    })

  for (const [key, value] of Object.entries(
    mobileCorsHeaders,
  )) {
    response.headers.set(key, value)
  }

  return response
}

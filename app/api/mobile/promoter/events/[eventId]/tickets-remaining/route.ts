// api/mobile/promoter/events/[eventId]/tickets-remaining
//
// App version of the "show tickets remaining" setting (Cantina build list
// item 5). Body: { display: "hidden" | "shown" | "low", lowThreshold? }.

import {
  NextResponse,
} from "next/server"

import {
  saveTicketsRemainingSetting,
} from "@/lib/events/saveTicketsRemainingSetting"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

function respond(
  body: unknown,
  status = 200,
) {
  return NextResponse.json(
    body,
    {
      status,
      headers: mobileCorsHeaders,
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function PATCH(
  request: Request,
  {
    params,
  }: {
    params: Promise<{
      eventId: string
    }>
  },
) {
  const user =
    await requireMobileUser(request)

  if (!user) {
    return respond(
      {
        ok: false,
        error: "authentication_required",
      },
      401,
    )
  }

  const {
    eventId,
  } = await params

  let body: unknown

  try {
    body = await request.json()
  } catch {
    return respond(
      {
        ok: false,
        error: "invalid_json",
      },
      400,
    )
  }

  const result =
    await saveTicketsRemainingSetting({
      userId:
        user.id,
      eventId,
      body,
    })

  if (!result.ok) {
    return respond(
      {
        ok: false,
        error: result.error,
      },
      result.status,
    )
  }

  return respond(result)
}

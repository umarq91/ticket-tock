// api/promoter/events/[eventId]/tickets-remaining
//
// Whether buyers see how many tickets are left (Cantina build list item 5).
// Body: { display: "hidden" | "shown" | "low", lowThreshold?: number }.

import {
  NextResponse,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  saveTicketsRemainingSetting,
} from "@/lib/events/saveTicketsRemainingSetting"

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
  const session =
    await auth()

  if (!session?.user?.id) {
    return NextResponse.json(
      {
        ok: false,
        error: "authentication_required",
      },
      {
        status: 401,
      },
    )
  }

  const {
    eventId,
  } = await params

  let body: unknown

  try {
    body = await request.json()
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: "invalid_json",
      },
      {
        status: 400,
      },
    )
  }

  const result =
    await saveTicketsRemainingSetting({
      userId:
        session.user.id,
      eventId,
      body,
    })

  if (!result.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: result.error,
      },
      {
        status: result.status,
      },
    )
  }

  return NextResponse.json(result)
}

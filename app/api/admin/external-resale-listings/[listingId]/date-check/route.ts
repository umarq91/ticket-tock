// api/admin/external-resale-listings/[listingId]/date-check

// POST { decision: "keep_seller_time" | "use_reference_time" } — an admin
// checks a TockTrade listing whose start time was flagged (more than 1 hour
// off the event we know). Until then its payouts wait.

import {
  Types,
} from "mongoose"
import {
  NextResponse,
} from "next/server"
import {
  z,
} from "zod"

import { getExternalResaleReviewAdmin } from "@/lib/commerce/externalResaleReviewAdmin"
import {
  ExternalResaleError,
  resolveExternalListingDateCheck,
} from "@/lib/commerce/externalResale"

interface RouteProps {
  params: Promise<{
    listingId: string
  }>
}

const bodySchema =
  z.object({
    decision:
      z.enum([
        "keep_seller_time",
        "use_reference_time",
      ]),
  })

function failure(
  error: string,
  status: number,
) {
  return NextResponse.json(
    {
      ok: false,
      error,
    },
    {
      status,
    },
  )
}

export async function POST(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  const adminId = await getExternalResaleReviewAdmin(request)
  if (!adminId) return Response.json({ ok: false, error: "access_denied" }, { status: 403 })

  const {
    listingId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      listingId,
    )
  ) {
    return failure(
      "invalid_listing_id",
      400,
    )
  }

  const parsed =
    bodySchema.safeParse(
      await request
        .json()
        .catch(() => null),
    )

  if (!parsed.success) {
    return failure(
      "validation_failed",
      422,
    )
  }

  try {
    const result =
      await resolveExternalListingDateCheck({
        listingId,
        adminId:
          adminId.toString(),
        decision:
          parsed.data.decision,
      })

    return NextResponse.json({
      ok: true,
      ...result,
    })
  } catch (error) {
    if (
      error instanceof
      ExternalResaleError
    ) {
      return failure(
        error.code,
        error.status,
      )
    }

    throw error
  }
}

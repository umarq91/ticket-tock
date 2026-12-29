// api/mobile/resale/external-listings/[listingId]/checkout

// POST { locale, confirmedEventStartsAt }: reserves a ticket from another
// platform for the signed-in buyer and returns a Stripe checkout link. The
// listing is held for 30 minutes. The buyer must have confirmed the event's
// start time (the one shown to them), or the checkout is refused.

import { localeSchema } from "@/lib/validation/locale"
import {
  Types,
} from "mongoose"
import {
  z,
} from "zod"

import {
  createExternalResaleCheckout,
  ExternalResaleError,
} from "@/lib/commerce/externalResale"
import {
  EXTERNAL_RESALE_ENABLED,
} from "@/lib/features"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"
import {
  requireAppOrWebUser,
} from "@/lib/mobile-auth/requireAppOrWebUser"

interface RouteProps {
  params: Promise<{
    listingId: string
  }>
}

function jsonResponse(
  body: unknown,
  status = 200,
) {
  return Response.json(
    body,
    {
      status,
      headers:
        mobileCorsHeaders,
    },
  )
}

const bodySchema =
  z.object({
    locale:
      localeSchema
        .default("es-MX"),
    // The event start time the buyer confirmed, as shown to them (ISO).
    confirmedEventStartsAt:
      z.coerce
        .date()
        .optional(),
  })

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request: Request,
  {
    params,
  }: RouteProps,
) {
  if (!EXTERNAL_RESALE_ENABLED) {
    return jsonResponse(
      {
        success: false,
        error:
          "resale_unavailable",
      },
      404,
    )
  }

  const user =
    await requireAppOrWebUser(
      request,
    )

  if (!user) {
    return jsonResponse(
      {
        success: false,
        error:
          "authentication_required",
      },
      401,
    )
  }

  const {
    listingId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      listingId,
    )
  ) {
    return jsonResponse(
      {
        success: false,
        error:
          "invalid_listing_id",
      },
      400,
    )
  }

  const body =
    bodySchema.safeParse(
      await request
        .json()
        .catch(() => ({})),
    )

  try {
    const result =
      await createExternalResaleCheckout({
        listingId,
        buyerId:
          user.id,
        locale:
          body.success
            ? body.data.locale
            : "es-MX",
        confirmedEventStartsAt:
          body.success
            ? body.data.confirmedEventStartsAt ??
              null
            : null,
        source:
          request.headers
            .get("authorization")
            ?.startsWith("Bearer ")
            ? "app"
            : "web",
      })

    return jsonResponse({
      success: true,
      data: result,
    })
  } catch (error) {
    if (
      error instanceof
      ExternalResaleError
    ) {
      return jsonResponse(
        {
          success: false,
          error:
            error.code,
        },
        error.status,
      )
    }

    throw error
  }
}

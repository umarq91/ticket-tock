import {
  Types,
} from "mongoose"
import type {
  NextRequest,
} from "next/server"

import {
  auth,
} from "@/auth"
import {
  apiError,
  apiSuccess,
} from "@/lib/api/apiResponse"
import {
  dbConnect,
} from "@/lib/dbConnect"
import {
  searchMapboxAddresses,
} from "@/lib/mapboxGeocoding"
import {
  updateVenueSchema,
} from "@/lib/validation/venue"
import Event from "@/models/Event"
import Venue from "@/models/Venue"

interface VenueRouteProps {
  params: Promise<{
    venueId: string
  }>
}

async function getAuthorisedVenue(
  venueId: string,
  userId: string,
  isAdmin: boolean,
) {
  const venue =
    await Venue.findById(
      venueId,
    )

  if (!venue) {
    return {
      venue: null,
      error:
        "venue_not_found",
      status: 404,
    } as const
  }

  const ownsVenue =
    venue.promoterId.toString() ===
    userId

  if (
    !isAdmin &&
    !ownsVenue
  ) {
    return {
      venue: null,
      error:
        "venue_access_denied",
      status: 403,
    } as const
  }

  return {
    venue,
    error: null,
    status: 200,
  } as const
}

export async function GET(
  _request: NextRequest,
  {
    params,
  }: VenueRouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  if (
    session.user.role !==
      "promoter" &&
    session.user.role !==
      "admin"
  ) {
    return apiError(
      "access_denied",
      403,
    )
  }

  const {
    venueId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      venueId,
    )
  ) {
    return apiError(
      "invalid_venue_id",
      400,
    )
  }

  await dbConnect()

  const result =
    await getAuthorisedVenue(
      venueId,
      session.user.id,
      session.user.role ===
        "admin",
    )

  if (!result.venue) {
    return apiError(
      result.error,
      result.status,
    )
  }

  const venue =
    result.venue

  return apiSuccess({
    venue: {
      id:
        venue._id.toString(),
      name: venue.name,
      slug: venue.slug,
      address:
        venue.address,
      addressLine1:
        venue.addressLine1,
      addressLine2:
        venue.addressLine2,
      city: venue.city,
      region: venue.region,
      postalCode:
        venue.postalCode,
      country:
        venue.country,
      countryCode:
        venue.countryCode,
      timezone:
        venue.timezone,
      mapboxId:
        venue.mapboxId,
      geo: venue.geo,
      capacity:
        venue.capacity,
      active:
        venue.active,
      createdAt:
        venue.createdAt,
      updatedAt:
        venue.updatedAt,
    },
  })
}

export async function PATCH(
  request: NextRequest,
  {
    params,
  }: VenueRouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  if (
    session.user.role !==
      "promoter" &&
    session.user.role !==
      "admin"
  ) {
    return apiError(
      "access_denied",
      403,
    )
  }

  if (
    session.user.role ===
      "promoter" &&
    session.user
      .promoterStatus !==
      "approved"
  ) {
    return apiError(
      "promoter_not_approved",
      403,
    )
  }

  const {
    venueId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      venueId,
    )
  ) {
    return apiError(
      "invalid_venue_id",
      400,
    )
  }

  let requestBody: unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return apiError(
      "invalid_json",
      400,
    )
  }

  const validationResult =
    updateVenueSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return apiError(
      "validation_failed",
      422,
      validationResult.error
        .flatten(),
    )
  }

  await dbConnect()

  const result =
    await getAuthorisedVenue(
      venueId,
      session.user.id,
      session.user.role ===
        "admin",
    )

  if (!result.venue) {
    return apiError(
      result.error,
      result.status,
    )
  }

  const venue =
    result.venue
  const input =
    validationResult.data

  try {
    if (
      input.name !==
      undefined
    ) {
      venue.name =
        input.name
    }

    if (
      input.addressLine2 !==
      undefined
    ) {
      venue.addressLine2 =
        input.addressLine2
    }

    if (
      input.capacity !==
      undefined
    ) {
      venue.capacity =
        input.capacity
    }

    if (
      input.active !==
      undefined
    ) {
      venue.active =
        input.active
    }

    if (
      input.addressQuery
    ) {
      const [
        verifiedAddress,
      ] =
        await searchMapboxAddresses({
          query:
            input.addressQuery,
          language:
            input.language ??
            "es",
          permanent: false,
          autocomplete: false,
          limit: 1,
        })

      if (!verifiedAddress) {
        return apiError(
          "address_not_found",
          404,
        )
      }

      venue.address =
        verifiedAddress.address
      venue.addressLine1 =
        verifiedAddress
          .addressLine1
      venue.city =
        verifiedAddress.city
      venue.region =
        verifiedAddress.region
      venue.postalCode =
        verifiedAddress
          .postalCode
      venue.country =
        verifiedAddress.country
      venue.countryCode =
        verifiedAddress
          .countryCode
      venue.timezone =
        verifiedAddress.timezone
      venue.mapboxId =
        verifiedAddress.mapboxId
      venue.geo =
        verifiedAddress.geo
    }

    await venue.save()

    return apiSuccess({
      venue: {
        id:
          venue._id.toString(),
        name: venue.name,
        address:
          venue.address,
        city: venue.city,
        country:
          venue.country,
        timezone:
          venue.timezone,
        capacity:
          venue.capacity,
        active:
          venue.active,
        updatedAt:
          venue.updatedAt,
      },
    })
  } catch (error) {
    console.error(
      "Venue update error:",
      error,
    )

    return apiError(
      "venue_update_failed",
      500,
    )
  }
}

export async function DELETE(
  _request: NextRequest,
  {
    params,
  }: VenueRouteProps,
) {
  const session =
    await auth()

  if (!session?.user?.id) {
    return apiError(
      "authentication_required",
      401,
    )
  }

  if (
    session.user.role !==
      "promoter" &&
    session.user.role !==
      "admin"
  ) {
    return apiError(
      "access_denied",
      403,
    )
  }

  if (
    session.user.role ===
      "promoter" &&
    session.user
      .promoterStatus !==
      "approved"
  ) {
    return apiError(
      "promoter_not_approved",
      403,
    )
  }

  const {
    venueId,
  } = await params

  if (
    !Types.ObjectId.isValid(
      venueId,
    )
  ) {
    return apiError(
      "invalid_venue_id",
      400,
    )
  }

  await dbConnect()

  const result =
    await getAuthorisedVenue(
      venueId,
      session.user.id,
      session.user.role ===
        "admin",
    )

  if (!result.venue) {
    return apiError(
      result.error,
      result.status,
    )
  }

  const venue =
    result.venue

  const linkedEvent =
    await Event.exists({
      venueId:
        venue._id,
    })

  if (linkedEvent) {
    return apiError(
      "venue_in_use",
      409,
    )
  }

  try {
    await Venue.deleteOne({
      _id:
        venue._id,
    })

    return apiSuccess({
      deleted: true,
      venueId:
        venue._id.toString(),
    })
  } catch (error) {
    console.error(
      "Venue deletion error:",
      error,
    )

    return apiError(
      "venue_deletion_failed",
      500,
    )
  }
}
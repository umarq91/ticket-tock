// app/api/promoter/venues/route.ts

import {
  randomUUID,
} from "crypto"
import type {
  NextRequest,
} from "next/server"
import {
  Types,
} from "mongoose"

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
  createVenueSchema,
} from "@/lib/validation/venue"
import Venue from "@/models/Venue"

function createVenueSlug(
  name: string,
) {
  const normalizedName =
    name
      .normalize("NFD")
      .replace(
        /[\u0300-\u036f]/g,
        "",
      )
      .toLowerCase()
      .trim()
      .replace(
        /[^a-z0-9]+/g,
        "-",
      )
      .replace(
        /^-+|-+$/g,
        "",
      )
      .slice(0, 100)

  const suffix =
    randomUUID()
      .replaceAll("-", "")
      .slice(0, 8)

  return `${
    normalizedName || "venue"
  }-${suffix}`
}

export async function GET() {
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
    session.user.role !== "admin"
  ) {
    return apiError(
      "access_denied",
      403,
    )
  }

  await dbConnect()

  const query =
    session.user.role === "admin"
      ? {}
      : {
          promoterId:
            new Types.ObjectId(
              session.user.id,
            ),
        }

  const venues =
    await Venue.find(query)
      .sort({
        name: 1,
      })
      .lean()

  return apiSuccess({
    venues: venues.map(
      (venue) => ({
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
        capacity:
          venue.capacity,
        active: venue.active,
      }),
    ),
  })
}

export async function POST(
  request: NextRequest,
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
    session.user.role !== "admin"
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
    createVenueSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return apiError(
      "validation_failed",
      422,
      validationResult.error.flatten(),
    )
  }

  const input =
    validationResult.data

  try {
    const [
      verifiedAddress,
    ] =
      await searchMapboxAddresses({
        query:
          input.addressQuery,
        language:
          input.language,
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

    await dbConnect()

    const venue =
      await Venue.create({
        promoterId:
          new Types.ObjectId(
            session.user.id,
          ),

        name:
          input.name,

        slug:
          createVenueSlug(
            input.name,
          ),

        address:
          verifiedAddress.address,

        addressLine1:
          verifiedAddress.addressLine1,

        addressLine2:
          input.addressLine2 ||
          null,

        city:
          verifiedAddress.city,

        region:
          verifiedAddress.region,

        postalCode:
          verifiedAddress.postalCode,

        country:
          verifiedAddress.country,

        countryCode:
          verifiedAddress.countryCode,

        timezone:
          verifiedAddress.timezone,

        mapboxId:
          verifiedAddress.mapboxId,

        geo:
          verifiedAddress.geo,

        capacity:
          input.capacity ??
          null,

        active: true,
      })

    return apiSuccess(
      {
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
        },
      },
      201,
    )
  } catch (error) {
    console.error(
      "Venue creation error:",
      error,
    )

    return apiError(
      "venue_creation_failed",
      500,
    )
  }
}
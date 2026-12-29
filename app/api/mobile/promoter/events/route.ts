import {
  Types,
} from "mongoose"

import {
  NextRequest,
  NextResponse,
} from "next/server"

import {
  dbConnect,
} from "@/lib/dbConnect"

import {
  createEventSlug,
} from "@/lib/events/createEventSlug"

import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

import {
  requireMobileUser,
} from "@/lib/mobile-auth/require-mobile-user"

import {
  translateLocalizedFields,
} from "@/lib/translation/deepl"

import {
  createEventSchema,
} from "@/lib/validation/event"

import {
  logTeamActivity,
} from "@/lib/team/access"
import {
  getMobileActingPromoter,
} from "@/lib/team/context"
import {
  can,
} from "@/lib/team/permissions"
import Event from "@/models/Event"
import User from "@/models/User"

export const dynamic =
  "force-dynamic"

export const runtime =
  "nodejs"

function mobileError(
  code:
    string,
  status:
    number,
  details?:
    unknown,
) {
  return NextResponse.json(
    {
      ok:
        false,

      error: {
        code,

        ...(details !==
        undefined
          ? {
              details,
            }
          : {}),
      },
    },
    {
      status,

      headers:
        mobileCorsHeaders,
    },
  )
}

function mobileSuccess(
  data:
    unknown,
  status =
    200,
) {
  return NextResponse.json(
    {
      ok:
        true,

      data,
    },
    {
      status,

      headers:
        mobileCorsHeaders,
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function POST(
  request:
    NextRequest,
) {
  const authenticatedUser =
    await requireMobileUser(
      request,
    )

  if (!authenticatedUser) {
    return mobileError(
      "authentication_required",
      401,
    )
  }

  // The owner, an admin, or a team member who may create events for the
  // promoter account they act for (Cantina item 6).
  const acting =
    await getMobileActingPromoter(
      request,
      authenticatedUser.id,
    )

  if (
    !acting ||
    !can(
      acting.access,
      "events.create",
    )
  ) {
    return mobileError(
      "access_denied",
      403,
    )
  }

  if (!acting.access.isAdmin) {
    await dbConnect()

    const owner =
      await User.findById(
        acting.access.promoterId,
      )
        .select("promoterStatus")
        .lean()

    if (
      owner?.promoterStatus !==
      "approved"
    ) {
      return mobileError(
        "promoter_not_approved",
        403,
      )
    }
  }

  let requestBody:
    unknown

  try {
    requestBody =
      await request.json()
  } catch {
    return mobileError(
      "invalid_json",
      400,
    )
  }

  const validationResult =
    createEventSchema.safeParse(
      requestBody,
    )

  if (
    !validationResult.success
  ) {
    return mobileError(
      "validation_failed",
      422,
      validationResult
        .error
        .flatten(),
    )
  }

  const input =
    validationResult.data

  const now =
    new Date()

  let sourceLocale =
    input.sourceLocaleHint

  let translatedContent:
    | Awaited<
        ReturnType<
          typeof translateLocalizedFields<{
            title: string
            summary: string
            description: string
          }>
        >
      >["content"]
    | null =
    null

  try {
    const translation =
      await translateLocalizedFields(
        input.content,
        {
          sourceHint:
            input.sourceLocaleHint,
        },
      )

    sourceLocale =
      translation.sourceLocale

    translatedContent =
      translation.content
  } catch (error) {
    console.error(
      "Initial mobile event translation failed:",
      error,
    )
  }

  await dbConnect()

  const promoterId =
    new Types.ObjectId(
      acting.access.promoterId,
    )

  const slug =
    createEventSlug(
      input.content.title,
    )

  try {
    const event =
      await Event.create({
        promoterId,

        // New events hide how many tickets are left until the promoter
        // shows them (Cantina item 5).
        ticketsRemainingDisplay:
            "hidden",

        venueId:
          null,

        slug,

        sourceLocale,

        content:
          translatedContent
            ? {
                es: {
                  title:
                    translatedContent
                      .es
                      .title,

                  shortDescription:
                    translatedContent
                      .es
                      .summary,

                  description:
                    translatedContent
                      .es
                      .description,

                  translationSource:
                    sourceLocale ===
                      "es-MX"
                      ? "provider"
                      : "machine",

                  translationStatus:
                    sourceLocale ===
                      "es-MX"
                      ? "original"
                      : "ready",

                  updatedAt:
                    now,
                },

                en: {
                  title:
                    translatedContent
                      .en
                      .title,

                  shortDescription:
                    translatedContent
                      .en
                      .summary,

                  description:
                    translatedContent
                      .en
                      .description,

                  translationSource:
                    sourceLocale ===
                      "en"
                      ? "provider"
                      : "machine",

                  translationStatus:
                    sourceLocale ===
                      "en"
                      ? "original"
                      : "ready",

                  updatedAt:
                    now,
                },

                pt: {
                  title:
                    translatedContent
                      .pt
                      .title,

                  shortDescription:
                    translatedContent
                      .pt
                      .summary,

                  description:
                    translatedContent
                      .pt
                      .description,

                  translationSource:
                    sourceLocale ===
                      "pt-BR"
                      ? "provider"
                      : "machine",

                  translationStatus:
                    sourceLocale ===
                      "pt-BR"
                      ? "original"
                      : "ready",

                  updatedAt:
                    now,
                },
              }
            : {
                [sourceLocale ===
                "en"
                  ? "en"
                  : sourceLocale ===
                      "pt-BR"
                    ? "pt"
                    : "es"]: {
                  title:
                    input.content
                      .title,

                  shortDescription:
                    input.content
                      .summary,

                  description:
                    input.content
                      .description,

                  translationSource:
                    "provider",

                  translationStatus:
                    "original",

                  updatedAt:
                    now,
                },
              },

        category:
          input.category,

        status:
          "draft",

        visibility:
          input.visibility,

        featured:
          false,

        coverImage:
          null,

        galleryImages:
          [],

        startsAt:
          input.startsAt,

        endsAt:
          input.endsAt,

        timezone:
          input.timezone,

        location: {
          venueName:
            input.location
              .venueName,

          addressLine1:
            input.location
              .addressLine1,

          addressLine2:
            input.location
              .addressLine2 ??
            null,

          city:
            input.location
              .city,

          region:
            input.location
              .region ??
            null,

          postalCode:
            input.location
              .postalCode ??
            null,

          country:
            input.location
              .country,

          countryCode:
            input.location
              .countryCode,

          timezone:
            input.location
              .timezone,

          mapboxId:
            input.location
              .mapboxId ??
            null,

          geo:
            input.location
              .geo,
        },

        salesStartAt:
          input.salesStartAt,

        salesEndAt:
          input.salesEndAt,

        minimumAge:
          input.minimumAge ??
          null,

        translationStatus:
          translatedContent
            ? "complete"
            : "pending",

        submittedAt:
          null,

        publishedAt:
          null,

        reviewedAt:
          null,

        reviewedBy:
          null,

        rejectionReason:
          null,
      })

    // Who created it, for the team's activity log (Cantina item 6).
    await logTeamActivity({
      ownerId:
        acting.access.promoterId,
      actorId:
        authenticatedUser.id,
      action:
        "event.created",
      eventId:
        event._id.toString(),
      detail:
        input.content.title,
    })

    return mobileSuccess(
      {
        event: {
          id:
            event._id.toString(),

          slug:
            event.slug,

          status:
            event.status,
        },
      },
      201,
    )
  } catch (error) {
    console.error(
      "Mobile event creation error:",
      error instanceof
        Error
        ? {
            name:
              error.name,

            message:
              error.message,

            stack:
              error.stack,
          }
        : error,
    )

    return mobileError(
      "event_creation_failed",
      500,
    )
  }
}
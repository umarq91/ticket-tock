import type {
  Metadata,
} from "next"
import {
  notFound,
  redirect,
} from "next/navigation"
import {
  Types,
} from "mongoose"
import {
  getTranslations,
} from "next-intl/server"

import {
  EditVenueForm,
} from "@/components/venues/EditVenueForm"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import Venue from "@/models/Venue"

export const dynamic =
  "force-dynamic"

interface EditVenuePageProps {
  params: Promise<{
    venueId: string
  }>
}

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "EditVenuePage",
    )

  return {
    title:
      t("metadata.title"),
    description:
      t(
        "metadata.description",
      ),
    robots: {
      index: false,
      follow: false,
    },
  }
}

export default async function EditVenuePage({
  params,
}: EditVenuePageProps) {
  const [
    {
      venueId,
    },
    user,
    t,
  ] = await Promise.all([
    params,
    requireCurrentUser(),
    getTranslations(
      "EditVenuePage",
    ),
  ])

  if (
    user.role !==
      "promoter" &&
    user.role !==
      "admin"
  ) {
    redirect(
      "/unauthorised",
    )
  }

  if (
    user.role ===
      "promoter" &&
    user.promoterStatus !==
      "approved"
  ) {
    redirect(
      "/dashboard",
    )
  }

  if (
    !Types.ObjectId.isValid(
      venueId,
    )
  ) {
    notFound()
  }

  await dbConnect()

  const venue =
    await Venue.findById(
      venueId,
    ).lean()

  if (!venue) {
    notFound()
  }

  const ownsVenue =
    venue.promoterId.toString() ===
    user.id

  if (
    user.role !==
      "admin" &&
    !ownsVenue
  ) {
    redirect(
      "/unauthorised",
    )
  }

  return (
    <main className="min-h-[calc(100vh-4rem)] tt-stage">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-lime">
          {t("eyebrow")}
        </p>

        <h1 className="tt-display mt-3 text-3xl text-white sm:text-4xl">
          {t("title")}
        </h1>

        <p className="mt-3 max-w-2xl text-sm leading-6 text-white/78">
          {t(
            "description",
            {
              name:
                venue.name,
            },
          )}
        </p>

        <EditVenueForm
          venueId={
            venue._id.toString()
          }
          initialName={
            venue.name
          }
          initialAddress={
            venue.address
          }
          initialAddressLine2={
            venue.addressLine2 ??
            null
          }
          initialCapacity={
            venue.capacity ??
            null
          }
        />
      </div>
    </main>
  )
}
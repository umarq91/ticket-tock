// app/dashboard/venues/new/page.tsx

import type {
  Metadata,
} from "next"
import {
  redirect,
} from "next/navigation"
import {
  getTranslations,
} from "next-intl/server"

import {
  CreateVenueForm,
} from "@/components/venues/CreateVenueForm"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"

export const dynamic =
  "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "CreateVenuePage",
    )

  return {
    title: t("metadata.title"),
    description:
      t("metadata.description"),
    robots: {
      index: false,
      follow: false,
    },
  }
}

export default async function CreateVenuePage() {
  const [
    user,
    t,
  ] = await Promise.all([
    requireCurrentUser(),
    getTranslations(
      "CreateVenuePage",
    ),
  ])

  if (
    user.role !== "promoter" &&
    user.role !== "admin"
  ) {
    redirect("/unauthorised")
  }

  if (
    user.role === "promoter" &&
    user.promoterStatus !==
      "approved"
  ) {
    redirect("/dashboard")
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
          {t("description")}
        </p>

        <CreateVenueForm />
      </div>
    </main>
  )
}
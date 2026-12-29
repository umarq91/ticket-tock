import { EventSetupFrame } from "@/components/events/EventSetupFrame"
// app/dashboard/events/new/page.tsx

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
  CreateEventForm,
} from "@/components/events/CreateEventForm"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  getWebActingPromoter,
} from "@/lib/team/context"
import {
  can,
} from "@/lib/team/permissions"

export const dynamic =
  "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "CreateEventPage",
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

export default async function CreateEventPage() {
  const [
    user,
    t,
  ] = await Promise.all([
    requireCurrentUser(),

    getTranslations(
      "CreateEventPage",
    ),
  ])

  // The owner, an admin, or a team member who may create events for the
  // team they act for (Cantina item 6). The API checks again on save.
  const acting =
    user.role === "admin"
      ? null
      : await getWebActingPromoter(
        user.id,
      )

  if (
    user.role !== "admin" &&
    (
      !acting ||
      !can(
        acting.access,
        "events.create",
      )
    )
  ) {
    redirect(
      "/unauthorised",
    )
  }

  if (
    user.role ===
      "promoter" &&
    acting?.access.isOwner &&
    user.promoterStatus !==
      "approved"
  ) {
    redirect(
      "/dashboard",
    )
  }

  return (
    <EventSetupFrame step={1} title={t("title")} description={t("description")}>
        <CreateEventForm />
    </EventSetupFrame>
  )
}
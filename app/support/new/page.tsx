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
  CreateSupportTicketForm,
} from "@/components/support/CreateSupportTicketForm"
import { Page, PageHeader } from "@/components/ui/Page"
import { SupportHelp } from "../SupportHelp"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "CreateSupportTicket",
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

export default async function NewSupportTicketPage() {
  const user =
    await requireCurrentUser()

  if (
    user.role !==
      "customer" &&
    user.role !==
      "promoter"
  ) {
    redirect(
      "/dashboard/support",
    )
  }

  const t = await getTranslations("CreateSupportTicket")

  return (
    <Page width="narrow">
      <PageHeader back={{ href: "/support", label: t("back") }} title={t("title")} />
      <CreateSupportTicketForm />
      <SupportHelp />
    </Page>
  )
}

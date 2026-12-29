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
  ResaleCheckoutResult,
} from "@/components/resale/ResaleCheckoutResult"
import {
  Page,
} from "@/components/ui/Page"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import ResaleOrder from "@/models/ResaleOrder"

export const dynamic =
  "force-dynamic"

interface ResaleCheckoutSuccessPageProps {
  searchParams: Promise<{
    session_id?: string
  }>
}

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "ResaleCheckoutSuccess",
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

export default async function ResaleCheckoutSuccessPage({
  searchParams,
}: ResaleCheckoutSuccessPageProps) {
  const [
    user,
    {
      session_id:
      checkoutSessionId,
    },
  ] = await Promise.all([
    requireCurrentUser(),
    searchParams,
  ])

  if (!checkoutSessionId) {
    redirect(
      "/resale",
    )
  }

  await dbConnect()

  const resaleOrder =
    await ResaleOrder.findOne({
      stripeCheckoutSessionId:
        checkoutSessionId,

      buyerId:
        user.id,
    })
      .select(
        "_id status",
      )
      .lean()

  if (!resaleOrder) {
    redirect(
      "/resale?checkout=not_found",
    )
  }

  return (
    <Page width="narrow" className="sm:pt-12">
      <ResaleCheckoutResult
        status={
          resaleOrder.status
        }
      />
    </Page>
  )
}

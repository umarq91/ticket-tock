import type {
  Metadata,
} from "next"
import {
  Users,
} from "lucide-react"
import {
  redirect,
} from "next/navigation"
import {
  getFormatter,
  getTranslations,
} from "next-intl/server"

import { QueueItem, QueueTitle } from "@/components/admin/Queue"
import { ShowMore } from "@/components/motion"
import { DetailsGroup, DetailsRow, EmptyState, Page, PageHeader } from "@/components/ui/Page"
import {
  PromoterReviewControls,
} from "@/components/admin/PromoterReviewControls"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import User from "@/models/User"
import { getPlatformFeeDefaults } from "@/lib/commerce/getPlatformFeeDefaults"
import { PlatformFeeSettingsForm } from "@/components/admin/PlatformFeeSettingsForm"
import { PromoterAdjustmentForm } from "@/components/admin/PromoterAdjustmentForm"

export const dynamic =
  "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "AdminPromotersPage",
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

export default async function AdminPromotersPage() {
  const [
    currentUser,
    t,
    format,
  ] = await Promise.all([
    requireCurrentUser(),

    getTranslations(
      "AdminPromotersPage",
    ),

    getFormatter(),
  ])

  if (
    currentUser.role !==
    "admin"
  ) {
    redirect(
      "/unauthorised",
    )
  }

  await dbConnect()

  const [
    promoters,
    feeDefaults,
  ] = await Promise.all([
    User.find({
      role: "promoter",
    })
      .select(
        [
          "name",
          "email",
          "promoterStatus",
          "accountStatus",
          "emailVerified",
          "customerServiceFeeRateBps",
          "platformCommissionRateBps",
          "createdAt",
        ].join(" "),
      )
      .sort({
        promoterStatus: -1,
        createdAt: -1,
      })
      .lean(),

    getPlatformFeeDefaults(),
  ])

  const back = await getTranslations("DashboardBack")
  const fees = await getTranslations("PlatformFeeSettings")

  const pendingCount =
    promoters.filter(
      (promoter) =>
        promoter.promoterStatus ===
        "pending",
    ).length

  // Applications to decide first; the query's order is kept within each part.
  const ordered = [
    ...promoters.filter((promoter) => promoter.promoterStatus === "pending"),
    ...promoters.filter((promoter) => promoter.promoterStatus !== "pending"),
  ]
  const tones = { pending: "warning", approved: "lime", rejected: "danger" } as const

  return (
    <Page>
      <PageHeader
        back={{ href: "/dashboard", label: back("label") }}
        title={<QueueTitle count={pendingCount}>{t("title")}</QueueTitle>}
      />

      {promoters.length === 0 ? (
        <EmptyState icon={Users} title={t("empty.title")} description={t("empty.description")} />
      ) : (
        <ShowMore limit={Math.max(pendingCount, 6)} className="space-y-4">
          {ordered.map((promoter) => {
            const status = promoter.promoterStatus as keyof typeof tones

            return (
              <QueueItem
                key={promoter._id.toString()}
                defaultOpen={status === "pending" && pendingCount === 1}
                chips={<>
                  <span className="tt-chip" data-tone={tones[status]}>
                    <span aria-hidden className="tt-dot" />
                    {t(`statuses.${status}`)}
                  </span>
                  <span className="tt-chip" data-tone={promoter.emailVerified ? undefined : "warning"}>
                    {t(promoter.emailVerified ? "emailVerified" : "emailNotVerified")}
                  </span>
                </>}
                title={promoter.name}
                details={<>{promoter.email} · {t("joined", { date: format.dateTime(promoter.createdAt, { dateStyle: "medium" }) })}</>}
              >
                <PromoterReviewControls
                  userId={promoter._id.toString()}
                  currentStatus={status}
                  customerServiceFeeRateBps={
                    promoter.customerServiceFeeRateBps ??
                    feeDefaults.customerServiceFeeRateBps
                  }
                  platformCommissionRateBps={
                    promoter.platformCommissionRateBps ??
                    feeDefaults.platformCommissionRateBps
                  }
                />

                {status === "approved" && (
                  <PromoterAdjustmentForm userId={promoter._id.toString()} />
                )}
              </QueueItem>
            )
          })}
        </ShowMore>
      )}

      <DetailsGroup className="mt-10">
        <DetailsRow title={fees("title")}>
          <PlatformFeeSettingsForm
            customerServiceFeeRateBps={feeDefaults.customerServiceFeeRateBps}
            platformCommissionRateBps={feeDefaults.platformCommissionRateBps}
          />
        </DetailsRow>
      </DetailsGroup>
    </Page>
  )
}

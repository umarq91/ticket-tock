import type {
  Metadata,
} from "next"
import {
  BadgeCheck,
} from "lucide-react"
import {
  redirect,
} from "next/navigation"
import {
  getFormatter,
  getTranslations,
} from "next-intl/server"

import {
  EarlyPayoutReviewControls,
} from "@/components/admin/EarlyPayoutReviewControls"
import {
  requireCurrentUser,
} from "@/lib/auth/requireCurrentUser"
import {
  dbConnect,
} from "@/lib/dbConnect"
import { Facts, QueueItem, QueueTitle } from "@/components/admin/Queue"
import { LocalDateTime } from "@/components/date/LocalDateTime"
import { ShowMore } from "@/components/motion"
import { DetailsGroup, DetailsRow, EmptyState, Page, PageHeader } from "@/components/ui/Page"
import EarlyPayoutRequest from "@/models/EarlyPayoutRequest"
import User from "@/models/User"

export const dynamic =
  "force-dynamic"

export async function generateMetadata(): Promise<Metadata> {
  const t =
    await getTranslations(
      "AdminEarlyPayoutsPage",
    )

  return {
    title:
      t("metadata.title"),
    description:
      t(
        "metadata.description",
      ),
    robots: {
      index:
        false,
      follow:
        false,
    },
  }
}

const ZERO_DECIMAL_CURRENCIES =
  new Set([
    "CLP",
    "JPY",
    "KRW",
  ])

export default async function AdminEarlyPayoutsPage() {
  const [
    currentUser,
    t,
    format,
  ] = await Promise.all([
    requireCurrentUser(),
    getTranslations(
      "AdminEarlyPayoutsPage",
    ),
    getFormatter(),
  ])

  const queue = await getTranslations("UiAdmin.queue")
  const back = await getTranslations("DashboardBack")

  if (
    currentUser.role !==
    "admin"
  ) {
    redirect(
      "/unauthorised",
    )
  }

  await dbConnect()

  const requests =
    await EarlyPayoutRequest.find()
      .sort({
        requestedAt:
          -1,
      })
      .limit(100)
      .lean()

  const promoterIds = [
    ...new Set(
      requests.map(
        (request) =>
          request.promoterId.toString(),
      ),
    ),
  ]

  const promoters =
    promoterIds.length > 0
      ? await User.find({
          _id: {
            $in:
              promoterIds,
          },
        })
          .select(
            "name email",
          )
          .lean()
      : []

  const promoterMap =
    new Map(
      promoters.map(
        (promoter) => [
          promoter._id.toString(),
          promoter,
        ],
      ),
    )

  const pendingCount =
    requests.filter(
      (request) =>
        request.status ===
          "requested" ||
        request.status ===
          "processing",
    ).length

  function formatMoney(
    amount: number,
    currency: string,
  ) {
    const majorUnits =
      ZERO_DECIMAL_CURRENCIES.has(
        currency.toUpperCase(),
      )
        ? amount
        : amount / 100

    return format.number(
      majorUnits,
      {
        style:
          "currency",
        currencyDisplay:
          "code",
        currency,
        maximumFractionDigits:
          currency === "CLP"
            ? 0
            : 2,
      },
    )
  }

  // Failed transfers stay in view; only requests that ended normally collapse.
  const isOpen = (request: (typeof requests)[number]) =>
    ["requested", "processing", "failed"].includes(request.status)
  const open = requests.filter(isOpen)
  const finished = requests.filter((request) => !isOpen(request))

  function renderRequest(request: (typeof requests)[number]) {
    const promoter = promoterMap.get(request.promoterId.toString())
    const money = (amount: number) => (
      <span className="tt-mono tabular-nums">{formatMoney(amount, request.currency)}</span>
    )
    const tone = request.status === "transferred"
      ? "lime"
      : ["failed", "rejected", "cancelled"].includes(request.status) ? "danger" : "warning"

    return (
      <QueueItem
        key={request._id.toString()}
        defaultOpen={pendingCount === 1 && ["requested", "processing"].includes(request.status)}
        chips={
          <span className="tt-chip" data-tone={tone}>
            <span aria-hidden className="tt-dot" />
            {t.has(`statuses.${request.status}`) ? t(`statuses.${request.status}`) : request.status}
          </span>
        }
        title={promoter?.name ?? t("unknownPromoter")}
        details={<>
          {promoter?.email ?? t("emailUnavailable")} · <LocalDateTime value={request.requestedAt} />
          {request.failureReason && <span role="status" className="block text-danger">{request.failureReason}</span>}
        </>}
        amountLabel={t("requestedAmount")}
        amount={formatMoney(request.requestedAmount, request.currency)}
      >
        <Facts items={[
          { label: t("pendingAmount"), value: money(request.pendingAmount) },
          { label: t("recoveryOffset"), value: money(request.recoveryOffset) },
          typeof request.approvedTransferAmount === "number" &&
            { label: t("approvedAmount"), value: money(request.approvedTransferAmount) },
        ]} />

        {request.reviewNote && (
          <p className="border-l-2 border-line pl-3 text-sm leading-6 text-white/85">
            {request.reviewNote}
          </p>
        )}

        <EarlyPayoutReviewControls
          requestId={request._id.toString()}
          status={request.status}
        />
      </QueueItem>
    )
  }

  return (
    <Page>
      <PageHeader
        back={{ href: "/dashboard", label: back("label") }}
        title={<QueueTitle count={pendingCount}>{t("title")}</QueueTitle>}
      />

      {open.length === 0 ? (
        <EmptyState icon={BadgeCheck} title={queue("nothingWaiting")} description={t("empty.description")} />
      ) : (
        <ShowMore limit={6} className="space-y-4">
          {open.map(renderRequest)}
        </ShowMore>
      )}

      {finished.length > 0 && (
        <DetailsGroup className="mt-10">
          <DetailsRow title={queue("finished")} meta={finished.length}>
            <div className="space-y-4">{finished.map(renderRequest)}</div>
          </DetailsRow>
        </DetailsGroup>
      )}
    </Page>
  )
}

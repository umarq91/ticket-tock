// lib/notifications/subjects/resaleListing.ts
//
// Pure: who should know what about a resale listing, read only from the
// listing as it is now. Tested in scripts/test-notifications.mjs.
import type { DesiredNotification } from "@/lib/notifications/plan"
import type { IExternalResaleListing } from "@/models/ExternalResaleListing"

const HOUR = 60 * 60 * 1000

export type ResaleListingFacts =
  Pick<IExternalResaleListing, "status" | "event" | "createdAt"> & {
    _id: { toString(): string }
    sellerId: { toString(): string }
    verification: Pick<
      NonNullable<IExternalResaleListing["verification"]>,
      "status" | "submittedAt" | "reviewedAt" | "reason"
    > | null
    removal?: { reason: string, removedAt: Date } | null
  }

export function resaleListingNotifications(
  listing: ResaleListingFacts,
  timeZone: string,
  now: Date,
): DesiredNotification[] {
  const seller = listing.sellerId.toString()
  const { verification, removal, status } = listing
  const href = "/resale/sell#my-listings"
  const params = { event: listing.event.name, timeZone, startsAt: listing.event.startsAt.toISOString() }
  const list: DesiredNotification[] = []

  // Sales close an hour before the start: after that there is nothing to review.
  const salesClose = new Date(listing.event.startsAt.getTime() - HOUR)
  if (status === "pending_review" && verification && salesClose > now) {
    list.push({
      to: "admins", name: "admin:review", type: "adminListingReview",
      href: "/dashboard/admin/resale-verification",
      at: verification.submittedAt ?? listing.createdAt,
      action: true, dueAt: salesClose, params,
    })
  }

  if (status === "rejected" && verification?.status === "rejected") {
    list.push({
      to: seller, name: "seller:review", type: "sellerListingRejected", href,
      at: verification.reviewedAt, params: { ...params, note: verification.reason },
    })
  } else if (verification?.status === "approved" && verification.reviewedAt) {
    list.push({
      to: seller, name: "seller:review", type: "sellerListingApproved", href,
      at: verification.reviewedAt, params,
    })
  }

  if (status === "removed" && removal) {
    list.push({
      to: seller, name: "seller:removed", type: "sellerListingRemoved", href,
      at: removal.removedAt, params: { ...params, note: removal.reason },
    })
  }

  return list
}

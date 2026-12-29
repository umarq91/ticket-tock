// Admin take-down of an unsold listing from another platform.
//
// - On sale: removed straight away.
// - Being bought (reserved): removed only when the checkout belongs to an
//   order with a verified event end. If that buyer still pays, fulfilment
//   finds no reservation and refunds them. Older orders mark the listing
//   sold without that check, so theirs is refused.
// - Sold: never. That needs a refund or claim decision, not a take-down.
//
// Pure (no database): tested in scripts/test-resale-unpublish.mjs.

import type { IExternalResaleListing } from "@/models/ExternalResaleListing"

type ListingState = Pick<IExternalResaleListing, "status" | "reservedOrderId">

export function takedownBlockedReason(
  listing: ListingState,
  // The order holding the reservation, if there is one.
  order: { eventEndsAt?: Date | null } | null,
) {
  if (listing.status === "active") return null
  if (listing.status === "sold") return "listing_already_sold"
  if (listing.status !== "reserved") return "listing_not_on_sale"
  return listing.reservedOrderId && order?.eventEndsAt
    ? null
    : "checkout_in_progress"
}

// Matches only the exact state that was checked, so a sale, withdrawal or
// new checkout at the same moment is never overwritten.
export function takedownFilter(listingId: unknown, listing: ListingState) {
  return {
    _id: listingId,
    status: listing.status,
    reservedOrderId: listing.reservedOrderId ?? null,
  }
}

export function takedownChanges(adminId: unknown, reason: string, now: Date) {
  return {
    status: "removed" as const,
    reservedOrderId: null,
    removal: { reason, removedAt: now, removedBy: adminId },
  }
}

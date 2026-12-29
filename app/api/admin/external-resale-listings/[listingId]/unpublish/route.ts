// POST { reason }: an admin takes an unsold listing off the marketplace.
// The seller sees the reason. Works with the Market switched off, like a
// seller's own withdrawal.

import { Types } from "mongoose"
import { z } from "zod"

import {
  takedownBlockedReason,
  takedownChanges,
  takedownFilter,
} from "@/lib/commerce/externalListingRemoval"
import { getExternalResaleReviewAdmin } from "@/lib/commerce/externalResaleReviewAdmin"
import { syncNotifications } from "@/lib/notifications/sync"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import ExternalResaleOrder from "@/models/ExternalResaleOrder"

const schema = z.object({ reason: z.string().trim().min(3).max(1000) })

function fail(error: string, status: number) {
  return Response.json({ ok: false, error }, { status })
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ listingId: string }> },
) {
  const adminId = await getExternalResaleReviewAdmin(request)
  if (!adminId) return fail("access_denied", 403)

  const { listingId } = await params
  if (!Types.ObjectId.isValid(listingId)) return fail("invalid_listing_id", 400)

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return fail("reason_required", 422)

  const listing = await ExternalResaleListing.findById(listingId)
    .select("status reservedOrderId").lean()
  if (!listing) return fail("listing_not_found", 404)

  const order = listing.reservedOrderId
    ? await ExternalResaleOrder.findById(listing.reservedOrderId)
      .select("eventEndsAt").lean()
    : null
  const blocked = takedownBlockedReason(listing, order)
  if (blocked) return fail(blocked, 409)

  const removed = await ExternalResaleListing.findOneAndUpdate(
    takedownFilter(listing._id, listing),
    { $set: takedownChanges(adminId, parsed.data.reason, new Date()) },
  ).select("_id").lean()

  if (removed) await syncNotifications("resale_listing", listingId)
  return removed
    ? Response.json({ ok: true, status: "removed" })
    : fail("listing_changed", 409)
}

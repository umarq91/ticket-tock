import mongoose, { Types } from "mongoose"
import { z } from "zod"
import { formatInTimeZone, fromZonedTime } from "date-fns-tz"

import { getExternalResaleReviewAdmin } from "@/lib/commerce/externalResaleReviewAdmin"
import { EXTERNAL_RESALE_ENABLED } from "@/lib/features"
import { parseReviewEvidence } from "@/lib/commerce/externalResaleVerification"
import { isOtherAppOnSaleWindow } from "@/lib/commerce/otherAppCutoffs"
import { listingTimeZone } from "@/lib/commerce/resaleMarkets"
import { sellerCanBePaidIn } from "@/lib/commerce/resaleSellerConnect"
import { ensurePriceDropScheduleIndexes } from "@/lib/pricing/ensurePriceDropScheduleIndexes"
import { planResalePriceDrop } from "@/lib/pricing/planResalePriceDrop"
import { newResalePriceDropSchedule } from "@/lib/pricing/resalePriceDrops"
import { syncNotifications } from "@/lib/notifications/sync"
import ExternalResaleListing from "@/models/ExternalResaleListing"
import User from "@/models/User"

const schema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("approve"),
    checkedEvidence: z.literal(true),
    reviewedStartsAt: z.iso.datetime(),
    endsAtLocal: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  }),
  z.object({
    decision: z.literal("reject"),
    reason: z.string().trim().min(3).max(1000),
  }),
])

function fail(error: string, status: number) {
  return Response.json({ ok: false, error }, { status })
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ listingId: string }> },
) {
  if (!EXTERNAL_RESALE_ENABLED) return fail("resale_unavailable", 404)
  const adminId = await getExternalResaleReviewAdmin(request)
  if (!adminId) return fail("access_denied", 403)

  const { listingId } = await params
  if (!Types.ObjectId.isValid(listingId)) return fail("invalid_listing_id", 400)

  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return fail("invalid_review", 422)
  const input = parsed.data

  const pendingFilter = {
    _id: listingId,
    status: "pending_review" as const,
    "verification.status": "pending" as const,
  }
  if (input.decision === "reject") {
    const changed = await ExternalResaleListing.findOneAndUpdate(pendingFilter, {
      $set: {
        status: "rejected",
        "verification.status": "rejected",
        "verification.reason": input.reason,
        "verification.reviewedAt": new Date(),
        "verification.reviewedBy": adminId,
      },
    })
    if (changed) await syncNotifications("resale_listing", listingId)
    return changed
      ? Response.json({ ok: true, status: "rejected" })
      : fail("listing_already_reviewed_or_withdrawn", 409)
  }

  const pending = await ExternalResaleListing.findOne(pendingFilter)
    .select("+verificationEvidence").lean()
  if (!pending) return fail("listing_already_reviewed_or_withdrawn", 409)
  if (pending.event.startsAt.toISOString() !== input.reviewedStartsAt) {
    return fail("event_date_changed_refresh_and_review", 409)
  }
  if (pending.platform !== "ticketmaster" || pending.deliveryMethod !== "platform_transfer" ||
      pending.verification?.transferEligible !== true ||
      pending.verification?.sellerOwnsTicket !== true ||
      !pending.verificationEvidence ||
      !parseReviewEvidence(pending.verificationEvidence.ticketScreenshot) ||
      !parseReviewEvidence(pending.verificationEvidence.purchaseEvidence)) {
    return fail("invalid_evidence_or_ticket_type", 422)
  }
  // Admin must explicitly verify the seller's event and a conservative event
  // end time at the venue, rather than calculate protection from the start.
  const timeZone = listingTimeZone(pending.event)
  const endsAt = fromZonedTime(input.endsAtLocal, timeZone)
  const duration = endsAt.getTime() - pending.event.startsAt.getTime()
  if (!Number.isFinite(duration) || duration <= 0 ||
      duration > 7 * 24 * 60 * 60 * 1000 ||
      formatInTimeZone(endsAt, timeZone, "yyyy-MM-dd'T'HH:mm") !== input.endsAtLocal) {
    return fail("invalid_event_end", 422)
  }
  const now = new Date()
  if (!isOtherAppOnSaleWindow(pending.deliveryMethod, pending.event.startsAt, now)) {
    return fail("event_too_soon", 422)
  }

  const seller = await User.findById(pending.sellerId)
    .select("accountStatus emailVerified").lean()
  if (seller?.accountStatus !== "active" || !seller.emailVerified ||
      !(await sellerCanBePaidIn(pending.sellerId.toString(), pending.currency))) {
    return fail("seller_onboarding_incomplete", 409)
  }

  const pricingPlan = planResalePriceDrop({
    kind: "other_app",
    deliveryMethod: pending.deliveryMethod,
    pricingStrategy: pending.verification?.pricingStrategy ?? "fixed_price",
    originalPrice: pending.listingPrice,
    minimumPrice: pending.minimumPrice ?? pending.listingPrice,
    eventStartsAt: pending.event.startsAt,
    now,
  })
  if (!pricingPlan.ok) return fail(pricingPlan.error, 422)
  if (pricingPlan.schedule) await ensurePriceDropScheduleIndexes()

  const schedule = newResalePriceDropSchedule({
    kind: "other_app",
    plan: pricingPlan,
    listingId: pending._id,
    sellerId: pending.sellerId,
  })

  const approvalFilter = {
    ...pendingFilter,
    "event.startsAt": pending.event.startsAt,
    listingPrice: pending.listingPrice,
  }
  const changes = {
    status: "active",
    "event.endsAt": endsAt,
    "verification.status": "approved",
    "verification.reason": null,
    "verification.reviewedAt": now,
    "verification.reviewedBy": adminId,
    // The admin just confirmed the seller's event date using the evidence.
    "dateCheck.status": "cleared",
    "dateCheck.checkedAt": now,
    "dateCheck.checkedBy": adminId,
    pricingScheduleId: schedule?._id ?? null,
  }
  // Only the first reviewer (or seller cancellation) can transition a pending
  // listing. When there is a price schedule, publish both records atomically.
  if (!schedule) {
    const changed = await ExternalResaleListing.findOneAndUpdate(approvalFilter, { $set: changes })
    if (changed) await syncNotifications("resale_listing", listingId)
    return changed ? Response.json({ ok: true, status: "active" }) :
      fail("listing_already_reviewed_or_withdrawn", 409)
  }

  const session = await mongoose.startSession()
  try {
    const published = await session.withTransaction(async () => {
      const changed = await ExternalResaleListing.findOneAndUpdate(
        approvalFilter, { $set: changes }, { session },
      )
      if (!changed) return false
      await schedule.save({ session })
      return true
    })
    if (published) await syncNotifications("resale_listing", listingId)
    return published ? Response.json({ ok: true, status: "active" }) :
      fail("listing_already_reviewed_or_withdrawn", 409)
  } finally {
    await session.endSession()
  }
}

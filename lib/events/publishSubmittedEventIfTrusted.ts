// lib/events/publishSubmittedEventIfTrusted.ts

import {
  Types,
} from "mongoose"

import {
  publishPendingEvent,
} from "@/lib/events/publishPendingEvent"
import User from "@/models/User"

/**
 * Called right after an event has been submitted (status "pending_review").
 *
 * When the submitter is an active admin, or an active promoter whose promoter
 * account is approved, the event is published immediately: approving the
 * promoter once replaces reviewing every event. The submitter's role is read
 * from the database, not the session, so a revoked approval takes effect
 * straight away.
 *
 * Anyone else, or any publishing failure, leaves the event in
 * "pending_review" so it still shows in the admin review queue.
 *
 * Returns the event's resulting status.
 */
export async function publishSubmittedEventIfTrusted({
  eventId,
  submittedBy,
  trustedAs,
}: {
  eventId: Types.ObjectId | string
  submittedBy: string
  // A team member submitting for a promoter (Cantina item 6) is trusted
  // as that promoter: pass the promoter's id here.
  trustedAs?: string
}): Promise<"published" | "pending_review"> {
  const submitter =
    await User.findById(
      trustedAs ??
      submittedBy,
    )
      .select(
        "role accountStatus promoterStatus",
      )
      .lean()

  const trusted =
    submitter?.accountStatus === "active" &&
    (
      submitter.role === "admin" ||
      (
        submitter.role === "promoter" &&
        submitter.promoterStatus === "approved"
      )
    )

  if (!trusted) {
    return "pending_review"
  }

  try {
    await publishPendingEvent({
      eventId,
      publishedBy: submittedBy,
    })

    return "published"
  } catch (error) {
    console.error(
      "Automatic event publishing failed; event left for admin review:",
      error,
    )

    return "pending_review"
  }
}

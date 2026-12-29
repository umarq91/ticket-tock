import "server-only"
import ExternalResaleListing, {
  EXTERNAL_LISTING_CLAIMING_STATUSES,
  EXTERNAL_REVIEW_FINGERPRINT_INDEX,
} from "@/models/ExternalResaleListing"

let ensured: Promise<unknown> | null = null

// Do not permit pending writes unless DB-level duplicate protection exists.
export function ensureExternalResaleReviewIndex() {
  ensured ??= ExternalResaleListing.collection.createIndex(
    { ticketFingerprint: 1 },
    {
      name: EXTERNAL_REVIEW_FINGERPRINT_INDEX,
      unique: true,
      partialFilterExpression: { status: { $in: EXTERNAL_LISTING_CLAIMING_STATUSES } },
    },
  ).catch((error) => {
    ensured = null
    throw error
  })
  return ensured
}

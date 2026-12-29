// Resale-only marketplace visibility. No Ticketmaster API involvement:
// "approved" means a human reviewed submitted evidence, not issuer verification.
import { OPEN_RESALE_MARKETS } from "@/lib/commerce/resaleRules"
import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"

export function approvedExternalListingFilter() {
  return PRIMARY_TICKETING_ENABLED
    ? {}
    : {
        platform: "ticketmaster" as const,
        deliveryMethod: "platform_transfer" as const,
        "verification.status": "approved" as const,
        "event.endsAt": { $type: "date" as const },
        // Only countries that are open now.
        "event.countryCode": { $in: Object.keys(OPEN_RESALE_MARKETS) },
      }
}

export const MAX_EVIDENCE_BYTES = 1024 * 1024
export const MAX_EVIDENCE_DATA_URL_LENGTH =
  Math.ceil(MAX_EVIDENCE_BYTES / 3) * 4 + 32

// Reject SVG, arbitrary file types, malformed base64 and spoofed MIME types.
export function parseReviewEvidence(value: string) {
  if (value.length > MAX_EVIDENCE_DATA_URL_LENGTH) return null
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(value)
  if (!match || match[2].length % 4 !== 0) return null
  const [, mime, base64] = match
  const bytes = Buffer.from(base64, "base64")
  if (bytes.length === 0 || bytes.length > MAX_EVIDENCE_BYTES ||
      bytes.toString("base64") !== base64) return null

  const valid = mime === "image/jpeg"
    ? bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff &&
      bytes[bytes.length - 2] === 0xff && bytes[bytes.length - 1] === 0xd9
    : mime === "image/png"
      ? bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
      : bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" &&
        bytes.toString("ascii", 8, 12) === "WEBP"
  return valid ? { mime, bytes } : null
}

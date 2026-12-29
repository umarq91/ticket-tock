// New Ticketmaster-only orders snapshot a manually reviewed event end.
// Historical orders keep their prior start + five-day policy.
export const MVP_PROTECTION_HOURS = 72
const HOUR = 60 * 60 * 1000

export function externalPayoutEligibleAt(eventStartsAt: Date, verifiedEventEndsAt?: Date | null) {
  if (verifiedEventEndsAt) {
    if (!Number.isFinite(verifiedEventEndsAt.getTime()) || verifiedEventEndsAt <= eventStartsAt) {
      throw new Error("invalid_verified_event_end")
    }
    return new Date(verifiedEventEndsAt.getTime() + MVP_PROTECTION_HOURS * HOUR)
  }
  return new Date(eventStartsAt.getTime() + 5 * 24 * HOUR)
}

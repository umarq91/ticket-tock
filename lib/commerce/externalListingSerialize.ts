import { listingTimeZone } from "@/lib/commerce/resaleMarkets"
import type { ResalePricingSummary } from "@/lib/pricing/resalePriceDrops"
import type { IExternalResaleListing } from "@/models/ExternalResaleListing"

export function serializeListing(
  listing: IExternalResaleListing & {
    _id: {
      toString(): string
    }
  },
  viewerId: string | null,
  pricing:
    | ResalePricingSummary
    | undefined = undefined,
) {
  const ownListing =
    viewerId !== null &&
    listing.sellerId.toString() ===
      viewerId

  return {
    id:
      listing._id.toString(),
    platform:
      listing.platform,
    platformName:
      listing.platformName,
    deliveryMethod:
      listing.deliveryMethod,
    event: {
      category: listing.event.category ?? "other",
      name:
        listing.event.name,
      venueName:
        listing.event.venueName,
      city:
        listing.event.city,
      countryCode:
        listing.event.countryCode,
      startsAt:
        listing.event.startsAt
          .toISOString(),
      timeZone: listingTimeZone(listing.event),
    },
    ticketLabel:
      listing.ticketLabel,
    currency:
      listing.currency,
    listingPrice:
      listing.listingPrice,
    buyerFee:
      listing.buyerFee,
    buyerTotal:
      listing.listingPrice +
      listing.buyerFee,
    status:
      listing.status,
    // Shown to buyers as "Price dropping".
    priceDropping:
      pricing?.nextDropAt != null,
    isOwnListing:
      viewerId !== null &&
      listing.sellerId.toString() ===
        viewerId,

    // Seller-only details.
    ...(viewerId !== null &&
    listing.sellerId.toString() ===
      viewerId
      ? {
        acquisitionPrice:
          listing.acquisitionPrice,
        sellerFee:
          listing.sellerFee,
        sellerProceeds:
          listing.sellerProceeds,
        originalListingPrice:
          listing.originalListingPrice ??
          listing.listingPrice,
        minimumPrice:
          listing.minimumPrice ??
          null,
        // flagged: the start time differs from the event we know by more
        // than 1 hour, so the payout waits until TicketTock checks.
        dateCheck:
          listing.dateCheck
            ? {
              status:
                listing.dateCheck.status,
              referenceStartsAt:
                listing.dateCheck.referenceStartsAt
                  ?.toISOString() ??
                null,
            }
            : null,
        verification: listing.verification ? {
          status: listing.verification.status,
          reason: listing.verification.reason,
        } : null,
        // The promoters' strategy the seller chose, and the next drop.
        pricing:
          ownListing && pricing
            ? pricing
            : null,
      }
      : {}),
  }
}


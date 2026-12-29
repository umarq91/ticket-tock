// lib/events/createLocationSnapshot.ts

import "server-only"

import type {
  IVenue,
} from "@/models/Venue"
import type {
  LocationSnapshot,
} from "@/types/location"

export function createLocationSnapshot(
  venue: IVenue,
): LocationSnapshot {
  return {
    venueName:
      venue.name,

    addressLine1:
      venue.addressLine1,

    addressLine2:
      venue.addressLine2,

    city:
      venue.city,

    region:
      venue.region,

    postalCode:
      venue.postalCode,

    country:
      venue.country,

    countryCode:
      venue.countryCode,

    timezone:
      venue.timezone,

    mapboxId:
      venue.mapboxId,

    geo: {
      type: "Point",

      coordinates: [
        venue.geo
          .coordinates[0],

        venue.geo
          .coordinates[1],
      ],
    },
  }
}
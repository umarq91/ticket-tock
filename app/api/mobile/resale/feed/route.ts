// api/mobile/resale/feed
// TockTrade in one list for the app: TicketTock tickets resold by fans and
// tickets from other apps, soonest event first. Public: no sign-in needed.
//
// GET ?q=&filter=all|week|under500&eventId=&limit=&locale=&includeOwn=1
// When the request is signed in (app Bearer token or website session), the
// viewer's own listings of both kinds are left out, unless includeOwn=1:
// then they stay in, marked isOwnListing: true, so the app can say "This is
// your listing" instead of offering Buy. (Older apps don't send includeOwn
// and have no such label, so they keep the old behaviour.) A missing or
// invalid sign-in just gets everything.
// -> { success: true, data: { items: (TockTradeFeedItem & { isOwnListing?: boolean })[] } }
// See lib/commerce/tockTradeFeed.ts for which tickets are included.

import { localeSchema } from "@/lib/validation/locale"
import {
  z,
} from "zod"

import {
  TOCKTRADE_FEED_MAX_LIMIT,
  TOCKTRADE_FILTERS,
  getTockTradeFeed,
  toTockTradeFeedItem,
} from "@/lib/commerce/tockTradeFeed"
import {
  requireAppOrWebUser,
} from "@/lib/mobile-auth/requireAppOrWebUser"
import {
  mobileCorsHeaders,
  mobileOptionsResponse,
} from "@/lib/mobile-auth/cors"

export const runtime =
  "nodejs"

const querySchema =
  z.object({
    q:
      z.string()
        .trim()
        .max(100)
        .default(""),

    filter:
      z.preprocess(
        // The name older versions of the app send.
        (value) =>
          value === "under30000"
            ? "under500"
            : value,
        z.enum(
          TOCKTRADE_FILTERS,
        ),
      )
        .default("all"),

    eventId:
      z.string()
        .trim()
        .regex(/^[a-f0-9]{24}$/i)
        .optional(),

    limit:
      z.coerce
        .number()
        .int()
        .min(1)
        .max(TOCKTRADE_FEED_MAX_LIMIT)
        .default(50),

    locale:
      localeSchema
        .default("es-MX"),

    includeOwn:
      z.enum(["1"])
        .optional(),
  })

function jsonResponse(
  body: unknown,
  status = 200,
) {
  return Response.json(
    body,
    {
      status,
      headers: {
        ...mobileCorsHeaders,
        // Tickets sell and get reserved all the time.
        "Cache-Control":
          "no-store",
      },
    },
  )
}

export function OPTIONS() {
  return mobileOptionsResponse()
}

export async function GET(
  request: Request,
) {
  const url =
    new URL(request.url)

  // Empty values count as "not given".
  const param = (name: string) =>
    url.searchParams.get(name)?.trim() ||
    undefined

  const validation =
    querySchema.safeParse({
      q: param("q"),
      filter: param("filter"),
      eventId: param("eventId"),
      limit: param("limit"),
      locale: param("locale"),
      includeOwn: param("includeOwn"),
    })

  if (!validation.success) {
    return jsonResponse(
      {
        success: false,
        error:
          "validation_failed",
      },
      422,
    )
  }

  const {
    q,
    filter,
    eventId,
    limit,
    locale,
    includeOwn,
  } = validation.data

  try {
    const viewer =
      await requireAppOrWebUser(
        request,
      ).catch(
        () => null,
      )

    const entries =
      await getTockTradeFeed({
        excludeSellerId:
          includeOwn
            ? null
            : viewer?.id ?? null,
        locale,
        q,
        filter,
        eventId:
          eventId ?? null,
        limit,
        unknownEvent:
          locale === "en"
            ? "Event"
            : "Evento",
        unknownTier:
          locale === "en"
            ? "General admission"
            : "Entrada general",
      })

    return jsonResponse({
      success: true,
      data: {
        items:
          entries.map(
            (entry) => ({
              ...toTockTradeFeedItem(
                entry,
              ),
              ...(includeOwn &&
              viewer
                ? {
                  isOwnListing:
                    entry.sellerId ===
                    viewer.id,
                }
                : {}),
            }),
          ),
      },
    })
  } catch (error) {
    console.error(
      "TockTrade feed failed:",
      error,
    )

    return jsonResponse(
      {
        success: false,
        error:
          "feed_unavailable",
      },
      500,
    )
  }
}

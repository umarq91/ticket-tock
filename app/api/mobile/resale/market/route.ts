import { z } from "zod"
import { getMarketInventory, TOCKTRADE_FILTERS, toTockTradeFeedItem } from "@/lib/commerce/tockTradeFeed"
import { boardPage, parseBoardFilters } from "@/lib/commerce/boardFilters"
import { parseMarketDate } from "@/lib/commerce/marketDate"
import { resaleEventPath } from "@/lib/commerce/resaleEvent"
import { EXTERNAL_RESALE_ENABLED } from "@/lib/features"
import { requireAppOrWebUser } from "@/lib/mobile-auth/requireAppOrWebUser"
import { mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { apiFailure, apiResponse } from "@/lib/mobile/apiResponse"
import { localeSchema } from "@/lib/validation/locale"

export const OPTIONS = mobileOptionsResponse
const schema = z.object({
  q: z.string().trim().max(100).default(""), city: z.string().trim().max(100).default(""),
  day: z.string().refine(value => !value || Boolean(parseMarketDate(value))).default(""),
  locale: localeSchema.default("es-MX"), filter: z.enum(TOCKTRADE_FILTERS).default("all"),
})

export async function GET(request: Request) {
  if (!EXTERNAL_RESALE_ENABLED) return apiFailure("resale_unavailable", 404)
  const query = new URL(request.url).searchParams
  const parsed = schema.safeParse(Object.fromEntries(query))
  if (!parsed.success) return apiFailure("validation_failed", 422)
  const viewer = await requireAppOrWebUser(request)
  const inventory = await getMarketInventory(parsed.data)
  const { entries, ...pagination } = boardPage(inventory, parseBoardFilters(key => query.get(key) ?? ""))
  return apiResponse({ success: true, data: {
    ...pagination, items: entries.map(entry => ({
      ...toTockTradeFeedItem(entry), category: entry.category ?? "other",
      ticketPrice: entry.ticketPrice, serviceFee: entry.serviceFee,
      eventPath: entry.kind === "other_app" ? resaleEventPath(entry) : null,
      isOwnListing: entry.sellerId === viewer?.id,
    })),
  } })
}

import { publicEventOffers, toTockTradeFeedItem } from "@/lib/commerce/tockTradeFeed"
import { requireAppOrWebUser } from "@/lib/mobile-auth/requireAppOrWebUser"
import { mobileOptionsResponse } from "@/lib/mobile-auth/cors"
import { apiFailure, apiResponse } from "@/lib/mobile/apiResponse"

export const OPTIONS = mobileOptionsResponse

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const offers = await publicEventOffers(slug)
  if (!offers.length) return apiFailure("event_not_found", 404)
  const viewer = await requireAppOrWebUser(request)
  return apiResponse({ success: true, data: { slug, offers: offers.map(offer => ({
    ...toTockTradeFeedItem(offer), category: offer.category ?? "other",
    ticketPrice: offer.ticketPrice, serviceFee: offer.serviceFee,
    isOwnListing: offer.sellerId === viewer?.id,
  })) } })
}

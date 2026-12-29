// components/resale/TockTradeListingCard.tsx
//
// One ticket on the TockTrade page, of either kind, with its own buy flow:
// - TicketTock ticket: reserve and pay; the buyer gets a fresh QR.
// - From another app: buy with the TicketTock Guarantee.
// Server component; the buy buttons are the client parts.

import {
  CalendarDays,
  MapPin,
  ShieldCheck,
  TicketIcon,
} from "lucide-react"
import {
  getFormatter,
  getTranslations,
} from "next-intl/server"

import { LogoBadge } from "@/components/events/TockCountdownBadge"
import { OtherAppBuyButton } from "@/components/resale/OtherAppBuyButton"
import { ResalePurchaseButton } from "@/components/resale/ResalePurchaseButton"
import type { TockTradeFeedEntry } from "@/lib/commerce/tockTradeFeed"
import { PRIMARY_TICKETING_ENABLED } from "@/lib/features"
import { toMajorUnits } from "@/lib/pricing/currencyUnits"

export async function TockTradeListingCard({
  entry,
  userId,
}: {
  entry: TockTradeFeedEntry
  userId: string | null
}) {
  const [
    t,
    tOther,
    format,
    mvp,
  ] = await Promise.all([
    getTranslations("ResalePage"),
    getTranslations("OtherAppResale"),
    getFormatter(),
    getTranslations("ResaleMvp"),
  ])

  const money = (amount: number) =>
    format.number(
      toMajorUnits(amount, entry.currency),
      {
        style: "currency",
        currencyDisplay: "code",
        currency: entry.currency,
      },
    )

  const isOtherApp =
    entry.kind === "other_app"

  return (
    <article
      id={`t-${entry.id}`}
      className={`flex scroll-mt-24 flex-col overflow-hidden rounded-3xl border bg-[#111316] transition hover:-translate-y-1 ${
        isOtherApp
          ? "border-[#b46bff]/35 hover:border-[#b46bff]/70 hover:shadow-[0_0_40px_rgba(180,107,255,0.18)]"
          : "border-white/10 hover:border-[#45dfff]/50 hover:shadow-[0_0_40px_rgba(69,223,255,0.15)]"
      }`}
    >
      {entry.coverPath ? (
        <img
          src={entry.coverPath}
          alt={entry.eventName}
          loading="lazy"
          className="aspect-[16/9] w-full object-cover"
        />
      ) : (
        <div
          aria-hidden="true"
          className="flex aspect-[16/9] items-center justify-center bg-gradient-to-br from-[#b46bff]/30 via-[#111316] to-[#45dfff]/15"
        >
          <TicketIcon className="h-10 w-10 text-white/60" />
        </div>
      )}

      <div className="flex flex-1 flex-col p-5">
        <div className="flex flex-wrap gap-2">
          {isOtherApp ? (
            <>
              {entry.platformName && (
                <span className="rounded-full bg-[#b46bff] px-3 py-1 text-xs font-black text-black">
                  {tOther("market.from", {
                    platform: entry.platformName,
                  })}
                </span>
              )}
              <span className="inline-flex items-center gap-1 rounded-full border border-[#45dfff]/50 px-3 py-1 text-xs font-bold text-[#45dfff]">
                <ShieldCheck className="h-3.5 w-3.5" />
                {PRIMARY_TICKETING_ENABLED ? tOther("market.guaranteed") : mvp("reviewed")}
              </span>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#c7ff1a] px-3 py-1 text-xs font-black text-black ring-1 ring-[#45dfff]/60">
              <TicketIcon className="h-3.5 w-3.5" />
              {t("feed.badgeTicketTock")}
            </span>
          )}
          {entry.priceDropping && (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#FFB547]/50 px-3 py-1 text-xs font-bold text-[#FFB547]">
              <LogoBadge size={16} />
              {t("feed.priceDropping")}
            </span>
          )}
        </div>

        <p className="mt-4 break-words text-xs font-black uppercase tracking-[0.12em] text-[#45dfff]">
          {entry.ticketLabel}
        </p>

        <h3 className="mt-1 break-words text-xl font-black text-white">
          {entry.eventName}
        </h3>

        <div className="mt-3 space-y-1.5 text-sm text-white/80">
          <p className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0 text-[#45dfff]" />
            {format.dateTime(
              new Date(entry.startsAt),
              {
                dateStyle: "medium",
                timeStyle: "short",
                timeZone: entry.timeZone,
              },
            )}
          </p>
          <p className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-[#ff65d8]" />
            <span className="min-w-0 break-words">
              {[entry.venueName, entry.city]
                .filter(Boolean)
                .join(", ")}
            </span>
          </p>
        </div>

        {isOtherApp && entry.deliveryMethod && (
          <p className="mt-3 text-sm text-white/75">
            {tOther(
              `market.delivery.${entry.deliveryMethod}`,
            )}
          </p>
        )}

        <div className="mt-auto pt-5">
          <div className="mb-4 border-t border-white/10 pt-4">
            {!isOtherApp && (
              <>
                <div className="flex items-center justify-between gap-4 text-sm">
                  <span className="text-white/78">
                    {t("ticketPrice")}
                  </span>
                  <span className="font-bold text-white">
                    {money(entry.ticketPrice)}
                  </span>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-4 text-xs">
                  <span className="text-white/70">
                    {t("serviceFee")}
                  </span>
                  <span className="font-semibold text-white/82">
                    {money(entry.serviceFee)}
                  </span>
                </div>
              </>
            )}

            <div
              className={`flex items-baseline justify-between gap-3 ${
                isOtherApp ? "" : "mt-3 border-t border-white/5 pt-3"
              }`}
            >
              <span className="font-bold text-white">
                {t("total")}
              </span>
              <span className="text-2xl font-black text-[#c7ff1a]">
                {money(entry.buyerTotal)}
              </span>
            </div>
          </div>

          {isOtherApp ? (
            <OtherAppBuyButton
              listingId={entry.id}
              signedIn={userId !== null}
              ownListing={
                userId !== null &&
                entry.sellerId === userId
              }
              startsAt={entry.startsAt}
              timeZone={entry.timeZone}
            />
          ) : (
            <>
              <ResalePurchaseButton
                listingId={entry.id}
                currentUserId={userId}
                sellerId={entry.sellerId}
              />
              <p className="mt-4 text-center text-[11px] leading-5 text-white/70">
                {t("replacementNotice")}
              </p>
            </>
          )}
        </div>
      </div>
    </article>
  )
}

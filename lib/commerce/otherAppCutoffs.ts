// lib/commerce/otherAppCutoffs.ts
//
// When tickets from other apps stop selling on TockTrade, per delivery
// method:
// - bearer_qr: the buyer gets the QR straight after paying, so it can sell
//   right up to the event start.
// - platform_transfer: the seller still has to transfer it on the other
//   platform, so sales close 1 hour before the start. The seller must send
//   it within 24 hours of payment, and at the latest 30 minutes before the
//   start (so a sale just before the cut-off doesn't refund itself).
//
// Price drops on these listings end at the same cut-off
// (lib/pricing/planResalePriceDrop.ts).
//
// Pure (no database): shared by the website, the app API and the tests.

export type OtherAppDeliveryMethod =
  | "platform_transfer"
  | "bearer_qr"

const MINUTE =
  60 * 1000

const HOUR =
  60 * MINUTE

export const OTHER_APP_SALES_CUTOFF_MS: Record<
  OtherAppDeliveryMethod,
  number
> = {
  bearer_qr: 0,
  platform_transfer: HOUR,
}

// Transfers: the latest a seller can send, before the start.
export const TRANSFER_SEND_BY_BEFORE_START_MS =
  30 * MINUTE

// Seller must send a transfer within this time of payment.
export const TRANSFER_DEADLINE_AFTER_PAYMENT_MS =
  24 * HOUR

// When this listing stops selling.
export function otherAppSalesEndAt(
  deliveryMethod: OtherAppDeliveryMethod,
  eventStartsAt: Date,
) {
  return new Date(
    eventStartsAt.getTime() -
      OTHER_APP_SALES_CUTOFF_MS[
        deliveryMethod
      ],
  )
}

export function isOtherAppOnSaleWindow(
  deliveryMethod: OtherAppDeliveryMethod,
  eventStartsAt: Date,
  now: Date,
) {
  return (
    otherAppSalesEndAt(
      deliveryMethod,
      eventStartsAt,
    ).getTime() >
    now.getTime()
  )
}

// Mongo filter: listings still inside their selling window.
export function otherAppOnSaleFilter(
  now: Date,
) {
  return {
    $or: (
      Object.keys(
        OTHER_APP_SALES_CUTOFF_MS,
      ) as OtherAppDeliveryMethod[]
    ).map(
      (deliveryMethod) => ({
        deliveryMethod,
        "event.startsAt": {
          $gt: new Date(
            now.getTime() +
              OTHER_APP_SALES_CUTOFF_MS[
                deliveryMethod
              ],
          ),
        },
      }),
    ),
  }
}

// Transfers: the new deadline when a problem report made before the transfer
// is decided for the seller. The usual rule, counted from the decision. Too
// close to the event or after it, a day, to upload proof of what was sent.
export function resumedTransferDeadlineAt(
  decidedAt: Date,
  eventStartsAt: Date,
) {
  const usual = transferDeadlineAt(decidedAt, eventStartsAt)
  return usual.getTime() - decidedAt.getTime() >= HOUR
    ? usual
    : new Date(decidedAt.getTime() + TRANSFER_DEADLINE_AFTER_PAYMENT_MS)
}

// Transfers: when the seller must have sent it, for a sale paid at paidAt.
export function transferDeadlineAt(
  paidAt: Date,
  eventStartsAt: Date,
) {
  return new Date(
    Math.min(
      paidAt.getTime() +
        TRANSFER_DEADLINE_AFTER_PAYMENT_MS,
      eventStartsAt.getTime() -
        TRANSFER_SEND_BY_BEFORE_START_MS,
    ),
  )
}

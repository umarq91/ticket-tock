# TicketTock mobile handover

For the mobile developer and their AI agent. Written 2026-12-29 from the backend code on `feature/resale-mvp`. Endpoints marked ✅ were also called through the shared link that day; the rest are described from the code.

**Rule for the AI agent:** the backend is the source of truth. Do not invent fields, statuses or endpoints that are not in this file. If something is missing, ask the backend side.

---

> Updated mobile backend coverage is documented in [docs/MOBILE_API_AUDIT.md](docs/MOBILE_API_AUDIT.md). New endpoints are implemented locally and must be deployed before app integration. The API inventory and Postman collection live in docs/. Older runtime check marks below refer to earlier testing.

## 1. What changed in the business

| Before | Now |
|---|---|
| Promoters created events and sold tickets | No event creation or primary sales. People resell tickets they already own |
| Several ticket platforms, QR upload | **Ticketmaster only**, handed over with Ticketmaster's own transfer |
| Chile, CLP, `es-CL` | **Mexico only**, `MXN`, `es-MX` (also `en`, `pt-BR`) |
| Seller typed bank details | **Stripe Connect only**. The app must never ask for bank details |
| Listing went live at once | An admin approves or rejects every listing first |
| "Sent" / "Received" were just taps | Both need a **screenshot as proof** |

Money rules:
- Buyer pays listing price **+ 11%**. Seller receives listing price **− 5%**.
- Listing price can't be higher than what the seller paid. Minimum MXN 20.
- Money is held until **72 hours after the event ends**.

---

## 2. App changes to make

**Must do (the app breaks without these)**
- [ ] Remove every bank-details screen. Those endpoints are deleted.
- [ ] Replace error `seller_bank_details_required` with `seller_payout_account_required`, and `clp_whole_numbers` with `invalid_price`.
- [ ] Sell form: Ticketmaster only, `MX` / `MXN`, two screenshots, two confirmations, order reference (section 6).
- [ ] Send prices in **centavos** (MXN 700.00 = `70000`). CLP had no decimals; MXN has two.
- [ ] Attach a screenshot to `mark_sent` and `confirm_received` (section 8).
- [ ] Seller: show the proof review result and let them send new proof when `canResubmitTransferProof` is `true` (section 12).
- [ ] Buyer: don't say the seller is paid only after they confirm. Confirming is optional on new orders (section 12).
- [ ] Sell form: ask for a category (section 6).
- [ ] Show listing statuses `pending_review` and `rejected` (with the reason).
- [ ] Handle `email_verification_required` when listing and when buying.
- [ ] Hide events, primary checkout, promoter event tools, teams and TicketTock-ticket resale (section 9).
- [ ] Sign-up: always send `role: "customer"`. Promoter sign-up is refused.

**Should do**
- [ ] Use `es-MX` instead of `es-CL` (the old code is still accepted).
- [ ] Use filter `under500` instead of `under30000` (the old name is still accepted).
- [ ] Show event times in the listing's `timeZone`, not the phone's.
- [ ] Use Mexican cities, default Mexico City.
- [ ] Read `GET /api/mobile/features` at start and hide what is off.

Seller payout setup now has mobile endpoints. See section 5 and the updated API handoff.

---

## 3. Connection and conventions

**Base URL (temporary test link):** `https://645a-2407-aa80-116-d757-8dc0-6cf1-9f53-d2ad.ngrok-free.app`
It changes when the tunnel restarts, so keep it in config. Send the header `ngrok-skip-browser-warning: 1` on every request.

**Headers:** `Content-Type: application/json`, and `Authorization: Bearer <accessToken>` when signed in.

**Response shapes differ by area:**

| Area | Success | Failure |
|---|---|---|
| Resale | `{ success: true, data }` | `{ success: false, error: "code" }` |
| Features | `{ success: true, features }` | |
| Sign in, refresh, me, Google, Apple | `{ ok: true, user, session }` (`me` has no `session`) | `{ ok: false, error: "code" }` |
| Register, verify email, profile, password | `{ success: true, message, user? }` | `{ success: false, message, errors? }` |
| Push, promoter, TockMission | `{ ok: true, ... }` | `{ ok: false, error: { code } }` |

- Translate `error` codes in the app. Never show them raw. Have a generic fallback, and tolerate non-JSON bodies on 404 and 500.
- Dates are ISO strings in UTC. Money is an integer in minor units.

---

## 4. Account

| Endpoint | Body | Notes |
|---|---|---|
| `POST /api/mobile/auth/register` | `name`, `email`, `password`, `confirmPassword`, `role: "customer"`, `acceptedTerms: true` | 201, **no session**: sign in afterwards. Password: 8+ with lower case, upper case and a number |
| `POST /api/mobile/auth/signin` ✅ | `email`, `password` | 401 `invalid_credentials`, 429 `too_many_attempts` |
| `POST /api/mobile/auth/google` | `mode: "signin"`, `idToken`; for `"signup"` add `role`, `acceptedTerms`, `acceptedPromoterTerms: false`, `locale` | `locale` here is `en`, `es` or `pt-BR` (**not** `es-MX`). `google_signup_required` means switch to sign-up |
| `POST /api/mobile/auth/apple` | Same, with `identityToken` | `apple_signup_required` |
| `POST /api/mobile/auth/refresh` | `refreshToken` | Returns a **new** refresh token |
| `GET /api/mobile/auth/me` ✅ | | Check `user.emailVerified` (date or `null`) |
| `POST /api/mobile/auth/send-verification` | | `status`: `sent` or `already_verified` |
| `POST /api/mobile/auth/verify-email` | `token` | |
| `POST /api/mobile/auth/forgot-password`, `/reset-password` | `email` / `token`, `password`, `confirmPassword` | |
| `POST /api/mobile/auth/signout` | `refreshToken`, `expoPushToken?` | |
| `PATCH /api/mobile/account/profile` | `name` | |
| `PATCH /api/mobile/account/password` | `currentPassword`, `newPassword`, `confirmPassword` | Signs out everywhere; sign in again |

`session` = `{ tokenType, accessToken, accessTokenExpiresAt (unix seconds), accessTokenExpiresIn (900), refreshToken, refreshTokenExpiresAt (ISO) }`

- Access token lasts **15 minutes**, refresh token 30 days.
- **Each refresh token works once.** Reusing an old one signs the user out. Save the new one straight away and never run two refreshes at the same time.

---

## 5. Seller payout setup (Stripe)

Implemented locally for customer accounts, using mobile Bearer authentication.

- `GET /api/mobile/resale/connect` returns success/data with connected, ready and account. Account includes countryCode, currency, detailsSubmitted, requirements, disabledReason and lastSyncedAt.
- `POST /api/mobile/resale/connect/onboarding` accepts `{ "countryCode": "MX" }` and returns `{ "success": true, "data": { "url": "…" } }`.
- Open url in the browser. Stripe returns to `tickettock://payouts?connect=returned` or `?connect=refresh`, with `tickettock-test` on staging. Reload Connect status. For refresh, request another onboarding URL.
- Never treat the browser callback as account verification. Listing creation checks readiness again.
- Promoter onboarding remains a separate role-restricted product. Do not use it for resale sellers.
- Real Mexican seller onboarding and payout still require deployment and a suitable Stripe platform. No live payout was verified in this session.

See [the mobile API handoff](docs/MOBILE_API_AUDIT.md) for errors and exact response fields.

---

## 6. Browse and sell

### `GET /api/mobile/resale/feed` ✅ (public) — home/browse list
Query, all optional: `q`, `filter` = `all` | `week` | `under500`, `limit` 1–100 (default 50), `locale`, `includeOwn=1`.
With a token, the user's own listings are left out unless `includeOwn=1`, which adds `isOwnListing` to each item.

```json
{ "success": true, "data": { "items": [{
  "kind": "other_app", "id": "6b32...", "eventName": "Demo: Mariachi Sinfónico",
  "eventSlug": null, "eventId": null, "imageUrl": null,
  "startsAt": "2027-01-03T02:00:00.000Z", "timeZone": "America/Mexico_City",
  "venueName": "Auditorio Telmex", "city": "Guadalajara",
  "ticketLabel": "Section 477, Row C, Seat 12", "platformName": "Ticketmaster",
  "buyerTotal": 77700, "currency": "MXN", "priceDropping": false }] } }
```
`imageUrl` is `null` for these tickets: show a placeholder. `id` is the listing id used for checkout.

### `GET /api/mobile/resale/external-listings` ✅ — price breakdown and "My listings"
- Public: approved listings on sale, max 100, soonest first.
- `?mine=1` (signed in): own listings with status `pending_review`, `rejected`, `active`, `reserved` or `sold`.
- `GET /api/mobile/resale/external-listings/{id}` now returns `data.listing`. Owners can read their historical/pending listings. Other visitors can read approved active offers only.

Each item in `data.listings`: `id, platform, platformName, deliveryMethod, event { name, venueName, city, countryCode, startsAt, timeZone, category }, ticketLabel, currency, listingPrice, buyerFee, buyerTotal, status, priceDropping, isOwnListing`. `platformName` is `null` for Ticketmaster here; use `platform`.

Own listings also have: `acquisitionPrice, sellerFee, sellerProceeds, originalListingPrice, minimumPrice, dateCheck { status, referenceStartsAt }, verification { status, reason }, pricing { strategy, status, nextDropAt, nextPrice }`. The last three objects can be `null`.

| Listing status | Show the seller | Can withdraw |
|---|---|---|
| `pending_review` | Being checked | Yes |
| `rejected` | Rejected + `verification.reason`. They can submit a new listing | No |
| `active` | On sale | Yes |
| `reserved` | A buyer is paying (30 min) | No |
| `sold` | Sold: open the order | No |

### `POST /api/mobile/resale/external-listings` — create (signed in, email verified)
```json
{
  "platform": "ticketmaster",
  "deliveryMethod": "platform_transfer",
  "nameLockedToBuyer": false,
  "isFootballMatch": false,
  "transferEligible": true,
  "sellerOwnsTicket": true,
  "event": {
    "name": "Concert", "venueName": "Palacio de los Deportes", "city": "Ciudad de México",
    "countryCode": "MX", "startsAt": "2027-02-06T02:00:00.000Z", "timeZone": "America/Mexico_City",
    "category": "concerts"
  },
  "ticketLabel": "Section 136, Row A, Seat 10",
  "currency": "MXN",
  "acquisitionPrice": 180000,
  "listingPrice": 150000,
  "pricingStrategy": "fixed_price",
  "platformOrderReference": "TM-ORDER-123",
  "verificationEvidence": {
    "ticketScreenshot": "data:image/jpeg;base64,...",
    "purchaseEvidence": "data:image/jpeg;base64,..."
  }
}
```
Returns 201 `{ data: { listing } }` with status `pending_review`.

- **One listing = one ticket.** Lengths: event name and venue 2–160, city 2–80, `ticketLabel` 1–120, `platformOrderReference` 3–80.
- `event.category`: `sports`, `concerts`, `nightlife`, `theater`, `festivals`, `comedy`, `family` or `other`. If it is missing, the server saves `other`. Translate it only for display.
- The seller must really confirm the four yes/no answers. Don't fill them in silently.
- Football: the website refuses football tickets, although the API accepts them for Mexico. Refuse them in the app too, until the owner decides.
- `pricingStrategy`: `fixed_price`, or `gentle_glide`, `big_steps`, `final_rush`. The last three lower the price over time and need `minimumPrice`, below `listingPrice`.
- `timeZone`: `America/` + `Mexico_City` (default), `Monterrey`, `Merida`, `Cancun`, `Bahia_Banderas`, `Mazatlan`, `Hermosillo`, `Chihuahua`, `Ciudad_Juarez`, `Matamoros`, `Tijuana`.

**Image rules (all proof images in the app):** JPEG, PNG or WebP, **max 1 MB each before base64**, sent as `data:image/jpeg;base64,...` with no line breaks. Convert HEIC to JPEG and compress first. The declared type must match the file.

| Error | Meaning |
|---|---|
| 401 `authentication_required` | Refresh or sign in |
| 403 `email_verification_required` | Send to email verification |
| 409 `seller_payout_account_required` | Section 5 |
| 409 `ticket_already_listed` | Same ticket is already listed |
| 422 `verification_evidence_required` | Image missing, too big or wrong format |
| 422 `ticketmaster_transfer_required` | Wrong platform or method, or a confirmation is not `true` |
| 422 `order_reference_required` | Order reference missing |
| 422 `named_ticket_not_accepted` | Name-locked ticket |
| 422 `price_above_amount_paid`, `resale_price_too_low`, `invalid_price` | Price rules |
| 422 `price_drop_range_required`, `price_drop_too_close_to_event` | Price-drop rules |
| 422 `event_too_soon` | Event starts in less than 1 hour |
| 422 `country_or_currency_not_supported`, `time_zone_not_in_country` | Must be Mexico |
| 422 `validation_failed` | See `details.fieldErrors` |
| 400 `invalid_json`, 404 `resale_unavailable` | Bad body / resale is switched off |

### Other listing calls (signed in)
- `DELETE /api/mobile/resale/external-listings/{id}`: withdraw. 409 `listing_not_cancellable`.
- `PATCH /api/mobile/resale/external-listings/{id}` with `{ "pricingStrategy": "fixed_price" }`: stop price drops. 404 `resale_listing_not_found`.
- `GET /api/mobile/resale/event-suggestions?q=` ✅ (2+ letters): `data.suggestions[] { name, venueName, city, countryCode, startsAt, source }`. **Ignore any whose `countryCode` is not `MX`** (old test data is still returned). There is no `timeZone`, so ask the seller.
- `GET /api/mobile/resale/venue-search?q=&sessionToken=&language=es` ✅ (3+ letters): `data.suggestions[] { mapboxId, name, address }`. Then call it with `?mapboxId=&sessionToken=` for `data.venue { name, address, city, countryCode }`. Use one random `sessionToken` per search.

---

## 7. Buy

`POST /api/mobile/resale/external-listings/{id}/checkout` (signed in, email verified)
```json
{ "locale": "es-MX", "confirmedEventStartsAt": "2027-01-03T02:00:00.000Z" }
```
Returns `data: { orderId, checkoutUrl }`.

1. Show the event date and ask the buyer to confirm it. Send back the listing's exact `startsAt`.
2. Tell the buyer: the ticket is sent to **their TicketTock account email**, so it must match their Ticketmaster account.
3. Save `orderId`, then open `checkoutUrl` in the browser. The ticket is held for 30 minutes.
4. New checkouts return to `tickettock://checkout/success?orderId=…` (`tickettock-test://` on staging). Older sessions may omit the ID, so keep the saved orderId.
5. **The link is not proof of payment.** Poll the new buyer-only `GET /api/mobile/resale/external-orders/{orderId}/payment-status`, which can read pending orders. After payment, reload the paid-order detail endpoint.
6. New checkout cancellations return to `tickettock://checkout/cancelled?orderId=…`. The buyer can also close the browser without any callback. Read backend status on foreground. Cancellation navigation alone does not release or refund an order.

| Error | Meaning |
|---|---|
| 404 `listing_not_found`, 409 `listing_unavailable` | Gone or being bought: refresh the list |
| 422 `own_listing` | Own ticket: hide Buy |
| 422 `event_date_confirmation_required` ✅ | `confirmedEventStartsAt` missing |
| 409 `event_date_changed` | Reload and ask again |
| 422 `event_too_soon` | Sales close 1 hour before the start |
| 403 `email_verification_required`, `access_denied` | Verify email / account not active |
| 409 `event_end_not_verified`, 502 `checkout_unavailable` | Try again later |

Test card: `4242 4242 4242 4242`, any future date, any CVC. No real money moves.

---

## 8. After the sale

- `GET /api/mobile/resale/external-orders` ✅: `data.orders`, purchases **and** sales (paid only, max 100). Split them by `role`.
- `GET /api/mobile/resale/external-orders/{orderId}`: `data.order`.

Order fields: `id, role ("buyer" | "seller"), status, requiresTransferEvidence, deliveryMethod, platform, platformName, event { name, venueName, city, startsAt, timeZone }, ticketLabel, currency, amount, transferDeadlineAt, transferRecipientEmail, transferSentAt, buyerConfirmedAt, payoutEligibleAt, paidOutAt, payoutError, payoutRetryAt, claim, claimReasons, canConfirmReceived, awaitingBuyerConfirmation, qrSvg`

- `amount` is what this user pays (buyer) or receives (seller).
- `transferRecipientEmail` is only sent to the seller, while the status is `awaiting_transfer`.
- `event`, `ticketLabel` and `platform` can be `null`. `qrSvg` is only for old QR orders.
- `claim`: `{ state, reason, description, sellerResponse, sellerResponseDeadlineAt, decisionNote, openedBy }` or `null`.

| Status | Buyer sees | Seller sees |
|---|---|---|
| `awaiting_transfer` | Waiting for the seller | **Send to `transferRecipientEmail` before `transferDeadlineAt`**, then "I've sent it" + screenshot |
| `transfer_sent` | **"I received it"** + screenshot, or report a problem | Waiting for the buyer |
| `delivered` | Ticket received | Money held until `payoutEligibleAt` |
| `claim_open` | Problem being reviewed | If `claim.state` is `awaiting_seller`: **reply before the deadline** |
| `refunded` | Refunded in full | Sale cancelled |
| `payout_due` | Complete | Payout on its way |
| `paid_out` | Complete | Paid |

Decide buttons from fields, not only from status:
- "I received it": show when `canConfirmReceived` is `true`.
- "Report a problem": show when `claimReasons` is not empty, and offer only those reasons.

### `POST /api/mobile/resale/external-orders/{orderId}/actions`

| Who | Body |
|---|---|
| Seller | `{ "action": "mark_sent", "evidence": "data:image/..." }` |
| Buyer | `{ "action": "confirm_received", "evidence": "data:image/..." }` |
| Buyer | `{ "action": "open_claim", "reason": "...", "description": "10–2000 characters" }` |
| Seller | `{ "action": "respond_claim", "response": "10–2000 characters" }` |

Returns `data: { id, status }`. Reload the order afterwards.
Reasons: `transfer_not_received`, `turned_away`, `ticket_invalid`, `wrong_event`, `other`.
Errors: 409 `transfer_evidence_required`, `action_not_allowed`, `claim_not_allowed` (reload the order); 422 `validation_failed`; 404 `order_not_found`; 400 `invalid_order_id`.

### What the server does by itself
- Transfer deadline: 24 hours after payment, and never later than 30 minutes before the event. Missed → full refund.
- Seller doesn't answer a problem report in 48 hours → buyer refunded.
- New orders (`transferReviewRequired: true`): a silent buyer does not stop the payout. If the proof is not approved, or the buyer's email was not delivered by `payoutEligibleAt`, the order goes to admin review (`claim_open`, `claim.openedBy: "rules"`).
- Older orders: buyer says nothing until 24 hours after the start → admin review. The buyer can still confirm or report.
- These run on a schedule, so a status can change a little after its deadline.

### Push
- `POST /api/mobile/push/subscriptions`: `{ expoPushToken, platform: "ios" | "android", projectId, deviceName? }`. `DELETE` with `{ expoPushToken }`.
- New orders. Seller: when the ticket is paid, and a reminder before the transfer deadline. Buyer: when the proof is approved, and reminders before the event and before the reporting deadline. Each also goes out by email.
- Older orders: only the buyer, when the seller marks the ticket sent and shortly before the event.
- `data.url` is `/resale/other-app-tickets?order={orderId}`: open that order.
- There is **no push** for listing approved or rejected, proof rejected, or a problem report. Refresh "My listings" and orders when the app opens.

---

## 9. Switched off or deleted

**Switched off** ✅ — 404 `{ success: false, error: "primary_ticketing_disabled" }`:
- `/api/mobile/events/*`, `/api/mobile/checkout/*`, `/api/mobile/teams/*`
- `/api/mobile/promoter/events/*` (only `/cancel` still works), `/api/mobile/promoter/venues/*`
- `/api/mobile/resale/listings/*` (only `DELETE` still works), `/api/mobile/resale/checkout/*`

`listings` is the **old** resale of TicketTock's own tickets. Use **`external-listings`**.

**Off by feature flag** ✅: TockMission and the price-drop guarantee.

**Deleted** (404, HTML body): `/api/mobile/resale/seller-bank-details`, `/api/mobile/tockmission/bank-details`, `/api/mobile/promoter/payouts/bank-details`.

**Still there:** `/api/mobile/tickets` (old TicketTock-issued tickets only; resale purchases are in `external-orders`), `/api/mobile/support/tickets`, `/api/mobile/scanner/*`.

**Admin app support:** native Bearer admin tokens now work on the shared resale review and evidence endpoints. New mobile listing/order queues support review screens. See the complete mobile API handoff for contracts.

`GET /api/mobile/features` ✅ now:
```json
{ "success": true, "features": { "primaryTicketing": false, "resaleOnly": true, "resale": true,
  "externalResale": true, "tockMission": false, "priceDropGuarantee": false } }
```

---

## 10. Deployment and integration limits

Seller setup/status, single listing, unpaid payment status, checkout cancellation returns, market filters, grouped event offers, admin resale queues and Bearer admin reviews are implemented locally. Notifications and shared account controls are covered in the new handoff.

Real HTTP verification in this session was blocked by the execution sandbox refusing local server sockets. Route tests and business-rule tests use service stand-ins. Deployment, actual mobile screens and device callbacks, verified email delivery, Mexican Stripe onboarding and a seller payout still need acceptance testing. Final legal wording and the existing security review remain separate release work. Customer order and listing collections still have a 100-record cap.

---

## 11. Test it

Accounts (ask the backend side for the password; it is not in this file on purpose):

| Email | Use |
|---|---|
| `seller.one@tickettock.test`, `seller.two@tickettock.test` | Sellers with a **fake** payout account: can list |
| `seller.new@tickettock.test` | Seller without payout setup: gets `seller_payout_account_required` |
| `buyer.one@tickettock.test`, `buyer.two@tickettock.test` | Buyers |
| `admin@tickettock.test` | Approves listings, on the website |

Full run: seller lists → admin approves on the website → buyer pays with the test card → seller sends + screenshot (`transfer_sent`, review `pending`) → admin approves the proof on the website → buyer is emailed → optional: buyer confirms + screenshot (`delivered`) → `payout_due` 72 hours after the event.
Sign-in is limited to about 10 tries per 15 minutes. The database is shared, so don't delete other people's test data.

## 12. Transfer-proof review and buyer silence policy (2026-12-29, implemented locally)

New purchases have `transferReviewRequired: true`. Existing purchases retain their original confirmation/payout policy. No new order status enum was added.

- After successful payment, sellers receive the transfer instructions by email and optionally push. The order still becomes `awaiting_transfer`; show the buyer's transfer email and deadline.
- Seller marks sent with an evidence image as before. Status becomes `transfer_sent`, with `transferReviewStatus: "pending"`. Admin reviews manually on the web.
- New serialized order fields:
  - `transferReviewRequired` (boolean)
  - `transferReviewStatus` (null | pending | sent_only | rejected | approved)
  - `transferReviewNote` (seller-only nullable string)
  - `canResubmitTransferProof` (boolean): if true, call existing `mark_sent` action with updated screenshot, even when status is transfer_sent/delivered.
  - `buyerNotifiedAt` (nullable ISO date; confirmed email delivery, not merely queued).
- Pending/sent_only/rejected proof never unlocks payout. Show seller reviewer feedback and completed-transfer proof resubmission when permitted. A sent invitation is not completed delivery.
- Approved proof requires evidence that Ticketmaster accepted/completed the transfer; buyer gets confirmation/dispute email. A buyer can still confirm using the existing action and screenshot, but their response is optional for payout on new orders. Never display buyer acceptance as fact if buyerConfirmedAt is null.
- Show approved transfer as payment held until `payoutEligibleAt`, no open claim/dispute and verified email delivery. The deadline can extend to give 24 hours after delivery if the notice is late. The usual event-end + 72h policy stays.
- `claimReasons` and `canConfirmReceived` remain authoritative. A buyer who has not confirmed may still report issues; unapproved overdue proof or terminal notification failure can enter manual review.
- New admin-only endpoint POST `/api/admin/external-resale-orders/[orderId]/review`: `decision` = approved | sent_only | rejected, `evidenceAt` ISO matching reviewed evidence revision, `note` and `matched` boolean. Not for mobile sellers/buyers.
- Tested on 2026-12-29 with test payments and Resend's test inboxes, including a bounced email. No real Ticketmaster transfer or Stripe payout to a seller yet. Resend credentials need permission to read delivery statuses. App UI must be updated for these additive fields.

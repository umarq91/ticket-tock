# Ticket-Tock mobile API handoff

Updated 29 December 2026. Applies to the current local `feature/resale-mvp` working tree. Deploy this backend revision before relying on newly added endpoints. The mobile repository and installed app were unavailable in this workspace.

Use this document with [sheryar.md](../sheryar.md) for existing signup, listing and proof payloads. [API_ENDPOINTS.md](API_ENDPOINTS.md) lists every explicit HTTP handler. [API_SOURCE_CATALOG.json](API_SOURCE_CATALOG.json) includes local schema expressions, response expressions, imported validators and source paths. These are extracted TypeScript expressions, and do not constitute a generated OpenAPI schema. [TicketTock.postman_collection.json](TicketTock.postman_collection.json) is an importable request collection with environment variables and example bodies for the active business flow.

## Product and money rules

Current MVP supports Ticketmaster transfers for Mexico in MXN. Customer registration serves both buyers and sellers. Stripe collects seller identity and bank details. A completed seller Connect account is required to list. Admins review the listing and verify an event end before publishing.

Listing price cannot exceed acquisition price. Minimum listing price is MXN 20. Buyer fee is 11%, seller fee is 5%. Use the amounts returned by the backend. Resale amounts are integer centavos, so MXN 100 is `10000`. The historical TockCredit account endpoint returns major-unit balances, which is an exception.

The buyer pays on the platform's Stripe Checkout. The seller manually transfers the ticket through Ticketmaster to the email returned by the backend. Neither the app nor an API performs that external transfer. The seller submits proof, and an admin reviews completed delivery. The buyer can confirm receipt or report a problem. New orders permit payout without buyer confirmation only when the proof and notification requirements are satisfied and the protection window has elapsed. Normally that window ends 72 hours after the verified event end. Late notice delivery can extend it. An open claim, Stripe dispute, refund, date hold or incomplete proof can block payout. Historical orders retain their previous policy.

`paid_out` records the platform's completed payout operation. The app must not promise that the seller's bank has already credited the money.

## Connection and authentication

- Configure `baseUrl` per deployment. The temporary tunnel in the older handoff is historical and has not been verified in this session.
- Send `Authorization: Bearer <accessToken>` exactly, with `Content-Type: application/json` for JSON writes. A browser cookie is not created by app sign-in.
- Access tokens last 15 minutes. Refresh tokens rotate once per use. Serialize refresh attempts and replace the refresh token atomically. On a failed refresh, clear the session and ask the user to sign in.
- Call `GET /api/mobile/features` on launch and after returning to the foreground. Follow its returned flags. Source defaults alone do not describe a deployed environment.
- Check `GET /api/mobile/auth/me` for the current user and `emailVerified`. Verified email is required for selling, buying and Connect setup.
- Keep an error normalizer for string `error`, object `error.code`, and human `message`. Existing APIs use both `ok` and `success`. Unknown errors and non-JSON responses need a fallback.
- Read ISO timestamps as instants and display event time in `event.timeZone`. Do not use the phone's time zone to change the confirmed event date.
- Native requests can call shared `/api/notifications`, `/api/account/*` and the resale admin paths below with Bearer tokens. The `/mobile/` prefix alone does not determine app availability.

## Complete customer journey

Paths in this table are relative to the configured backend origin. Braces denote path variables.

| Step | Endpoint | App behavior |
| --- | --- | --- |
| Register | `POST /api/mobile/auth/register` | Send `role: "customer"`, name, email, password, confirmPassword, acceptedTerms. Returns no session, so sign in next |
| Password sign-in | `POST /api/mobile/auth/signin` | Save returned `user` and `session` |
| Google or Apple | `POST /api/mobile/auth/google`, `POST /api/mobile/auth/apple` | Follow signin/signup modes and token fields in sheryar.md |
| Refresh | `POST /api/mobile/auth/refresh` | Send refreshToken and replace the returned token pair |
| Current user | `GET /api/mobile/auth/me` | Refresh user, role and verification state |
| Send verification | `POST /api/mobile/auth/send-verification` | Signed-in request. `/api/mobile/account/send-verification` is also present |
| Verify | `POST /api/mobile/auth/verify-email` | Send token, then reload me |
| Reset password | `POST /api/mobile/auth/forgot-password`, `POST /api/mobile/auth/reset-password` | Send email, or token/password/confirmPassword respectively |
| Product availability | `GET /api/mobile/features` | Hide unavailable products |
| Discovery | `GET /api/mobile/resale/market` | New paginated API for the website's filters |
| Old discovery | `GET /api/mobile/resale/feed` | Existing capped feed, retained for compatibility |
| Event offers | `GET /api/mobile/resale/events/{slug}` | New public grouped event offers, cheapest first |
| Listing details | `GET /api/mobile/resale/external-listings/{listingId}` | New public approved offer, or any-status listing for its owner |
| Seller setup status | `GET /api/mobile/resale/connect` | New account readiness API |
| Seller setup | `POST /api/mobile/resale/connect/onboarding` | New customer-capable onboarding. Open returned URL in browser |
| Seller suggestions | `GET /api/mobile/resale/event-suggestions?q=`, `GET /api/mobile/resale/venue-search` | Existing event and venue assistance |
| Create listing | `POST /api/mobile/resale/external-listings` | Existing listing schema in sheryar.md. Include both proof images and actual seller confirmations |
| My listings | `GET /api/mobile/resale/external-listings?mine=1` | Includes pending, rejected, active, reserved and sold listings |
| Withdraw | `DELETE /api/mobile/resale/external-listings/{listingId}` | Only unsold active or pending-review listings |
| Stop price drops | `PATCH /api/mobile/resale/external-listings/{listingId}` | Send `{"pricingStrategy":"fixed_price"}` |
| Pay | `POST /api/mobile/resale/external-listings/{listingId}/checkout` | Send locale and exact confirmedEventStartsAt, save orderId, then open checkoutUrl |
| Await payment | `GET /api/mobile/resale/external-orders/{orderId}/payment-status` | New buyer-only API that includes unpaid orders |
| Purchases and sales | `GET /api/mobile/resale/external-orders` | Paid orders only, max 100, split by role |
| Paid order | `GET /api/mobile/resale/external-orders/{orderId}` | Follow permissions and deadlines returned by the backend |
| Submit proof or claim | `POST /api/mobile/resale/external-orders/{orderId}/actions` | Four action variants below |
| Notifications | `GET /api/notifications`, `POST /api/notifications/read` | Shared app and web inbox |
| Push | `POST /api/mobile/push/subscriptions`, `DELETE /api/mobile/push/subscriptions` | Register or remove Expo token |
| Support | `GET /api/mobile/support/tickets`, `POST /api/mobile/support/tickets` | Browse own requests or create one |
| Support conversation | `GET /api/mobile/support/tickets/{ticketId}`, `POST /api/mobile/support/tickets/{ticketId}/messages` | Read and reply |
| Change name | `PATCH /api/mobile/account/profile` | Send name |
| Change password | `PATCH /api/mobile/account/password` | Send currentPassword, newPassword, confirmPassword. Sign in again after success |
| Export data | `GET /api/account/export` | Now accepts Bearer. Download ZIP bytes, not JSON. Includes external resale records |
| Sign out everywhere | `POST /api/account/sign-out-everywhere` | Now accepts Bearer. Clear local tokens after success |
| Delete account | `DELETE /api/account/delete` | Existing shared Bearer endpoint. Send `{"confirmation":"DELETE"}`. Clear local state on success |
| Sign out | `POST /api/mobile/auth/signout` | Send refreshToken and optional expoPushToken. Clear local session |

## Added contracts

### Seller Connect

`GET /api/mobile/resale/connect` requires a mobile token. Success is `{"success":true,"data":{"connected":false,"ready":false,"account":null}}` when no supported Connect account exists. Otherwise account contains `countryCode`, `currency`, `ready`, `detailsSubmitted`, `requirements { currentlyDue, pastDue, pendingVerification }`, `disabledReason` and `lastSyncedAt`. Readiness is checked using the existing seller rules. An incomplete account triggers a Stripe refresh, which can fall back to stored data if Stripe is unavailable. The timestamp lets the app identify stale information. Listing creation still performs the authoritative eligibility check.

`POST /api/mobile/resale/connect/onboarding` requires a mobile token and `{"countryCode":"MX"}`. Success is `{"success":true,"data":{"url":"https://…"}}`. Errors include 401 authentication_required, 403 email_verification_required/access_denied, 404 resale_unavailable, 409 payout_country_locked, 422 validation_failed/payout_country_not_supported, and 502 connect_onboarding_failed.

Open the URL in the browser. The existing callback pages return to `tickettock://payouts?connect=returned` or `tickettock://payouts?connect=refresh`, using `tickettock-test` on staging. A returned callback does not prove verification succeeded. Reload Connect status. On refresh, request a new onboarding URL with the same country. Keep the sell form while the browser is open. Buyers need no Connect account.

### Market and event details

`GET /api/mobile/resale/market` is public with optional Bearer authentication. Query parameters are `q`, `city`, `day` as a real YYYY-MM-DD calendar date, `locale`, `filter` as all/week/under500, plus the existing website board filters `category`, `budget`, `sort`, `page`. Categories are sports/concerts/nightlife/theater/festivals/comedy/family/other. Budget values are 500, 1000, 2000 or 5000 MXN major units. Sort is low/high. Unsupported board filter values follow the website's default behavior.

Success is `{"success":true,"data":{"items":[],"total":0,"pages":1,"page":1}}`. Page size is 12. The website and this API share inventory and filtering functions. Inventory candidate limits still apply upstream. Each item has the existing feed fields plus `category`, `ticketPrice`, `serviceFee`, `eventPath` and `isOwnListing`. Seller identifiers are omitted. Own listings remain visible and Buy should be hidden on them.

Use the slug from `eventPath`, whose form is `/resale/events/{slug}`, with `GET /api/mobile/resale/events/{slug}`. Success is `{"success":true,"data":{"slug":"…","offers":[]}}`. Offers have feed fields plus category, ticketPrice, serviceFee and isOwnListing. No offers or a malformed slug returns 404 event_not_found. The old primary endpoint `/api/mobile/events/{slug}` remains disabled in this MVP.

`GET /api/mobile/resale/external-listings/{listingId}` returns `{"success":true,"data":{"listing":{…}}}` using the same serializer as listing collection responses. Owners can retrieve their pending, rejected or historical listings. Other visitors can only retrieve approved active offers within the sales window. It returns 400 invalid_listing_id, 404 listing_not_found or 404 resale_unavailable. No verification images, QR secrets or seller-only proceeds are exposed to another viewer.

### Checkout and payment status

Store the checkout response's `orderId` before opening `checkoutUrl`. New app checkouts return through `/mobile/resale/checkout/return` to `tickettock://checkout/success?orderId=…` or `tickettock://checkout/cancelled?orderId=…`. Staging uses `tickettock-test`. Older sessions can still return to `checkout/success` without an order ID. Keep the locally saved ID as a fallback.

Both returns are navigation hints. They do not settle, expire or refund an order. Closing the browser can produce no callback. On return or foreground, read the backend status.

`GET /api/mobile/resale/external-orders/{orderId}/payment-status` requires the purchasing buyer's mobile token. Success data contains `orderId`, `status`, `paid`, nullable `paidAt`, `reservedUntil`, `reservationElapsed`, `currency` and `amount` in centavos. Pending payments now return 200 with paid false, instead of relying on the paid-order endpoint's 404. Another user's ID returns 404, invalid IDs return 400 and unsigned requests return 401.

Poll every 3–5 seconds while the confirmation screen is visible, with a finite timeout and a retry action. A reasonable app timeout is two minutes, chosen for the client experience and independent of the reservation period. Stop on a terminal state or when the screen closes. The reservation normally lasts 30 minutes. `reservationElapsed` is informational until the worker changes the stored state. Never call an unpaid order paid based on elapsed time or browser parameters. A later refunded order can retain paid true because money was received historically. Always check status. After payment is recorded, use the paid-order detail endpoint.

### Transfer, disputes and payout states

Send these bodies to the existing order actions endpoint.

| Actor | Body | Resulting behavior |
| --- | --- | --- |
| Seller | `{"action":"mark_sent","evidence":"data:image/jpeg;base64,…"}` | Proof pending review. Also use for resubmission only when canResubmitTransferProof is true |
| Buyer | `{"action":"confirm_received","evidence":"data:image/jpeg;base64,…"}` | Confirm only when canConfirmReceived is true |
| Buyer | `{"action":"open_claim","reason":"ticket_invalid","description":"…"}` | Offer only server-returned claimReasons. Description 10–2000 characters |
| Seller | `{"action":"respond_claim","response":"…"}` | Respond before sellerResponseDeadlineAt. Response 10–2000 characters |

JPEG, PNG and WebP images must match their declared MIME type and stay within 1 MB before base64. Convert HEIC and compress on device. Proof images are not publicly accessible URLs. Reload the order after each action. Concurrency refusals return 409 and require a refresh.

| Returned state | Mobile behavior |
| --- | --- |
| pending_payment | Payment confirmation UI, using the payment-status endpoint |
| expired | Payment session expired. Refresh listing availability before retrying |
| awaiting_transfer | Buyer waits. Seller sees transferRecipientEmail and transferDeadlineAt |
| transfer_sent | Display review status, buyer action availability and claimReasons |
| delivered | Show received or reviewed state as supported by actual timestamps. Money remains held |
| claim_open | Display claim.state, feedback and seller response deadline |
| refunded | Show refund outcome. Bank posting time is separate |
| payout_due | Seller payout due or processing. Never show paid yet |
| paid_out | Show platform payout completed |

Paid-order responses also include paidOutAt and seller-only payoutError/payoutRetryAt. Show a retry or account-setup issue when supplied, while keeping payout_due as unpaid. The paid-order serializer deliberately maps internal payout_processing to payout_due for app compatibility. Internal fields such as sellerEvidenceAt are available to admin queues, and are not a customer contract. Review states are pending/sent_only/rejected/approved/null. A sent invitation alone does not prove completed transfer.

## Mobile admin operations

An active admin account can now use its Bearer token on the existing shared review endpoints. The same business handlers, evidence checks and conditional updates serve both clients. Customer and rep accounts have no resale-admin authority. Denied admin operations return 403 access_denied.

| Operation | Endpoint and body |
| --- | --- |
| Listing queue | `GET /api/mobile/admin/resale/listings?status=pending_review&page=1&limit=20`. Any listing status is accepted. `listingId` fetches one listing regardless of status |
| Paid-order queue | `GET /api/mobile/admin/resale/orders?page=1&limit=20`. Optional status, review=pending/sent_only/rejected/approved and orderId. Use status=claim_open for claim review |
| Listing proof | `GET /api/admin/external-resale-listings/{listingId}/evidence/{kind}`. kind is ticketScreenshot or purchaseEvidence. Returns image bytes |
| Approve listing | `POST /api/admin/external-resale-listings/{listingId}/review` with decision=approve, checkedEvidence=true, reviewedStartsAt as the exact ISO start, endsAtLocal as YYYY-MM-DDTHH:mm in the listing's time zone |
| Reject listing | Same path with decision=reject and reason of 3–1000 characters |
| Remove unsold listing | `POST /api/admin/external-resale-listings/{listingId}/unpublish` with reason of 3–1000 characters |
| Check flagged date | `POST /api/admin/external-resale-listings/{listingId}/date-check` with decision=keep_seller_time or use_reference_time |
| Transfer proof | `GET /api/admin/external-resale-orders/{orderId}/evidence/{side}` with side=seller or buyer. Returns image bytes |
| Review transfer | `POST /api/admin/external-resale-orders/{orderId}/review` with decision=approved/sent_only/rejected, evidenceAt equal to the queue's sellerEvidenceAt, note of 5–1000 characters, matched boolean. Approval requires matched=true |
| Decide claim | `POST /api/admin/external-resale-claims/{orderId}` with decision=refund_buyer or pay_seller, optional note up to 1000 characters. pay_seller resolves the claim under existing delivery and payout rules, and does not itself prove a bank transfer |

Queue responses use success/data with `page`, `limit`, `total`, and `listings` or `orders`. Limit defaults to 20 and is capped at 100. Queues never embed proof image payloads. Listing rows include verification, dateCheck and platformOrderReference. Order rows include listingId, parties, amounts, deadlines, proof timestamps, transfer review, claim, payout date, refund and Stripe dispute state. Request image bytes separately with Authorization headers. An image widget that only accepts a URL without headers will fail.

Existing admin review responses retain their established mixed ok/success formats. Read the response expressions in the source catalog and normalize errors centrally. A stale evidenceAt or competing reviewer can produce 409. Reload the queue before another decision.

## Notifications and support

`GET /api/notifications?view=all|todo|unread&limit=20&cursor=…&locale=es-MX` accepts Bearer. Success is `{"ok":true,"data":{"items":[],"nextCursor":null,"counts":{"todo":0,"unread":0}}}`. Max limit is 50. Each item contains id, type, tone, icon, title, body, cta, href, at, read, action, dueAt, resolvedAt. Treat cursor as opaque. Map href paths to app screens, with a browser fallback for unsupported paths.

`POST /api/notifications/read` accepts either `{"ids":["24-character-id"]}` up to 100 IDs, or `{"before":"ISO datetime"}`. Success is `{"ok":true,"data":{"counts":{"todo":0,"unread":0}}}`. Reading an action does not resolve it. The user completes the underlying business action to close it. In-app inbox coverage is separate from push coverage. Refresh notifications, listings and orders on foreground even when push is unavailable.

Push registration body is `{"expoPushToken":"ExpoPushToken[…]","platform":"ios","projectId":"…","deviceName":"…"}`. platform can also be android and deviceName is optional/nullable. DELETE uses expoPushToken only.

Support list queries are filter=active or a support status, query, page and pageSize up to 100. Create with subject 4–160 characters, category and message 10–10000 characters. Categories are account/payment/ticket_purchase/refund/event/promoter/technical/other. Reply with message 1–10000 characters. Staff can use internalNote=true and `PATCH /api/mobile/support/tickets/{ticketId}` for status, priority and assignment. Customers cannot use staff controls. Status values are open/in_progress/waiting_on_customer/waiting_on_support/resolved/closed. Responses have top-level tickets/ticket/message fields rather than the resale data envelope. The exact objects are in the source catalog.

## Disabled and server-only surfaces

Primary ticketing endpoints and promoter event creation remain disabled when primaryTicketing is false. This includes `/api/mobile/events/*`, primary checkout, teams and old `/api/mobile/resale/listings/*`, with historical cancel/withdraw exceptions in lib/resaleOnlyRoutes.ts. These are intentional product switches. `/api/mobile/tickets` concerns historical issued tickets. Current resale purchases are external-orders.

Deleted seller-bank-details, promoter bank-details and TockMission bank-details routes remain absent. TockMission and price-drop guarantee follow their own feature flags. Listing price-drop strategies can still be available independently of the buyer price-drop guarantee. Do not confuse those products.

Cron, internal workers, Stripe webhooks and health routes appear in the complete inventory for backend completeness. The app must never call them or receive their secrets. Payout timing, missed transfer refunds, claim deadlines and mail delivery reconciliation are server responsibilities.

## Verification and remaining delivery work

Verification completed with 312/312 tests passing, TypeScript passing, and a successful production build using `npm run build -- --webpack`. Full-repository lint reported zero errors and 48 warnings. The default Turbopack build stalled and was interrupted before using the successful webpack fallback.

Backend route tests cover app onboarding, web/app Stripe returns, readiness, buyer-only pending payment access, private listing visibility, admin authorization and safe checkout return parameters. Existing business-rule tests cover claims, payout protection, pricing, refunds and notifications. These tests replace external services with stand-ins.

Live HTTP testing was attempted on both all interfaces and loopback. This execution environment refused server socket binding with EPERM. An authenticated HTTP run, browser return on real devices, a real Ticketmaster transfer, verified mail delivery and a Mexican Stripe seller payout are therefore still unverified in this session. This is not a claim that every deployed endpoint has been exercised.

Before mobile acceptance, deploy the matching backend revision, configure the mobile origin and URL schemes, and run signup → verify → Connect → list → admin review → checkout → proof → admin proof review → optional buyer confirmation → claim/refund or eligible payout. Include buyer cancellation, declined payment, expired session, delayed webhook, rejected proof and token expiry. Automatic seller payouts require RESALE_AUTO_PAYOUTS_ENABLED=true and functioning scheduled jobs. Mexican Connect availability and payout eligibility depend on the configured Stripe platform. Email delivery depends on configured Resend sending and delivery-status permissions. Do not use seeded fake payout accounts as evidence of real payout support.

Known pre-existing limits remain. Customer listing/order collections are capped at 100 and do not provide pagination. The website's saved offers are device-local, with no account-synced saved-offer API. Account deletion needs the separate security review's outstanding active-sale protection before production acceptance. No mobile UI code was available to wire these endpoints, so this handoff completes backend coverage and records the remaining integration and deployment checks.

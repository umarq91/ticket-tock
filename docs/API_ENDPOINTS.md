# Ticket-Tock HTTP route inventory

Generated from the current working tree with `node scripts/audit-api-contracts.mjs`.

Includes 185 API route files, 82 under /api/mobile, and 8 callbacks or other HTTP routes.

Use [MOBILE_API_AUDIT.md](MOBILE_API_AUDIT.md) for availability, gaps and the app integration sequence. Use [API_SOURCE_CATALOG.json](API_SOURCE_CATALOG.json) for exact local schema expressions, response expressions, imported validators and source dependencies.

This is a source inventory. Presence does not prove deployed availability. Authentication and feature columns are file-level evidence. Public reads can use optional authentication. Feature references can guard only some methods. Imported services can impose additional rules. OPTIONS lists explicit handlers, and Next.js can also supply automatic HEAD/OPTIONS.

## Mobile API

| Path | Explicit methods | Authentication evidence | Feature references | Source |
| --- | --- | --- | --- | --- |
| `/api/mobile/account/password` | OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/account/password/route.ts) |
| `/api/mobile/account/profile` | OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/account/profile/route.ts) |
| `/api/mobile/account/send-verification` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/account/send-verification/route.ts) |
| `/api/mobile/account/tock-credit` | GET, OPTIONS | Bearer (may be optional on public reads) | PRICE_DROP_GUARANTEE_ENABLED | [route](../app/api/mobile/account/tock-credit/route.ts) |
| `/api/mobile/admin/early-payouts/[requestId]/review` | OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/early-payouts/%5BrequestId%5D/review/route.ts) |
| `/api/mobile/admin/early-payouts` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/early-payouts/route.ts) |
| `/api/mobile/admin/events/[eventId]/review` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/events/%5BeventId%5D/review/route.ts) |
| `/api/mobile/admin/events/[eventId]` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/events/%5BeventId%5D/route.ts) |
| `/api/mobile/admin/events` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/events/route.ts) |
| `/api/mobile/admin/promoters/[userId]` | OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/promoters/%5BuserId%5D/route.ts) |
| `/api/mobile/admin/promoters` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/promoters/route.ts) |
| `/api/mobile/admin/refunds/[refundId]/review` | OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/refunds/%5BrefundId%5D/review/route.ts) |
| `/api/mobile/admin/refunds` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/refunds/route.ts) |
| `/api/mobile/admin/resale/listings` | GET, OPTIONS | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/resale/listings/route.ts) |
| `/api/mobile/admin/resale/orders` | GET, OPTIONS | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/mobile/admin/resale/orders/route.ts) |
| `/api/mobile/auth/apple` | OPTIONS, POST | Inspect source (public, token possession or service guard) | PRIMARY_TICKETING_ENABLED | [route](../app/api/mobile/auth/apple/route.ts) |
| `/api/mobile/auth/forgot-password` | OPTIONS, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/mobile/auth/forgot-password/route.ts) |
| `/api/mobile/auth/google` | OPTIONS, POST | Inspect source (public, token possession or service guard) | PRIMARY_TICKETING_ENABLED | [route](../app/api/mobile/auth/google/route.ts) |
| `/api/mobile/auth/me` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/auth/me/route.ts) |
| `/api/mobile/auth/refresh` | OPTIONS, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/mobile/auth/refresh/route.ts) |
| `/api/mobile/auth/register` | OPTIONS, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/mobile/auth/register/route.ts) |
| `/api/mobile/auth/reset-password` | OPTIONS, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/mobile/auth/reset-password/route.ts) |
| `/api/mobile/auth/send-verification` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/auth/send-verification/route.ts) |
| `/api/mobile/auth/signin` | OPTIONS, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/mobile/auth/signin/route.ts) |
| `/api/mobile/auth/signout` | OPTIONS, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/mobile/auth/signout/route.ts) |
| `/api/mobile/auth/verify-email` | OPTIONS, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/mobile/auth/verify-email/route.ts) |
| `/api/mobile/checkout` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/checkout/route.ts) |
| `/api/mobile/dashboard` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/dashboard/route.ts) |
| `/api/mobile/events/[slug]` | GET, OPTIONS | Inspect source (public, token possession or service guard) | PRICE_DROP_GUARANTEE_ENABLED | [route](../app/api/mobile/events/%5Bslug%5D/route.ts) |
| `/api/mobile/events/directory` | GET, OPTIONS | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/mobile/events/directory/route.ts) |
| `/api/mobile/events` | GET, OPTIONS | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/mobile/events/route.ts) |
| `/api/mobile/features` | GET, OPTIONS | Inspect source (public, token possession or service guard) | EXTERNAL_RESALE_ENABLED, PRICE_DROP_GUARANTEE_ENABLED, PRIMARY_TICKETING_ENABLED, RESALE_ENABLED, TOCKMISSION_ENABLED | [route](../app/api/mobile/features/route.ts) |
| `/api/mobile/mapbox/search` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/mapbox/search/route.ts) |
| `/api/mobile/promoter/connect/onboarding` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/connect/onboarding/route.ts) |
| `/api/mobile/promoter/events/[eventId]/cancel` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/events/%5BeventId%5D/cancel/route.ts) |
| `/api/mobile/promoter/events/[eventId]/images/presign` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/events/%5BeventId%5D/images/presign/route.ts) |
| `/api/mobile/promoter/events/[eventId]/images` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/events/%5BeventId%5D/images/route.ts) |
| `/api/mobile/promoter/events/[eventId]/resale` | OPTIONS, PATCH | Bearer (may be optional on public reads) | RESALE_ENABLED | [route](../app/api/mobile/promoter/events/%5BeventId%5D/resale/route.ts) |
| `/api/mobile/promoter/events/[eventId]` | DELETE, GET, OPTIONS | Bearer (may be optional on public reads) | RESALE_ENABLED | [route](../app/api/mobile/promoter/events/%5BeventId%5D/route.ts) |
| `/api/mobile/promoter/events/[eventId]/schedule` | OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/events/%5BeventId%5D/schedule/route.ts) |
| `/api/mobile/promoter/events/[eventId]/submit` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/events/%5BeventId%5D/submit/route.ts) |
| `/api/mobile/promoter/events/[eventId]/ticket-stages` | OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/events/%5BeventId%5D/ticket-stages/route.ts) |
| `/api/mobile/promoter/events/[eventId]/ticket-tiers/[ticketTierId]` | OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/events/%5BeventId%5D/ticket-tiers/%5BticketTierId%5D/route.ts) |
| `/api/mobile/promoter/events/[eventId]/ticket-tiers` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/events/%5BeventId%5D/ticket-tiers/route.ts) |
| `/api/mobile/promoter/events/[eventId]/tickets-remaining` | OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/events/%5BeventId%5D/tickets-remaining/route.ts) |
| `/api/mobile/promoter/events` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/events/route.ts) |
| `/api/mobile/promoter/finance/early-payout` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/finance/early-payout/route.ts) |
| `/api/mobile/promoter/finance/repay` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/finance/repay/route.ts) |
| `/api/mobile/promoter/finance` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/finance/route.ts) |
| `/api/mobile/promoter/payouts` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/promoter/payouts/route.ts) |
| `/api/mobile/push/subscriptions` | DELETE, OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/push/subscriptions/route.ts) |
| `/api/mobile/resale/checkout` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/resale/checkout/route.ts) |
| `/api/mobile/resale/connect/onboarding` | OPTIONS, POST | Bearer (may be optional on public reads) | EXTERNAL_RESALE_ENABLED | [route](../app/api/mobile/resale/connect/onboarding/route.ts) |
| `/api/mobile/resale/connect` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/resale/connect/route.ts) |
| `/api/mobile/resale/event-suggestions` | GET, OPTIONS | Bearer (may be optional on public reads) | EXTERNAL_RESALE_ENABLED | [route](../app/api/mobile/resale/event-suggestions/route.ts) |
| `/api/mobile/resale/events/[slug]` | GET, OPTIONS | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/mobile/resale/events/%5Bslug%5D/route.ts) |
| `/api/mobile/resale/external-listings/[listingId]/checkout` | OPTIONS, POST | Bearer or website session (may be optional on public reads) | EXTERNAL_RESALE_ENABLED | [route](../app/api/mobile/resale/external-listings/%5BlistingId%5D/checkout/route.ts) |
| `/api/mobile/resale/external-listings/[listingId]` | DELETE, GET, OPTIONS, PATCH | Bearer or website session (may be optional on public reads) | EXTERNAL_RESALE_ENABLED | [route](../app/api/mobile/resale/external-listings/%5BlistingId%5D/route.ts) |
| `/api/mobile/resale/external-listings` | GET, OPTIONS, POST | Bearer or website session (may be optional on public reads) | EXTERNAL_RESALE_ENABLED, PRIMARY_TICKETING_ENABLED | [route](../app/api/mobile/resale/external-listings/route.ts) |
| `/api/mobile/resale/external-orders/[orderId]/actions` | OPTIONS, POST | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/mobile/resale/external-orders/%5BorderId%5D/actions/route.ts) |
| `/api/mobile/resale/external-orders/[orderId]/payment-status` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/resale/external-orders/%5BorderId%5D/payment-status/route.ts) |
| `/api/mobile/resale/external-orders/[orderId]` | GET, OPTIONS | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/mobile/resale/external-orders/%5BorderId%5D/route.ts) |
| `/api/mobile/resale/external-orders` | GET, OPTIONS | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/mobile/resale/external-orders/route.ts) |
| `/api/mobile/resale/feed` | GET, OPTIONS | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/mobile/resale/feed/route.ts) |
| `/api/mobile/resale/listings/[listingId]/reserve` | OPTIONS, POST | Bearer (may be optional on public reads) | RESALE_ENABLED | [route](../app/api/mobile/resale/listings/%5BlistingId%5D/reserve/route.ts) |
| `/api/mobile/resale/listings/[listingId]` | DELETE, OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/resale/listings/%5BlistingId%5D/route.ts) |
| `/api/mobile/resale/listings` | GET, OPTIONS, POST | Bearer (may be optional on public reads) | RESALE_ENABLED | [route](../app/api/mobile/resale/listings/route.ts) |
| `/api/mobile/resale/market` | GET, OPTIONS | Bearer or website session (may be optional on public reads) | EXTERNAL_RESALE_ENABLED | [route](../app/api/mobile/resale/market/route.ts) |
| `/api/mobile/resale/venue-search` | GET, OPTIONS | Bearer (may be optional on public reads) | EXTERNAL_RESALE_ENABLED | [route](../app/api/mobile/resale/venue-search/route.ts) |
| `/api/mobile/scanner/check-in` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/scanner/check-in/route.ts) |
| `/api/mobile/scanner/events/[eventId]/check-ins` | GET, OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/scanner/events/%5BeventId%5D/check-ins/route.ts) |
| `/api/mobile/scanner/events/[eventId]/door-list` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/scanner/events/%5BeventId%5D/door-list/route.ts) |
| `/api/mobile/scanner/events` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/scanner/events/route.ts) |
| `/api/mobile/support/tickets/[ticketId]/messages` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/support/tickets/%5BticketId%5D/messages/route.ts) |
| `/api/mobile/support/tickets/[ticketId]` | GET, OPTIONS, PATCH | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/support/tickets/%5BticketId%5D/route.ts) |
| `/api/mobile/support/tickets` | GET, OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/support/tickets/route.ts) |
| `/api/mobile/teams` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/teams/route.ts) |
| `/api/mobile/tickets/[publicId]/qr` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/tickets/%5BpublicId%5D/qr/route.ts) |
| `/api/mobile/tickets` | GET, OPTIONS | Bearer (may be optional on public reads) | RESALE_ENABLED | [route](../app/api/mobile/tickets/route.ts) |
| `/api/mobile/tockmission/connect/onboarding` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/tockmission/connect/onboarding/route.ts) |
| `/api/mobile/tockmission` | GET, OPTIONS | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/tockmission/route.ts) |
| `/api/mobile/tockmission/withdraw` | OPTIONS, POST | Bearer (may be optional on public reads) | See dependencies | [route](../app/api/mobile/tockmission/withdraw/route.ts) |

## Shared and website API

| Path | Explicit methods | Authentication evidence | Feature references | Source |
| --- | --- | --- | --- | --- |
| `/api/account/delete` | DELETE | Bearer or website session | See dependencies | [route](../app/api/account/delete/route.ts) |
| `/api/account/export` | GET | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/account/export/route.ts) |
| `/api/account/password` | PATCH | Website session | See dependencies | [route](../app/api/account/password/route.ts) |
| `/api/account/profile` | PATCH | Website session | See dependencies | [route](../app/api/account/profile/route.ts) |
| `/api/account` | GET | Website session | See dependencies | [route](../app/api/account/route.ts) |
| `/api/account/sign-out-everywhere` | POST | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/account/sign-out-everywhere/route.ts) |
| `/api/admin/early-payouts/[requestId]/review` | PATCH | Website session | See dependencies | [route](../app/api/admin/early-payouts/%5BrequestId%5D/review/route.ts) |
| `/api/admin/events/[eventId]/cancellation-request` | POST | Website session | See dependencies | [route](../app/api/admin/events/%5BeventId%5D/cancellation-request/route.ts) |
| `/api/admin/events/[eventId]/review` | POST | Website session | See dependencies | [route](../app/api/admin/events/%5BeventId%5D/review/route.ts) |
| `/api/admin/external-resale-claims/[orderId]` | POST | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/admin/external-resale-claims/%5BorderId%5D/route.ts) |
| `/api/admin/external-resale-listings/[listingId]/date-check` | POST | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/admin/external-resale-listings/%5BlistingId%5D/date-check/route.ts) |
| `/api/admin/external-resale-listings/[listingId]/evidence/[kind]` | GET | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/admin/external-resale-listings/%5BlistingId%5D/evidence/%5Bkind%5D/route.ts) |
| `/api/admin/external-resale-listings/[listingId]/review` | POST | Bearer or website session (may be optional on public reads) | EXTERNAL_RESALE_ENABLED | [route](../app/api/admin/external-resale-listings/%5BlistingId%5D/review/route.ts) |
| `/api/admin/external-resale-listings/[listingId]/unpublish` | POST | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/admin/external-resale-listings/%5BlistingId%5D/unpublish/route.ts) |
| `/api/admin/external-resale-orders/[orderId]/evidence/[side]` | GET | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/admin/external-resale-orders/%5BorderId%5D/evidence/%5Bside%5D/route.ts) |
| `/api/admin/external-resale-orders/[orderId]/review` | POST | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/admin/external-resale-orders/%5BorderId%5D/review/route.ts) |
| `/api/admin/platform-fees` | GET, PATCH | Website session | See dependencies | [route](../app/api/admin/platform-fees/route.ts) |
| `/api/admin/promoters/[userId]/adjustments` | POST | Website session | See dependencies | [route](../app/api/admin/promoters/%5BuserId%5D/adjustments/route.ts) |
| `/api/admin/promoters/[userId]/review` | PATCH | Website session | See dependencies | [route](../app/api/admin/promoters/%5BuserId%5D/review/route.ts) |
| `/api/admin/refunds/[refundId]/review` | PATCH | Website session | See dependencies | [route](../app/api/admin/refunds/%5BrefundId%5D/review/route.ts) |
| `/api/admin/refunds` | GET | Website session | See dependencies | [route](../app/api/admin/refunds/route.ts) |
| `/api/admin/tockmission/earnings/[earningId]` | POST | Website session | TOCKMISSION_ENABLED | [route](../app/api/admin/tockmission/earnings/%5BearningId%5D/route.ts) |
| `/api/auth/[...nextauth]` |  | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/auth/%5B...nextauth%5D/route.ts) |
| `/api/auth/forgot-password` | POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/auth/forgot-password/route.ts) |
| `/api/auth/oauth-intent` | POST | Inspect source (public, token possession or service guard) | PRIMARY_TICKETING_ENABLED, TOCKMISSION_ENABLED | [route](../app/api/auth/oauth-intent/route.ts) |
| `/api/auth/register` | POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/auth/register/route.ts) |
| `/api/auth/reset-password` | POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/auth/reset-password/route.ts) |
| `/api/auth/send-verification` | POST | Website session | See dependencies | [route](../app/api/auth/send-verification/route.ts) |
| `/api/auth/verify-email` | POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/auth/verify-email/route.ts) |
| `/api/checkout/reserve` | POST | Website session | See dependencies | [route](../app/api/checkout/reserve/route.ts) |
| `/api/checkout` | POST | Website session | See dependencies | [route](../app/api/checkout/route.ts) |
| `/api/checkout/session` | POST | Website session | See dependencies | [route](../app/api/checkout/session/route.ts) |
| `/api/checkout/status` | GET | Website session | See dependencies | [route](../app/api/checkout/status/route.ts) |
| `/api/cron/external-resale` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/cron/external-resale/route.ts) |
| `/api/cron/notifications` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/cron/notifications/route.ts) |
| `/api/cron/release-reservations` | GET, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/cron/release-reservations/route.ts) |
| `/api/cron/reseller-payouts` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/cron/reseller-payouts/route.ts) |
| `/api/cron/tockcredit-reminders` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/cron/tockcredit-reminders/route.ts) |
| `/api/cron/tockmission` | GET | Inspect source (public, token possession or service guard) | TOCKMISSION_ENABLED | [route](../app/api/cron/tockmission/route.ts) |
| `/api/cron/translations` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/cron/translations/route.ts) |
| `/api/events/[slug]/cover` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/events/%5Bslug%5D/cover/route.tsx) |
| `/api/health/database` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/health/database/route.ts) |
| `/api/health/redis` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/health/redis/route.ts) |
| `/api/internal/pricing/run` | GET, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/internal/pricing/run/route.ts) |
| `/api/internal/reservations/release` | GET, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/internal/reservations/release/route.ts) |
| `/api/internal/settlements/run` | GET, POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/internal/settlements/run/route.ts) |
| `/api/location` | GET, POST, PUT | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/location/route.ts) |
| `/api/location/search` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/location/search/route.ts) |
| `/api/mapbox/locations` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/mapbox/locations/route.ts) |
| `/api/mapbox/search` | GET | Website session | See dependencies | [route](../app/api/mapbox/search/route.ts) |
| `/api/notifications/read` | OPTIONS, POST | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/notifications/read/route.ts) |
| `/api/notifications` | GET, OPTIONS | Bearer or website session (may be optional on public reads) | See dependencies | [route](../app/api/notifications/route.ts) |
| `/api/orders/[orderId]/refund` | POST | Website session | See dependencies | [route](../app/api/orders/%5BorderId%5D/refund/route.ts) |
| `/api/orders/[orderId]/status` | GET | Website session | See dependencies | [route](../app/api/orders/%5BorderId%5D/status/route.ts) |
| `/api/preferences/locale` | POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/preferences/locale/route.ts) |
| `/api/promoter-leads` | POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/promoter-leads/route.ts) |
| `/api/promoter/check-in/events/[eventId]/check-ins` | GET, POST | Website session | See dependencies | [route](../app/api/promoter/check-in/events/%5BeventId%5D/check-ins/route.ts) |
| `/api/promoter/check-in/events/[eventId]/door-list` | GET | Website session | See dependencies | [route](../app/api/promoter/check-in/events/%5BeventId%5D/door-list/route.ts) |
| `/api/promoter/check-in` | POST | Website session | See dependencies | [route](../app/api/promoter/check-in/route.ts) |
| `/api/promoter/connect/onboarding` | POST | Website session | See dependencies | [route](../app/api/promoter/connect/onboarding/route.ts) |
| `/api/promoter/connect/refresh` | GET | Website session | See dependencies | [route](../app/api/promoter/connect/refresh/route.ts) |
| `/api/promoter/connect/return` | GET | Website session | See dependencies | [route](../app/api/promoter/connect/return/route.ts) |
| `/api/promoter/events/[eventId]/cancel` | GET, POST | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/cancel/route.ts) |
| `/api/promoter/events/[eventId]/images/presign` | POST | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/images/presign/route.ts) |
| `/api/promoter/events/[eventId]/images` | DELETE, POST | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/images/route.ts) |
| `/api/promoter/events/[eventId]/resale` | PATCH | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/resale/route.ts) |
| `/api/promoter/events/[eventId]` | DELETE | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/route.ts) |
| `/api/promoter/events/[eventId]/schedule` | PATCH | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/schedule/route.ts) |
| `/api/promoter/events/[eventId]/submit` | POST | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/submit/route.ts) |
| `/api/promoter/events/[eventId]/ticket-stages` | PATCH | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/ticket-stages/route.ts) |
| `/api/promoter/events/[eventId]/ticket-tiers/[ticketTierId]` | DELETE, PATCH | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/ticket-tiers/%5BticketTierId%5D/route.ts) |
| `/api/promoter/events/[eventId]/ticket-tiers` | GET, POST | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/ticket-tiers/route.ts) |
| `/api/promoter/events/[eventId]/tickets-remaining` | PATCH | Website session | See dependencies | [route](../app/api/promoter/events/%5BeventId%5D/tickets-remaining/route.ts) |
| `/api/promoter/events` | GET, POST | Website session | See dependencies | [route](../app/api/promoter/events/route.ts) |
| `/api/promoter/finance/early-payout` | POST | Website session | See dependencies | [route](../app/api/promoter/finance/early-payout/route.ts) |
| `/api/promoter/finance/repay` | POST | Website session | See dependencies | [route](../app/api/promoter/finance/repay/route.ts) |
| `/api/promoter/team/members/[memberId]` | DELETE, PATCH | Website session | See dependencies | [route](../app/api/promoter/team/members/%5BmemberId%5D/route.ts) |
| `/api/promoter/team/members` | POST | Website session | See dependencies | [route](../app/api/promoter/team/members/route.ts) |
| `/api/promoter/team` | GET, PATCH | Website session | See dependencies | [route](../app/api/promoter/team/route.ts) |
| `/api/promoter/venues/[venueId]` | DELETE, GET, PATCH | Website session | See dependencies | [route](../app/api/promoter/venues/%5BvenueId%5D/route.ts) |
| `/api/promoter/venues` | GET, POST | Website session | See dependencies | [route](../app/api/promoter/venues/route.ts) |
| `/api/push/subscriptions` | DELETE, POST | Website session | See dependencies | [route](../app/api/push/subscriptions/route.ts) |
| `/api/push/test` | POST | Website session | See dependencies | [route](../app/api/push/test/route.ts) |
| `/api/resale/checkout/session` | POST | Website session | See dependencies | [route](../app/api/resale/checkout/session/route.ts) |
| `/api/resale/connect/onboarding` | POST | Website session | EXTERNAL_RESALE_ENABLED | [route](../app/api/resale/connect/onboarding/route.ts) |
| `/api/resale/connect/refresh` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/resale/connect/refresh/route.ts) |
| `/api/resale/connect/return` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/resale/connect/return/route.ts) |
| `/api/resale/listings/[listingId]/reserve` | POST | Website session | RESALE_ENABLED | [route](../app/api/resale/listings/%5BlistingId%5D/reserve/route.ts) |
| `/api/resale/listings/[listingId]` | DELETE, PATCH | Website session | See dependencies | [route](../app/api/resale/listings/%5BlistingId%5D/route.ts) |
| `/api/resale/listings` | POST | Website session | RESALE_ENABLED | [route](../app/api/resale/listings/route.ts) |
| `/api/stripe/connect-webhook` | POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/stripe/connect-webhook/route.ts) |
| `/api/stripe/webhook` | POST | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/stripe/webhook/route.ts) |
| `/api/support/tickets/[ticketId]/messages` | GET, POST | Website session | See dependencies | [route](../app/api/support/tickets/%5BticketId%5D/messages/route.ts) |
| `/api/support/tickets/[ticketId]` | GET, PATCH | Website session | See dependencies | [route](../app/api/support/tickets/%5BticketId%5D/route.ts) |
| `/api/support/tickets` | GET, POST | Website session | See dependencies | [route](../app/api/support/tickets/route.ts) |
| `/api/team/accept` | POST | Website session | See dependencies | [route](../app/api/team/accept/route.ts) |
| `/api/team/select` | GET, POST | Website session | See dependencies | [route](../app/api/team/select/route.ts) |
| `/api/tickets/[publicId]/qr` | GET | Website session | See dependencies | [route](../app/api/tickets/%5BpublicId%5D/qr/route.ts) |
| `/api/tockmission/connect/onboarding` | POST | Website session | See dependencies | [route](../app/api/tockmission/connect/onboarding/route.ts) |
| `/api/tockmission/connect/refresh` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/tockmission/connect/refresh/route.ts) |
| `/api/tockmission/connect/return` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/api/tockmission/connect/return/route.ts) |
| `/api/tockmission` | GET | Website session | See dependencies | [route](../app/api/tockmission/route.ts) |
| `/api/tockmission/withdraw` | POST | Website session | See dependencies | [route](../app/api/tockmission/withdraw/route.ts) |

## Callbacks and other HTTP routes

| Path | Explicit methods | Authentication evidence | Feature references | Source |
| --- | --- | --- | --- | --- |
| `/mobile/connect/refresh` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/mobile/connect/refresh/route.ts) |
| `/mobile/connect/return` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/mobile/connect/return/route.ts) |
| `/mobile/resale/checkout/return` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/mobile/resale/checkout/return/route.ts) |
| `/mobile/tockmission/refresh` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/mobile/tockmission/refresh/route.ts) |
| `/mobile/tockmission/return` | GET | Inspect source (public, token possession or service guard) | See dependencies | [route](../app/mobile/tockmission/return/route.ts) |
| `/r/[code]` | GET | Inspect source (public, token possession or service guard) | TOCKMISSION_ENABLED | [route](../app/r/%5Bcode%5D/route.ts) |
| `/team/open` | GET | Website session | See dependencies | [route](../app/team/open/route.ts) |
| `/tockmission/story/[code]/image` | GET | Inspect source (public, token possession or service guard) | TOCKMISSION_ENABLED | [route](../app/tockmission/story/%5Bcode%5D/image/route.tsx) |


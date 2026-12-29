# Mobile developer agent prompt

Copy the following prompt into the agent working on the Ticket-Tock mobile application. Give it access to the mobile repository and this backend repository.

```text
Implement the current Ticket-Tock mobile business flow using the actual backend contracts in https://github.com/umarq91/ticket-tock, branch feature/resale-mvp. The same delivery snapshot is available on main. Verify the remote branch and commit before starting. This repository contains the Next.js backend and website. Work on the mobile application in its own repository.

Read these backend files first, in this order.
1. docs/MOBILE_API_AUDIT.md
2. sheryar.md
3. docs/API_ENDPOINTS.md
4. docs/API_SOURCE_CATALOG.json
5. docs/TicketTock.postman_collection.json
6. design-system.md and design-tokens.json

The mobile API audit supersedes older contradictory handoff notes. Read the corresponding route, validator, serializer and business service whenever a contract is unclear. The source catalog contains TypeScript expressions, and is not OpenAPI. Do not invent endpoints, response fields, state transitions or business rules. Record genuine backend gaps with the exact request, expected behavior and actual result.

First inspect the mobile code, map each current screen to its endpoint, and write a concise integration checklist. Then implement the integration. Keep the checklist updated with evidence and remaining blockers.

Current product rules
- Ticketmaster transfer resale for Mexico in MXN. Customer accounts can buy and sell.
- No primary event creation or sales in the current MVP. Read GET /api/mobile/features and respect its flags.
- Seller identity and bank details are collected by Stripe Connect in the browser. The app must never collect bank details itself.
- Listing price cannot exceed acquisition price. Minimum listing price is MXN 20. Buyer fee is 11% and seller fee is 5%. Display server-returned amounts. Resale amounts use centavos. Historical TockCredit balances use major units.
- Admins approve listings and verify event end times before publication.
- Sellers manually transfer tickets in Ticketmaster after payment, then submit proof. Admins review completed transfer proof.
- Buyer confirmation is optional for new orders only under the backend's reviewed-proof and delivered-notice policy. Historical orders retain their original rules.
- New order funds normally stay held until 72 hours after the verified event end. Late notices, claims, date holds, refunds and Stripe disputes can extend or block payout. Use payoutEligibleAt and current status.

Implement the complete customer journey
- Signup, password and available social sign-in, email verification, password recovery, rotating token refresh, foreground session checks and sign-out.
- Seller Connect status and onboarding using GET /api/mobile/resale/connect and POST /api/mobile/resale/connect/onboarding. Recheck status after browser return or cancellation. Preserve the sell form.
- Market filters, event offers, listing details, own listings, listing submission with proof, review feedback, withdrawal and stopping price drops.
- Checkout with explicit event-date confirmation. Save orderId before opening checkoutUrl. Handle success, cancellation and browser close.
- Check payment using GET /api/mobile/resale/external-orders/{orderId}/payment-status. A browser return does not prove payment. Handle delayed webhooks and finite polling with retry.
- Purchases and sales using external-orders. Display role-specific amounts, transfer email, deadlines, review feedback and payout state.
- Seller proof, proof resubmission, optional buyer confirmation, buyer claims and seller responses. Use canResubmitTransferProof, canConfirmReceived and claimReasons from the server to control actions.
- In-app notifications, read state, action links and Expo push registration. Refresh data on foreground even without push.
- Support conversations, profile, password change, shared account export and sign-out-everywhere. Account deletion has an existing active-sale protection issue documented in the security review. Flag that before production release.
- For admin accounts, integrate mobile resale queues and shared Bearer-protected evidence/review/claim endpoints. Ordinary customers must never see staff controls.

Integration details
- Use the configured backend origin. Do not hardcode the historical ngrok address.
- Send Authorization with the exact Bearer prefix. Some shared app endpoints have no /mobile prefix.
- Serialize token refresh and persist each rotated token pair atomically. Handle authentication failure without an infinite refresh loop.
- Normalize the existing ok/success response envelopes and string/object/message errors. Tolerate non-JSON failures.
- Support tickettock:// in production and tickettock-test:// on staging. Current checkout returns include orderId, while historical sessions may omit it. Preserve the saved orderId fallback. Handle payouts?connect=returned and payouts?connect=refresh.
- Display events in their timeZone. Send the exact confirmed event timestamp to checkout.
- Proof images are JPEG, PNG or WebP, max 1 MB before base64. Convert HEIC, compress on device and preserve MIME correctness.
- Evidence image endpoints require Authorization headers. Do not assume a public image URL will work.
- Treat payout_due as unpaid. The customer serializer maps payout_processing to payout_due. Show paidOutAt and seller payoutError/payoutRetryAt when supplied. Do not promise bank receipt based on platform transfer completion.
- Keep the website's visual language, focused actions and clear status feedback. Use the existing design tokens and suitable native controls.

Verification
Run the mobile project's type checks, tests and builds. Exercise buyer, seller and admin flows in the matching deployed test environment. Cover rejected listing, rejected/sent-only proof and resubmission, payment decline/cancellation/expiry, delayed webhook, token expiry, claims, refunds, held payout and failed payout. Record which checks used mocks and which used real HTTP, Stripe test mode and actual devices. Use sandbox payments and approved test users. Real Mexican seller onboarding, mail delivery and seller payout still need acceptance evidence.

Finish with implemented screens, exact endpoint mappings, test results, backend gaps and deployment/configuration requirements. Do not label an untested flow complete. Keep secrets out of code, logs and commits. Never call backend cron, webhook or internal worker endpoints from the mobile app.
```
